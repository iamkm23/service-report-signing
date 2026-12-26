# Docker Compose — How to Apply Changes (Local & Dev)

This is your cheat sheet for when you edit `docker-compose.yml`, `docker-compose.dev.yml`, `.env`, or `Dockerfile`.

## 1. Two Compose Files

| File | Who | What it does |
|---|---|---|
| `docker-compose.yml` | **Users / VPS** | `image: ghcr.io/...` — users only `pull` (no build) |
| `docker-compose.dev.yml` | **You / contributors** | `build: ./apps/...` — you `build` locally |

You (`local dev`) **always** use `-f docker-compose.dev.yml`. Users on VPS use plain `docker-compose.yml`.

---

## 2. After You Edit `.env` (e.g. `WEB_PORT`, `COMPANY_NAME`, `MONGODB_URI`)

`.env` is read at `up` time — **no rebuild needed**. Just recreate containers:

```bash
# Local (dev)
docker compose -f docker-compose.dev.yml up -d

# VPS / prod (users)
docker compose up -d
```

Check:

```bash
docker compose -f docker-compose.dev.yml ps        # local
docker compose ps                                   # prod (users)
curl http://localhost:2222/api/company   # should reflect new COMPANY_NAME/BASE_URL
```

**Tip:** `WEB_PORT` changes the host port (`2222:3000`). Change `.env` → `WEB_PORT=3000`, then `up -d` → open `http://localhost:3000`.

---

## 3. After You Edit `docker-compose.*.yml` (ports, env, build args)

Compose file changes also need **recreate**, but **not necessarily rebuild** — unless you changed `build:` / `Dockerfile`.

### Case A — You only changed `ports` / `environment` / `env_file` (most common)

```bash
# Local
docker compose -f docker-compose.dev.yml up -d

# Prod
docker compose up -d
```

Example: switched `web` from `2222:3000` to `3000:3000`, or added `COMPANY_NAME` env. No `--build`.

### Case B — You changed `Dockerfile`, `apps/web/*`, `apps/api/*`, or `build.args`

Needs **rebuild**:

```bash
# Local
docker compose -f docker-compose.dev.yml up -d --build

# If build cache is stale / "why is my change not showing?":
docker compose -f docker-compose.dev.yml up -d --build --no-cache
# or: docker compose -f docker-compose.dev.yml build --no-cache && docker compose -f docker-compose.dev.yml up -d
```

For prod after you pushed a new GHCR image:

```bash
# On VPS (users)
docker compose pull   # pull new ghcr.io/...:latest
docker compose up -d
```

---

## 4. Common Scenarios

| What you changed | Local command | Prod (VPS) command |
|---|---|---|
| `.env` → `WEB_PORT=3000` | `docker compose -f docker-compose.dev.yml up -d` | `docker compose up -d` |
| `.env` → `COMPANY_NAME=Foo Pte Ltd` | `docker compose -f docker-compose.dev.yml up -d` | `docker compose up -d` (or just change in App Settings → Company) |
| `docker-compose.yml` ports `2222:3000` → `80:3000` | `docker compose -f docker-compose.dev.yml up -d` | `docker compose up -d` |
| `apps/web/app/page.tsx` | `docker compose -f docker-compose.dev.yml up -d --build` | `git tag v1.0.1 && git push origin v1.0.1` → Actions builds → users `pull` |
| `apps/api/src/routes/settings.js` | `docker compose -f docker-compose.dev.yml up -d --build` | same tag flow |
| Stale build / "old code still running" | `docker compose -f docker-compose.dev.yml up -d --build --no-cache` | — |

---

## 5. See Logs & Health

```bash
# Local
docker compose -f docker-compose.dev.yml logs -f           # all
docker compose -f docker-compose.dev.yml logs -f web api   # only web+api
docker compose -f docker-compose.dev.yml ps

curl http://localhost:2222/api/company   # via web proxy (should return companyName)
# api is internal only in both compose files — use web's /api/* proxy

# Prod (users, no -f)
docker compose logs -f
docker compose ps
curl http://YOUR_VPS_IP:2222/api/company
```

---

## 6. When to `down` vs `up -d`

* `up -d` — **recreates only changed services**, keeps `mongo_data` volume, keeps DB. Use 99% of the time.
* `down` — stops + removes containers/network (keeps volume). Use when you want a clean slate but keep DB:
  ```bash
  docker compose -f docker-compose.dev.yml down
  docker compose -f docker-compose.dev.yml up -d --build
  ```
* `down -v` — **DANGER**: also deletes `mongo_data` volume → **wipes DB**. Only for a fresh start:
  ```bash
  docker compose -f docker-compose.dev.yml down -v
  docker compose -f docker-compose.dev.yml up -d --build
  # Then re-create admin via http://localhost:2222/admin → First-time setup
  ```

---

## 7. Quick Copy-Paste for Your Workflow

```bash
# After ANY .env or compose port/env edit:
docker compose -f docker-compose.dev.yml up -d

# After code/Dockerfile edit:
docker compose -f docker-compose.dev.yml up -d --build

# Verify:
docker compose -f docker-compose.dev.yml ps
curl http://localhost:2222/api/company
```

Keep `docker-compose.yml` (prod `image:`) untouched while you iterate locally — only `docker-compose.dev.yml` matters for your day-to-day.
