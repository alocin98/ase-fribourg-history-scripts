from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest

from app.api.routes import transcriptions
from app.services.transcriptions import PageResult, TranscriptionService
from app.workers import transcription as worker

LONDON = {
    "text": "London",
    "label": "location",
    "start": 13,
    "end": 19,
    "score": 0.93,
}


class FakeAsyncClient:
    # (status, json) returned by the model.
    response: tuple[int, object] = (200, {"entities": [LONDON]})
    calls: list[tuple[str, dict]] = []

    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def post(self, url, **kwargs):
        FakeAsyncClient.calls.append((url, kwargs))
        status_code, body = FakeAsyncClient.response
        return httpx.Response(
            status_code, json=body, request=httpx.Request("POST", url)
        )


@pytest.fixture
def model_client(monkeypatch):
    FakeAsyncClient.response = (200, {"entities": [LONDON]})
    FakeAsyncClient.calls = []
    monkeypatch.setattr(worker.httpx, "AsyncClient", FakeAsyncClient)
    return FakeAsyncClient


def transcription(text="John visited London.", lines=()):
    return SimpleNamespace(id=uuid4(), text=text, lines=list(lines))


async def test_recognize_entities_validates_model_response(model_client):
    entities = await worker.recognize_entities("John visited London.")

    assert entities == [LONDON]
    url, kwargs = model_client.calls[0]
    assert url.endswith("/entities")
    assert kwargs["json"]["text"] == "John visited London."


async def test_recognize_entities_skips_empty_text(model_client):
    assert await worker.recognize_entities("  \n") == []
    assert model_client.calls == []


async def test_recognize_entities_rejects_invalid_model_response(model_client):
    model_client.response = (
        200,
        {"entities": [{"text": "London", "label": "unknown"}]},
    )

    with pytest.raises(ValueError):
        await worker.recognize_entities("London")


async def test_process_page_skips_finished_page(model_client):
    page = SimpleNamespace(id=uuid4())

    result = await worker.process_page(page, transcription(), SimpleNamespace())

    assert result is None
    assert model_client.calls == []


async def test_process_page_only_recognizes_entities_of_existing_text(
    model_client, monkeypatch
):
    async def fail_transcription(_page):
        raise AssertionError("the page must not be transcribed again")

    monkeypatch.setattr(worker, "transcribe_image", fail_transcription)
    page = SimpleNamespace(id=uuid4())
    existing = transcription()

    result = await worker.process_page(page, existing, None)

    assert result == PageResult(
        page_id=page.id,
        transcription_id=existing.id,
        transcription=None,
        entities=[LONDON],
    )


async def test_process_page_transcribes_then_recognizes_entities(
    model_client, monkeypatch
):
    page = SimpleNamespace(id=uuid4())
    new_transcription = {"page_id": page.id, "text": "John visited London."}

    async def fake_transcription(_page):
        return new_transcription

    monkeypatch.setattr(worker, "transcribe_image", fake_transcription)

    result = await worker.process_page(page, None, None)

    assert result.transcription is new_transcription
    assert result.transcription_id is None
    assert result.entities == [LONDON]
    assert model_client.calls[0][1]["json"]["text"] == "John visited London."


async def test_process_page_keeps_text_when_entity_recognition_fails(
    model_client, monkeypatch
):
    model_client.response = (503, {"detail": "unavailable"})
    page = SimpleNamespace(id=uuid4())
    new_transcription = {"page_id": page.id, "text": "John visited London."}

    async def fake_transcription(_page):
        return new_transcription

    monkeypatch.setattr(worker, "transcribe_image", fake_transcription)

    result = await worker.process_page(page, None, None)

    assert result.transcription is new_transcription
    assert result.entities is None


class FakeRepository:
    def __init__(self, saved_ids):
        self.saved_ids = saved_ids
        self.saved_transcriptions = None
        self.saved_entities = None
        self.deleted_ids = None
        self.committed = False

    async def save_page_transcriptions(self, transcriptions):
        self.saved_transcriptions = transcriptions
        return self.saved_ids

    async def save_transcription_entities(self, rows):
        self.saved_entities = rows

    async def delete_transcription_entities(self, transcription_ids):
        self.deleted_ids = transcription_ids

    async def commit(self):
        self.committed = True


async def test_save_page_results_links_entities_to_their_transcription():
    new_page, existing_page, failed_page = uuid4(), uuid4(), uuid4()
    new_id, existing_id, failed_id = uuid4(), uuid4(), uuid4()
    new_transcription = {"page_id": new_page, "text": "London"}
    failed_transcription = {"page_id": failed_page, "text": "Paris"}
    repository = FakeRepository({new_page: new_id, failed_page: failed_id})
    service = TranscriptionService(document_repository=object(), repository=repository)

    await service.save_page_results(
        [
            PageResult(new_page, None, new_transcription, [LONDON]),
            PageResult(existing_page, existing_id, None, []),
            PageResult(failed_page, failed_id, failed_transcription, None),
        ]
    )

    assert repository.saved_transcriptions == [new_transcription, failed_transcription]
    assert repository.saved_entities == [
        {"transcription_id": new_id, "entities": [LONDON]},
        {"transcription_id": existing_id, "entities": []},
    ]
    # This page's text changed without new entities: the old ones are removed.
    assert repository.deleted_ids == [failed_id]
    assert repository.committed


class FakePersonWikipediaClient:
    calls = []

    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def get(self, url, *_args, **kwargs):
        self.calls.append((url, kwargs.get("params", {})))
        if "wikidata.org" in url:
            body = {
                "entities": {
                    qid: {
                        "claims": {
                            "P31": [
                                {"mainsnak": {"datavalue": {"value": {"id": "Q5"}}}}
                            ]
                        }
                    }
                    for qid in ("Q2",)
                }
            }
        else:
            body = {
                "query": {
                    "pages": [
                        {
                            "title": "Eric Sevareid",
                            "extract": "Eric Sevareid was an American journalist.",
                            "fullurl": "https://en.wikipedia.org/wiki/Eric_Sevareid",
                            "pageprops": {"wikibase_item": "Q2"},
                        },
                    ]
                }
            }
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))


async def test_person_summary_uses_exact_title_and_human_wikidata_type(monkeypatch):
    transcriptions._wikipedia_cache.clear()
    FakePersonWikipediaClient.calls = []
    monkeypatch.setattr(transcriptions.httpx, "AsyncClient", FakePersonWikipediaClient)

    result = await transcriptions.request_entity_summary(
        "Eric Sevareid", "person", "en"
    )

    wikipedia_params = FakePersonWikipediaClient.calls[0][1]
    assert wikipedia_params["titles"] == "Eric Sevareid"
    assert "generator" not in wikipedia_params
    assert result.title == "Eric Sevareid"
    assert result.summary == "Eric Sevareid was an American journalist."


def test_person_name_matching_allows_ocr_errors_and_middle_names():
    assert (
        transcriptions.person_name_match_score("Eric Severeid", "Eric Sevareid")
        >= transcriptions.PERSON_MATCH_THRESHOLD
    )
    assert (
        transcriptions.person_name_match_score("Dennis Brogan", "Denis William Brogan")
        >= transcriptions.PERSON_MATCH_THRESHOLD
    )
    assert transcriptions.person_name_match_score("Eric Severeid", "Dean Rusk") is None


def test_deduplicate_pages_keeps_the_best_search_rank():
    pages = transcriptions.deduplicate_pages(
        [
            {"pageid": 1, "title": "Harold Macmillan"},
            {"pageid": 1, "title": "Harold Macmillan", "index": 1},
        ]
    )

    assert pages == [{"pageid": 1, "title": "Harold Macmillan", "index": 1}]


class FakeFuzzyWikipediaClient:
    calls = []

    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def get(self, url, *_args, **kwargs):
        params = kwargs.get("params", {})
        self.calls.append((url, params))
        if "wikidata.org" in url:
            body = {
                "entities": {
                    qid: {
                        "claims": {
                            "P31": [
                                {"mainsnak": {"datavalue": {"value": {"id": "Q5"}}}}
                            ]
                        }
                    }
                    for qid in ("Q1", "Q2", "Q3")
                }
            }
        elif "generator" in params:
            body = {
                "query": {
                    "pages": [
                        {
                            "title": "Dean Rusk",
                            "extract": "Dean Rusk was an American politician.",
                            "fullurl": "https://en.wikipedia.org/wiki/Dean_Rusk",
                            "pageprops": {"wikibase_item": "Q1"},
                        },
                        {
                            "title": "Eric Sevareid",
                            "extract": "Eric Sevareid was an American journalist.",
                            "fullurl": "https://en.wikipedia.org/wiki/Eric_Sevareid",
                            "pageprops": {"wikibase_item": "Q2"},
                        },
                        {
                            "title": "Denis William Brogan",
                            "extract": "Denis William Brogan was a British historian.",
                            "fullurl": "https://en.wikipedia.org/wiki/Denis_William_Brogan",
                            "pageprops": {"wikibase_item": "Q3"},
                        },
                    ]
                }
            }
        elif params.get("titles") == "Dennis Brogan":
            body = {
                "query": {
                    "pages": [
                        {
                            "title": "Denis William Brogan",
                            "extract": "Denis William Brogan was a British historian.",
                            "fullurl": "https://en.wikipedia.org/wiki/Denis_William_Brogan",
                            "pageprops": {"wikibase_item": "Q3"},
                        }
                    ]
                }
            }
        else:
            body = {"query": {"pages": [{"title": params["titles"], "missing": True}]}}
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))


@pytest.mark.parametrize(
    ("query", "expected_title"),
    [
        ("Eric Severeid", "Eric Sevareid"),
        ("Dennis Brogan", "Denis William Brogan"),
    ],
)
async def test_person_summary_uses_safe_fuzzy_fallback(
    monkeypatch, query, expected_title
):
    transcriptions._wikipedia_cache.clear()
    FakeFuzzyWikipediaClient.calls = []
    monkeypatch.setattr(transcriptions.httpx, "AsyncClient", FakeFuzzyWikipediaClient)

    result = await transcriptions.request_entity_summary(query, "person", "en")

    assert result.found is True
    assert result.title == expected_title
    assert all(
        call[1].get("titles") != "Dean Rusk" for call in FakeFuzzyWikipediaClient.calls
    )


class FakeSurnameWikipediaClient:
    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def get(self, url, *_args, **kwargs):
        params = kwargs.get("params", {})
        if "wikidata.org" in url:
            descriptions = {
                "QK": "35th president of the United States",
                "QJ": "American politician and mayor",
                "QA": "German statesman and chancellor",
                "QH": "German civil servant",
                "QM": "Prime Minister of the United Kingdom",
                "QMM": "British politician",
            }
            body = {
                "entities": {
                    qid: {
                        "claims": {
                            "P31": [
                                {"mainsnak": {"datavalue": {"value": {"id": "Q5"}}}}
                            ]
                        },
                        "descriptions": {"en": {"value": description}},
                    }
                    for qid, description in descriptions.items()
                }
            }
        elif "generator" not in params:
            body = {"query": {"pages": [{"title": params["titles"], "missing": True}]}}
        else:
            query = params["gsrsearch"]
            if query == "president kenned~1":
                candidates = [
                    (1, "John F. Kennedy", "QK"),
                    (2, "Jim Kenney", "QJ"),
                ]
            elif query == "adenauer~1":
                candidates = [
                    (1, "Konrad Adenauer", "QA"),
                    (2, "Hans Globke", "QH"),
                ]
            else:
                candidates = [
                    (1, "Harold Macmillan", "QM"),
                    (7, "Maurice Macmillan", "QMM"),
                ]
            body = {
                "query": {
                    "pages": [
                        {
                            "index": index,
                            "title": title,
                            "fullurl": "https://en.wikipedia.org/wiki/"
                            + title.replace(" ", "_"),
                            "pageprops": {"wikibase_item": qid},
                        }
                        for index, title, qid in candidates
                    ]
                }
            }
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))


@pytest.mark.parametrize(
    ("query", "expected_title"),
    [
        ("President Kenned", "John F. Kennedy"),
        ("Dr. Adenauer", "Konrad Adenauer"),
        ("Mr. Macmillan", "Harold Macmillan"),
    ],
)
async def test_person_summary_can_use_a_safe_surname_fallback(
    monkeypatch, query, expected_title
):
    transcriptions._wikipedia_cache.clear()
    monkeypatch.setattr(transcriptions.httpx, "AsyncClient", FakeSurnameWikipediaClient)

    result = await transcriptions.request_entity_summary(query, "person", "en")

    assert result.found is True
    assert result.title == expected_title


class FakeMissingWikipediaClient:
    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def get(self, url, *_args, **_kwargs):
        body = {
            "query": {
                "pages": [
                    {
                        "title": "A different place",
                        "extract": "This must not be used as a substitute.",
                    }
                ]
            }
        }
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))


async def test_summary_does_not_substitute_a_different_article(monkeypatch):
    transcriptions._wikipedia_cache.clear()
    monkeypatch.setattr(transcriptions.httpx, "AsyncClient", FakeMissingWikipediaClient)

    result = await transcriptions.request_entity_summary(
        "A place without an article", "location", "en"
    )

    assert result.found is False
    assert result.title is None


class FakeRedirectWikipediaClient:
    """Title lookup of "Christ" redirected to the article "Jesus"."""

    redirect = {"from": "Christ", "to": "Jesus"}
    human = True
    calls = []

    def __init__(self, **_kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def get(self, url, *_args, **kwargs):
        params = kwargs.get("params", {})
        self.calls.append((url, params))
        if "wikidata.org" in url:
            claims = (
                {"P31": [{"mainsnak": {"datavalue": {"value": {"id": "Q5"}}}}]}
                if self.human
                else {}
            )
            body = {"entities": {"Q302": {"claims": claims}}}
        elif "generator" in params:
            body = {"query": {"pages": []}}
        else:
            body = {
                "query": {
                    "redirects": [self.redirect],
                    "pages": [
                        {
                            "title": "Jesus",
                            "extract": "Jesus was a first-century Jewish preacher.",
                            "fullurl": "https://en.wikipedia.org/wiki/Jesus",
                            "pageprops": {"wikibase_item": "Q302"},
                        }
                    ],
                }
            }
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))


@pytest.fixture
def redirect_client(monkeypatch):
    transcriptions._wikipedia_cache.clear()
    FakeRedirectWikipediaClient.calls = []
    monkeypatch.setattr(
        transcriptions.httpx, "AsyncClient", FakeRedirectWikipediaClient
    )
    return FakeRedirectWikipediaClient


@pytest.mark.parametrize("query", ["Christ", "christ"])
async def test_person_summary_follows_wikipedia_redirect(redirect_client, query):
    result = await transcriptions.request_entity_summary(query, "person", "en")

    assert result.found is True
    assert result.title == "Jesus"
    assert result.summary == "Jesus was a first-century Jewish preacher."
    # The redirect is trusted like an exact title: no fuzzy search is needed.
    assert not any("generator" in params for _url, params in redirect_client.calls)


async def test_location_summary_follows_wikipedia_redirect(redirect_client):
    result = await transcriptions.request_entity_summary("Christ", "location", "en")

    assert result.title == "Jesus"


async def test_person_summary_rejects_redirect_to_a_non_human(
    redirect_client, monkeypatch
):
    monkeypatch.setattr(redirect_client, "human", False)

    result = await transcriptions.request_entity_summary("Christ", "person", "en")

    assert result.found is False


async def test_summary_does_not_follow_redirect_to_a_section(
    redirect_client, monkeypatch
):
    monkeypatch.setattr(
        redirect_client,
        "redirect",
        {"from": "Christ", "to": "Jesus", "tofragment": "Names and titles"},
    )

    result = await transcriptions.request_entity_summary("Christ", "location", "en")

    assert result.found is False
