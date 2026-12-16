FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

WORKDIR /app

RUN apt-get update \
	&& apt-get install -y --no-install-recommends libvips42 fonts-dejavu-core \
	&& rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN uv pip install --system -r requirements.txt

COPY app ./app
COPY alembic.ini .
COPY alembic ./alembic

# Number of uvicorn worker processes
ENV WEB_CONCURRENCY=2

EXPOSE 8000

# Reverse proxies whose X-Forwarded-* headers are trusted. With '*' the client IP
# came from the left-most X-Forwarded-For entry, which any client can set, so the
# per-IP login limit could be bypassed. Private ranges cover the Docker network of
# the proxy (Coolify's Traefik); uvicorn then takes the right-most untrusted entry.
ENV FORWARDED_ALLOW_IPS="127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"

# Production start: apply migrations, then serve without reload.
# --proxy-headers makes generated URLs use https when running behind a reverse proxy.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips \"$FORWARDED_ALLOW_IPS\""]
