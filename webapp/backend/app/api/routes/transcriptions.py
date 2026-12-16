import re
import time
from typing import Literal
from uuid import UUID

import httpx
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Query,
    Security,
    status,
)

from app.api.dependencies.auth import get_current_user
from app.api.dependencies.csrf import csrf_header
from app.api.dependencies.injection import (
    DocumentServiceDep,
    TranscriptionServiceDep,
)
from app.api.schemas.transcriptions import (
    ActiveTranscriptionJob,
    EntitySummaryResponse,
    TranscriptionResponse,
)
from app.models.documents import DocumentAccessRole
from app.models.user import User
from app.services.transcriptions import JobAlreadyRunningError, TooManyJobsError
from app.workers.queue import enqueue_document_transcription, enqueue_page_transcription

router = APIRouter(prefix="/transcriptions", tags=["transcriptions"])


def job_limit_error(error: Exception) -> HTTPException:
    if isinstance(error, JobAlreadyRunningError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A transcription job is already running for this document or page",
        )
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail="Too many transcription jobs are running. Try again later.",
    )


WIKIPEDIA_CACHE_TTL_SECONDS = 24 * 60 * 60
PERSON_MATCH_THRESHOLD = 0.84
PERSON_MATCH_MARGIN = 0.06
PERSON_HONORIFICS = frozenset(
    {
        "mr",
        "mrs",
        "ms",
        "miss",
        "dr",
        "sir",
        "dame",
        "prof",
        "professor",
        "lord",
        "lady",
    }
)
PERSON_ROLES = frozenset(
    {"president", "chancellor", "prime", "minister", "king", "queen", "pope"}
)
WIKIPEDIA_USER_AGENT = (
    "ManuscriptAI/0.1 (https://github.com/alocin98/ase-fribourg-history-scripts)"
)
_wikipedia_cache: dict[tuple[str, str, str], tuple[float, EntitySummaryResponse]] = {}


def shorten_wikipedia_extract(text: str, max_sentences: int = 2) -> str:
    """Keep a compact, readable introduction without generating new facts."""
    normalized = re.sub(r"\s+", " ", text).strip()
    if not normalized:
        return ""
    sentences = re.split(r"(?<=[.!?])\s+", normalized)
    return " ".join(sentences[:max_sentences])


def clean_entity_query(query: str) -> str:
    """Remove punctuation commonly attached to an OCR entity span."""
    return " ".join(query.split()).strip(" \t\r\n.,;:!?\"'()[]{}-–—")


def normalize_wikipedia_title(value: str) -> str:
    return " ".join(value.replace("_", " ").split()).casefold()


def wikipedia_titles_match(query: str, title: str) -> bool:
    """Compare titles without allowing Wikipedia search substitutions."""
    return normalize_wikipedia_title(query) == normalize_wikipedia_title(title)


def wikipedia_redirect_targets(payload: object, query: str) -> list[str]:
    """Titles the title lookup of `query` was redirected to ("Christ" → "Jesus").

    Redirects are curated by Wikipedia editors, unlike search results, so their
    target is as trustworthy as the title itself. A redirect to a section
    ("tofragment") is not followed: the article's introduction is about
    something else.
    """
    if not isinstance(payload, dict):
        return []
    lookup = payload.get("query", {})
    title = normalize_wikipedia_title(query)
    targets = []
    for key in ("normalized", "redirects"):
        for step in lookup.get(key, []):
            if not isinstance(step, dict):
                continue
            source, target = step.get("from"), step.get("to")
            if not isinstance(source, str) or not isinstance(target, str):
                continue
            if normalize_wikipedia_title(source) != title:
                continue
            if key == "redirects" and step.get("tofragment"):
                return []
            title = normalize_wikipedia_title(target)
            if key == "redirects":
                targets.append(target)
    return targets


def person_name_tokens(value: str) -> list[str]:
    return re.findall(r"[^\W_]+", value.casefold(), flags=re.UNICODE)


def person_query_parts(value: str) -> tuple[list[str], list[str]]:
    tokens = person_name_tokens(value)
    roles = []
    while tokens and tokens[0] in PERSON_HONORIFICS | PERSON_ROLES:
        token = tokens.pop(0)
        if token in PERSON_ROLES:
            roles.append(token)
    return tokens, roles


def edit_distance(left: str, right: str) -> int:
    previous = list(range(len(right) + 1))
    for left_index, left_character in enumerate(left, start=1):
        current = [left_index]
        for right_index, right_character in enumerate(right, start=1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[right_index] + 1,
                    previous[right_index - 1] + (left_character != right_character),
                )
            )
        previous = current
    return previous[-1]


def person_name_match_score(query: str, title: str) -> float | None:
    """Match every query token in order, allowing one OCR error and middle names."""
    query_tokens, _roles = person_query_parts(query)
    title_tokens = person_name_tokens(title)
    if len(query_tokens) < 2 or len(title_tokens) < len(query_tokens):
        return None

    matched_scores = []
    title_cursor = 0
    for query_token in query_tokens:
        match = None
        for index in range(title_cursor, len(title_tokens)):
            title_token = title_tokens[index]
            distance = edit_distance(query_token, title_token)
            if distance == 0:
                match = (index, 1.0)
                break
            longest = max(len(query_token), len(title_token))
            if min(len(query_token), len(title_token)) >= 4 and distance == 1:
                match = (index, 1 - distance / longest)
                break
        if match is None:
            return None
        title_cursor = match[0] + 1
        matched_scores.append(match[1])

    extra_tokens = len(title_tokens) - len(query_tokens)
    return sum(matched_scores) / len(matched_scores) - min(0.12, extra_tokens * 0.03)


def fuzzy_person_query(query: str) -> str:
    tokens, roles = person_query_parts(query)
    fuzzy_tokens = [f"{token}~1" if len(token) >= 4 else token for token in tokens]
    return " ".join([*roles, *fuzzy_tokens])


def exact_person_query(query: str) -> str:
    tokens, roles = person_query_parts(query)
    return " ".join([*roles, *tokens])


def wikipedia_pages(payload: object) -> list[dict]:
    if not isinstance(payload, dict):
        raise ValueError("Invalid Wikipedia response")
    pages = payload.get("query", {}).get("pages", [])
    return [
        page
        for page in pages
        if isinstance(page, dict)
        and "missing" not in page
        and "disambiguation" not in page.get("pageprops", {})
    ]


def deduplicate_pages(pages: list[dict]) -> list[dict]:
    unique = {}
    for page in pages:
        key = str(page.get("pageid") or page.get("title", "")).casefold()
        if key:
            previous = unique.get(key)
            if previous is None or int(page.get("index", 10**9)) < int(
                previous.get("index", 10**9)
            ):
                unique[key] = page
    return list(unique.values())


def wikidata_entity_is_human(entity: dict) -> bool:
    for claim in entity.get("claims", {}).get("P31", []):
        value = claim.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        if isinstance(value, dict) and value.get("id") == "Q5":
            return True
    return False


def wikidata_entity_matches_roles(
    entity: dict, roles: list[str], language: str
) -> bool:
    if not roles:
        return True
    description = entity.get("descriptions", {}).get(language, {}).get("value", "")
    description_tokens = set(person_name_tokens(str(description)))
    return all(role in description_tokens for role in roles)


def surname_match_score(query: str, title: str) -> float | None:
    query_tokens, _roles = person_query_parts(query)
    if len(query_tokens) != 1 or len(query_tokens[0]) < 4:
        return None
    surname = query_tokens[0]
    scores = []
    for token in person_name_tokens(title):
        distance = edit_distance(surname, token)
        longest = max(len(surname), len(token))
        if distance == 0:
            scores.append(1.0)
        elif min(len(surname), len(token)) >= 4 and distance == 1:
            scores.append(1 - distance / longest)
    return max(scores, default=None)


def select_person_page(
    query: str,
    pages: list[dict],
    wikidata_entities: dict,
    language: str,
    redirect_targets: list[str] | None = None,
) -> dict | None:
    human_pages: list[tuple[dict, dict]] = []
    for page in pages:
        qid = page.get("pageprops", {}).get("wikibase_item")
        entity = wikidata_entities.get(qid, {})
        if isinstance(entity, dict) and wikidata_entity_is_human(entity):
            human_pages.append((page, entity))

    exact_titles = [query, *(redirect_targets or [])]
    exact = next(
        (
            page
            for page, _entity in human_pages
            if any(
                wikipedia_titles_match(title, str(page.get("title", "")))
                for title in exact_titles
            )
        ),
        None,
    )
    if exact is not None:
        return exact

    query_tokens, roles = person_query_parts(query)
    if len(query_tokens) == 1:
        surname_candidates = sorted(
            (
                (score, int(page.get("index", 10**9)), page)
                for page, entity in human_pages
                if wikidata_entity_matches_roles(entity, roles, language)
                and (score := surname_match_score(query, str(page.get("title", ""))))
                is not None
                and score >= PERSON_MATCH_THRESHOLD
            ),
            key=lambda item: (-item[0], item[1]),
        )
        if not surname_candidates or surname_candidates[0][1] > 1:
            return None
        if (
            len(surname_candidates) > 1
            and surname_candidates[1][1] - surname_candidates[0][1] < 2
        ):
            return None
        return surname_candidates[0][2]

    scored = sorted(
        (
            (score, page)
            for page, _entity in human_pages
            if (score := person_name_match_score(query, str(page.get("title", ""))))
            is not None
            and score >= PERSON_MATCH_THRESHOLD
        ),
        key=lambda item: item[0],
        reverse=True,
    )
    if not scored:
        return None
    if len(scored) > 1 and scored[0][0] - scored[1][0] < PERSON_MATCH_MARGIN:
        return None
    return scored[0][1]


async def request_entity_summary(
    query: str,
    label: Literal["person", "location"],
    language: Literal["en", "fr"],
) -> EntitySummaryResponse:
    normalized_query = clean_entity_query(query)
    cache_key = (language, label, normalized_query.casefold())
    cached = _wikipedia_cache.get(cache_key)
    now = time.monotonic()
    if cached is not None and cached[0] > now:
        return cached[1]

    try:
        async with httpx.AsyncClient(
            timeout=10,
            headers={"User-Agent": WIKIPEDIA_USER_AGENT},
        ) as client:
            response = await client.get(
                f"https://{language}.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    # A title lookup avoids Wikipedia's fuzzy search substitutions.
                    "titles": normalized_query,
                    "prop": "extracts|info|pageimages|pageprops",
                    "exintro": 1,
                    "explaintext": 1,
                    "inprop": "url",
                    "piprop": "thumbnail",
                    "pithumbsize": 320,
                    "redirects": 1,
                    "format": "json",
                    "formatversion": 2,
                },
            )
            response.raise_for_status()
            payload = response.json()

            pages = wikipedia_pages(payload)
            redirect_targets = wikipedia_redirect_targets(payload, normalized_query)
            exact_titles = [normalized_query, *redirect_targets]
            exact_pages = [
                page
                for page in pages
                if any(
                    wikipedia_titles_match(title, str(page.get("title", "")))
                    for title in exact_titles
                )
            ]
            if label == "person" and not exact_pages:
                search_queries = list(
                    dict.fromkeys(
                        [
                            exact_person_query(normalized_query),
                            fuzzy_person_query(normalized_query),
                        ]
                    )
                )
                for search_query in search_queries:
                    search_response = await client.get(
                        f"https://{language}.wikipedia.org/w/api.php",
                        params={
                            "action": "query",
                            "generator": "search",
                            "gsrsearch": search_query,
                            "gsrnamespace": 0,
                            "gsrlimit": 10,
                            "prop": "extracts|info|pageimages|pageprops",
                            "exintro": 1,
                            "explaintext": 1,
                            "inprop": "url",
                            "piprop": "thumbnail",
                            "pithumbsize": 320,
                            "format": "json",
                            "formatversion": 2,
                        },
                    )
                    search_response.raise_for_status()
                    pages = deduplicate_pages(
                        [*pages, *wikipedia_pages(search_response.json())]
                    )

            wikidata_payload = None
            if label == "person":
                qids = [
                    page.get("pageprops", {}).get("wikibase_item") for page in pages
                ]
                qids = list(dict.fromkeys(qid for qid in qids if isinstance(qid, str)))
                if qids:
                    wikidata_response = await client.get(
                        "https://www.wikidata.org/w/api.php",
                        params={
                            "action": "wbgetentities",
                            "ids": "|".join(qids),
                            "props": "claims|descriptions",
                            "languages": language,
                            "format": "json",
                        },
                    )
                    wikidata_response.raise_for_status()
                    wikidata_payload = wikidata_response.json()
    except httpx.TimeoutException as error:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Wikipedia lookup timed out",
        ) from error
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Wikipedia is unavailable",
        ) from error

    if label == "person":
        wikidata_entities = (
            wikidata_payload.get("entities", {})
            if isinstance(wikidata_payload, dict)
            else {}
        )
        page = select_person_page(
            normalized_query, pages, wikidata_entities, language, redirect_targets
        )
    else:
        page = exact_pages[0] if exact_pages else None

    if page is None:
        result = EntitySummaryResponse(query=normalized_query, found=False)
    else:
        thumbnail = page.get("thumbnail")
        thumbnail_url = thumbnail.get("source") if isinstance(thumbnail, dict) else None
        title = page.get("title")
        extract = page.get("extract")
        url = page.get("fullurl")
        result = EntitySummaryResponse(
            query=normalized_query,
            found=True,
            title=title if isinstance(title, str) else None,
            summary=(
                shorten_wikipedia_extract(extract) if isinstance(extract, str) else None
            ),
            url=url if isinstance(url, str) else None,
            thumbnail_url=(thumbnail_url if isinstance(thumbnail_url, str) else None),
        )

    _wikipedia_cache[cache_key] = (now + WIKIPEDIA_CACHE_TTL_SECONDS, result)
    return result


@router.get(
    "/entities/summary",
    name="get_entity_summary",
    description="Get a short, sourced Wikipedia introduction for a person or place.",
)
async def get_entity_summary(
    query: str = Query(min_length=1, max_length=200),
    label: Literal["person", "location"] = Query(),
    language: Literal["en", "fr"] = Query(default="en"),
    _current_user: User = Depends(get_current_user),
) -> EntitySummaryResponse:
    return await request_entity_summary(query, label, language)


@router.post(
    "/document/{document_id}",
    dependencies=[Security(csrf_header)],
    name="create_document_transcription",
    description="Create a job that transcribes the pages of a document owned by the current user and finds their named entities.",
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_document_transcription_job(
    document_id: UUID,
    background_tasks: BackgroundTasks,
    document_service: DocumentServiceDep,
    transcription_service: TranscriptionServiceDep,
    current_user: User = Depends(get_current_user),
) -> TranscriptionResponse:
    if not await document_service.document_exists(document_id):
        raise HTTPException(status_code=404, detail="Document not found")
    role = await document_service.get_access_role(document_id, current_user.id)
    if role is None:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this document",
        )
    if role not in (DocumentAccessRole.EDITOR, DocumentAccessRole.OWNER):
        raise HTTPException(status_code=403, detail="Editor access required")
    document = await document_service.require_access(
        document_id,
        current_user.id,
        DocumentAccessRole.EDITOR,
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")

    try:
        jobs = await transcription_service.create_document_job(
            document_id=document_id, owner_id=current_user.id
        )
    except (JobAlreadyRunningError, TooManyJobsError) as error:
        raise job_limit_error(error) from error

    enqueue_document_transcription(background_tasks, jobs.id)

    return TranscriptionResponse(job_id=jobs.id, status=jobs.status)


@router.post(
    "/document/{document_id}/pages/{page_id}",
    dependencies=[Security(csrf_header)],
    name="create_page_transcription",
    description="Create a job that transcribes a specific page of a document owned by the current user and finds its named entities.",
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_page_transcription(
    document_id: UUID,
    page_id: UUID,
    background_tasks: BackgroundTasks,
    document_service: DocumentServiceDep,
    transcription_service: TranscriptionServiceDep,
    current_user: User = Depends(get_current_user),
):
    if not await document_service.document_exists(document_id):
        raise HTTPException(status_code=404, detail="Document not found")
    role = await document_service.get_access_role(document_id, current_user.id)
    if role is None:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this document",
        )
    if role not in (DocumentAccessRole.EDITOR, DocumentAccessRole.OWNER):
        raise HTTPException(status_code=403, detail="Editor access required")
    page = await document_service.get_owned_page(
        document_id=document_id, page_id=page_id, user_id=current_user.id
    )
    if page is None:
        raise HTTPException(status_code=404, detail="Document or Page not found")

    try:
        jobs = await transcription_service.create_page_job(
            document_id=document_id, page_id=page_id, owner_id=current_user.id
        )
    except (JobAlreadyRunningError, TooManyJobsError) as error:
        raise job_limit_error(error) from error

    enqueue_page_transcription(background_tasks, jobs.id)

    return TranscriptionResponse(job_id=jobs.id, status=jobs.status)


@router.get(
    "/document/{document_id}/jobs",
    dependencies=[Security(csrf_header)],
    name="list_active_transcription_jobs",
    description="List the transcription jobs of a document that are still queued or running, so a reloaded page can show and follow them.",
)
async def list_active_transcription_jobs(
    document_id: UUID,
    document_service: DocumentServiceDep,
    transcription_service: TranscriptionServiceDep,
    current_user: User = Depends(get_current_user),
) -> list[ActiveTranscriptionJob]:
    if not await document_service.document_exists(document_id):
        raise HTTPException(status_code=404, detail="Document not found")
    role = await document_service.get_access_role(document_id, current_user.id)
    if role is None:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this document",
        )

    jobs = await transcription_service.get_active_document_jobs(document_id)
    return [
        ActiveTranscriptionJob(job_id=job.id, status=job.status, page_id=job.page_id)
        for job in jobs
    ]


@router.get(
    "/jobs/{job_id}",
    dependencies=[Security(csrf_header)],
    name="get_transcription_job_status",
    description="Get the status of a transcription job.",
)
async def get_transcription_job_status(
    job_id: UUID,
    document_service: DocumentServiceDep,
    transcription_service: TranscriptionServiceDep,
    current_user: User = Depends(get_current_user),
):
    job = await transcription_service.get_job(job_id=job_id)

    # A job of a document the user cannot access is reported as missing, so the
    # response does not reveal whether the job ID exists.
    role = None
    if job is not None:
        role = await document_service.get_access_role(job.document_id, current_user.id)
    if job is None or role is None:
        raise HTTPException(status_code=404, detail="Transcription job not found")

    return TranscriptionResponse(job_id=job.id, status=job.status)
