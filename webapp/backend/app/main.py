import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute

from app.api.router import api_router
from app.core.config import settings
from app.core.middleware import CSRFMiddleware
from app.infrastructure.database.session import session_factory
from app.workers.transcription import get_service

logger = logging.getLogger(__name__)


def custom_generate_unique_id(route: APIRoute) -> str:
    return f"{route.tags[0]}-{route.name}"


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Les jobs tournent dans ce processus (BackgroundTasks) : ceux encore en cours au
    # démarrage ont été interrompus par un redémarrage et ne finiront jamais. Sans
    # cela, la page les afficherait « en cours » indéfiniment.
    try:
        async with session_factory() as session:
            count = await get_service(session).fail_unfinished_jobs()
        if count:
            logger.warning("Marked %d interrupted transcription jobs as failed", count)
    except Exception:
        logger.exception("Could not clean up interrupted transcription jobs")
    yield


app = FastAPI(
    lifespan=lifespan,
    title=f"{settings.API_TITLE}",
    openapi_url=f"{settings.API_STR}/openapi.json",
    description=f"{settings.API_DESCRIPTION}",
    version=f"{settings.API_VERSION}",
    generate_unique_id_function=custom_generate_unique_id,
)

app.add_middleware(CSRFMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=f"{settings.API_STR}")
