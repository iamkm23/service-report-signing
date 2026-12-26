# Contributing

Quick start for contributors (you'll **build**, users just `pull`).

## Prerequisites

* Node 20.9+ and Docker with `docker compose` plugin.

## 1. Clone & Env

```bash
git clone https://github.com/iamkm23/service-report-signing.git
cd service-report-signing
cp .env.example .env
# edit .env: set SESSION_SECRET (openssl rand -hex 32) and BASE_URL
```

## 2. Run — Pick One

### A) Docker (recommended, closest to prod)

```bash
# uses docker-compose.dev.yml (has `build:`)
docker compose -f docker-compose.dev.yml up --build -d
# web: http://localhost:2222 (or WEB_PORT in .env) — api has no published port (internal http://api:3001)
```

Rebuild after code changes:

```bash
docker compose -f docker-compose.dev.yml up --build -d
```

### B) Native (fast iteration)

```bash
# Terminal 1 — MongoDB on 127.0.0.1:27017 (skip if one is already running)
docker run -d --name mongo-dev -p 127.0.0.1:27017:27017 mongo:7

# Terminal 2 — api + web (hot reload). In .env set:
#   MONGODB_URI=mongodb://127.0.0.1:27017/service-report-signing
#   SESSION_SECRET=<openssl rand -hex 32>
npm install
npm run dev          # api on :3001, web on :3000
# or: npm run dev:api  and  npm run dev:web  in separate terminals
```

Open `http://localhost:3000/admin` → First-time setup creates the first admin.

## 3. Compose Files

| File | Who uses it | How |
|---|---|---|
| `docker-compose.yml` | **Users** (self-hosted) | `image: ghcr.io/...` → `docker compose pull && up -d` |
| `docker-compose.dev.yml` | **Contributors / maintainer** | `build: ./apps/...` → `docker compose -f docker-compose.dev.yml up --build` |

Don't edit `docker-compose.yml` for local work — use the `dev` override.

## 4. Before a PR

```bash
# Keep placeholders empty (app exits if left as placeholder in production)
grep SESSION_SECRET .env  # must be a real hex, not change-this-...

# If you touched PDF/layout: regenerate a test PDF and compare to reference
```

Releases are built via GitHub Actions on `git tag v*` → pushed to GHCR as `ghcr.io/...:latest` / `:1.0.0`.
