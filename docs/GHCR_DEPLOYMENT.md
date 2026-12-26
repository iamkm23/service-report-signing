# Self-Hosted Distribution via GHCR — Step-by-Step

**Goal:** You build once, push to GHCR. Users only download 2 files — `docker-compose.yml` + `.env` — then `docker compose up -d`. No `git clone`, no build.

GHCR = GitHub Container Registry. Same account as GitHub, same login.

---

## 0. Big Picture

```
YOU (maintainer)                              USER (VPS)

  apps/api ─┐
            ├─ docker build + push ─► ghcr.io/iamkm23/service-report-signing-api:latest ─┐
  apps/web ─┘                            ghcr.io/iamkm23/service-report-signing-web:latest ─┤ pull
                                                                 │  docker compose pull
  git tag v1.0.0 ─► GitHub Actions ── build & push ──────────────┘
                                                                 ▼
  Repo has:  docker-compose.yml (image:) ─► user: curl .../docker-compose.yml
             .env.example          ─► user: cp .env.example .env + edit
                                          docker compose up -d  (starts mongo+api+web)
```

You: push repo + tag. User: 2 downloads + 1 command.

---

## PART A — You (Maintainer): First-Time Setup

Do this ONCE on your Mac.

### Step 1 — Push your local repo to GitHub

```bash
cd service-report-signing

# If not yet a git repo:
git init
git add .
git commit -m "Initial release"

# Create an EMPTY repo on github.com first:
# github.com → New repository → Name: service-report-signing → Create (DO NOT init with README)

# Then link and push:
git branch -M main
git remote add origin https://github.com/iamkm23/service-report-signing.git
git push -u origin main

# Verify:
git remote -v
# should show: origin  https://github.com/iamkm23/service-report-signing.git (push)
```

If you already have a remote, just `git push origin main`.

### Step 2 — Create a Personal Access Token (PAT) for GHCR

GHCR login needs a token, not your GitHub password.

1. Open: `github.com → Settings → Developer settings → Personal access tokens → Tokens (classic)`
2. Click **Generate new token (classic)**
3. Note: `ghcr-push`
4. Expiration: `90 days` (or No expiration for server)
5. Check scopes:
   - ✅ `write:packages` (push images)
   - ✅ `read:packages` (pull images)
   - ✅ `delete:packages` (optional, to delete old versions)
6. Click **Generate token** → **COPY** the `ghp_xxxx` value immediately (you won't see it again).

Save it in a safe place (1Password / Notes). You can revoke/regenerate anytime.

### Step 3 — Login to GHCR from your Mac

```bash
# Paste your PAT when prompted (or use --password-stdin below)
echo "ghp_XXXXXXXXXXXXXXXXXXXX" | docker login ghcr.io -u iamkm23 --password-stdin

# Should say: Login Succeeded

# Test you are logged in:
docker pull hello-world  # any pull proves docker works
```

For automation (GitHub Actions), you **don't** need this — Actions uses `GITHUB_TOKEN` automatically. This login is only for **manual** `docker push` from your Mac.

### Step 4 — GitHub Actions workflow (included)

The workflow is already in the repo at `.github/workflows/docker-publish.yml`. It builds both images and pushes them whenever you push a `v*` tag (or run it manually from the Actions tab). Image names are derived from your GitHub repo owner automatically, so no edit to the workflow is needed.

Commit it if it isn't committed yet:

```bash
git add .github/workflows/docker-publish.yml
git commit -m "Add GHCR publish workflow"
git push origin main
```

### Step 5 — Image names in docker-compose.yml (already set)

[`docker-compose.yml`](../docker-compose.yml) already points at the images published under `iamkm23`:

```yaml
  api:
    image: ghcr.io/iamkm23/service-report-signing-api:latest
  web:
    image: ghcr.io/iamkm23/service-report-signing-web:latest
```

No edit is needed. If you fork the repo under a different GitHub account, replace `iamkm23` with that account's lowercase username (the workflow derives the owner automatically).

### Step 6 — Create your first release (builds + pushes)

```bash
# Make sure main is clean:
git status  # should be clean

# Tag a version (use semantic versioning: vMAJOR.MINOR.PATCH):
git tag v1.0.0
git push origin v1.0.0

# Watch the build:
# github.com → iamkm23/service-report-signing → Actions → "Build and Push to GHCR"
# You should see 2 jobs: api + web → green check in ~3-5 minutes
```

On success, you get:

```
ghcr.io/iamkm23/service-report-signing-api:1.0.0
ghcr.io/iamkm23/service-report-signing-api:1.0   → also created
ghcr.io/iamkm23/service-report-signing-api:latest

ghcr.io/iamkm23/service-report-signing-web:1.0.0
ghcr.io/iamkm23/service-report-signing-web:1.0
ghcr.io/iamkm23/service-report-signing-web:latest
```

### Step 7 — Make GHCR packages PUBLIC (critical)

By default GHCR packages are **private** → users get `401 pull access denied`.

1. After first push, go to: `github.com → Your avatar → Packages`
2. You will see `service-report-signing-api` and `service-report-signing-web`
3. Click each → **Package settings** (right sidebar) → scroll to **Danger Zone** → **Change visibility** → **Public** → confirm.
4. Verify: log out of docker and try pull without login:

```bash
docker logout ghcr.io
docker pull ghcr.io/iamkm23/service-report-signing-api:latest
# Should succeed without login = public ✅
docker login ghcr.io -u iamkm23 --password-stdin  # log back in
```

### Step 8 — (Optional) Manual push without waiting for a tag

If you want to push from your Mac directly (testing before tagging):

```bash
# api
docker build -f apps/api/Dockerfile \
  -t ghcr.io/iamkm23/service-report-signing-api:latest \
  -t ghcr.io/iamkm23/service-report-signing-api:1.0.0 .
docker push ghcr.io/iamkm23/service-report-signing-api:latest
docker push ghcr.io/iamkm23/service-report-signing-api:1.0.0

# web
docker build -f apps/web/Dockerfile \
  -t ghcr.io/iamkm23/service-report-signing-web:latest \
  -t ghcr.io/iamkm23/service-report-signing-web:1.0.0 .
docker push ghcr.io/iamkm23/service-report-signing-web:latest
docker push ghcr.io/iamkm23/service-report-signing-web:1.0.0
```

---

## PART B — User (VPS): 2-File Install

This is what you give users (or paste into README). They do **not** need `git`, `npm`, or source.

### On a fresh VPS (Ubuntu example)

```bash
# 1. Install docker (once)
sudo apt update && sudo apt install -y docker.io docker-compose-plugin
sudo systemctl enable --now docker

# 2. Create a folder and download the 2 files
mkdir service-report-signing && cd service-report-signing

curl -O https://raw.githubusercontent.com/iamkm23/service-report-signing/main/docker-compose.yml
curl -O https://raw.githubusercontent.com/iamkm23/service-report-signing/main/.env.example

cp .env.example .env

# 3. Edit secrets (MUST do before first run)
nano .env
# Set at minimum:
#   SESSION_SECRET=  ← run: openssl rand -hex 32  and paste
#   WEB_PORT=2222    ← host port like immich's 2283 (open http://YOUR_VPS_IP:2222)
# If SESSION_SECRET is left as placeholder, app exits with [fatal] in production.

# 4. Pull and start (no build)
docker compose pull
docker compose up -d

# 5. Check logs
docker compose logs -f
# Look for: [api] MongoDB connected  and  "Your Company ... API running"

# 6. Open in browser
# http://YOUR_VPS_IP  or  https://servicereport.example.com
# → First-time setup → create first admin account
```

For updates later:

```bash
docker compose pull && docker compose up -d
# pulls new :latest and restarts only changed services, keeps mongo_data
```

### What users NEVER do

* ❌ `git clone`
* ❌ `npm install`
* ❌ `docker compose build` (they `pull`)

---

## PART C — Versioning & Rollback

| Action | Command |
|---|---|
| **Release** | `git tag v1.0.1 && git push origin v1.0.1` → Actions pushes `1.0.1`, `1.0`, `latest` |
| **Pin stable** | Edit `docker-compose.yml`: `image: ghcr.io/iamkm23/service-report-signing-api:1.0.0` (not `latest`) |
| **Auto-update** | Keep `latest` → `docker compose pull && up -d` gets newest |
| **Rollback** | Change tag back to `1.0.0` then `pull && up -d` |

---

## PART D — Local vs Distribution Compose

| File | Has `build:` | Has `image: ghcr.io` | When to use |
|---|---|---|---|
| `docker-compose.yml` | ❌ | ✅ | **Users**: `curl .../docker-compose.yml` → `pull` |
| `docker-compose.dev.yml` | ✅ | ❌ | **Contributors / you**: `docker compose -f docker-compose.dev.yml up --build` |

Public repo now ships the `image:` compose as `docker-compose.yml` (real-world style). `docker-compose.dev.yml` is only for local build.

---

## PART E — VPS Checklist

1. **DNS** — IT creates `A servicereport → VPS_IP`
2. **Firewall** — open `80`/`443` only; `api` has no host port (internal `api:3001`, only `web` on `${WEB_PORT:-2222}:3000`)
3. **Reverse proxy** — Nginx/Caddy terminates TLS → proxies `web:3000` (see [`DOMAIN_MAPPING.md`](./DOMAIN_MAPPING.md))
4. **Env** — `NODE_ENV=production` (placeholder SESSION_SECRET aborts startup)
5. **Backups** — `mongo_data` volume holds all reports:
   ```bash
   docker run --rm -v service-report-signing_mongo_data:/data -v $(pwd):/backup mongo:7 mongodump --out /backup/dump-$(date +%F)
   ```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `401 pull access denied` / `403` | GHCR package still **private** → make it **Public** (Step 7) |
| `[fatal] SESSION_SECRET must be set` | `.env` still placeholder → `openssl rand -hex 32` and paste |
| `docker compose up` tries to build | You grabbed `docker-compose.dev.yml` instead of `docker-compose.yml` |
| Port `3001` open to internet | `api` should have no host port — keep only `web` on `${WEB_PORT:-2222}:3000` |
| `mongo_data` wiped | Never `docker compose down -v` on production (removes volume) |

---

*After your first successful `v1.0.0` push, make both GHCR packages **Public** (Step 7). The image names in [`docker-compose.yml`](../docker-compose.yml) already match `iamkm23`.*
