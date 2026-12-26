# Service Report Signing — monorepo (Next.js + Express + MongoDB)

Self-hosted signing system — monorepo edition:
- **Staff** at `/admin` (default `http://localhost:2222`, native dev `http://localhost:3000`)
- **Client** at `/s/<token>` (same web app, proxied to Express API)
- **API** internal only at `http://api:3001` (or `:3001` in native dev); browser uses relative `/api/*`
- After signing: report locks, signed PDF generated, email/WhatsApp notifications
- Report numbers: `YYYYMMDDSRnn` (e.g. `20261223SR01`); the daily sequence restarts at `01` each day (Singapore time)

## Self-host with Docker (prebuilt images)

For end users: no source, Node or build needed — just Docker (Docker Desktop on macOS/Windows, Docker Engine + Compose plugin on Linux). The prebuilt images are public on GHCR.

### 1) Download two files

```bash
mkdir service-report-signing && cd service-report-signing

curl -O https://raw.githubusercontent.com/iamkm23/service-report-signing/main/docker-compose.yml
curl -O https://raw.githubusercontent.com/iamkm23/service-report-signing/main/.env.example

cp .env.example .env
```

Or download [`docker-compose.yml`](https://raw.githubusercontent.com/iamkm23/service-report-signing/main/docker-compose.yml) and [`.env.example`](https://raw.githubusercontent.com/iamkm23/service-report-signing/main/.env.example) in the browser.

### 2) Configure `.env`

Generate a secret and paste it into `.env`:

```bash
openssl rand -hex 32
nano .env
```

Minimum for local self-hosting:

```env
SESSION_SECRET=<paste generated secret>
WEB_PORT=2222
MONGODB_URI=mongodb://mongo:27017/service-report-signing
```

Optional:
- `BASE_URL` — public URL used in signing links (e.g. `http://localhost:2222` or `https://sign.yourdomain.com`)
- `COMPANY_NAME` — default company name on PDFs/emails (also editable later in App Settings → Company)
- `SMTP_*`, `OFFICE_EMAIL`, `WHATSAPP_*` — email copies / WhatsApp sending

### 3) Pull and start

```bash
docker compose pull
docker compose up -d
docker compose logs -f
```

Open **http://localhost:2222/admin** (or the `WEB_PORT` you set) → **First-time setup** → create the admin account. Then add staff under **App Settings → Staff management**.

Data is stored in the `mongo_data` Docker volume and survives restarts/updates. **Do not run `docker compose down -v`** — that deletes the volume and all reports.

### Update / pin a version

```bash
docker compose pull && docker compose up -d
```

The images in `docker-compose.yml` use `:latest`. To stay on a specific release, change both image lines to that version, e.g. `ghcr.io/iamkm23/service-report-signing-api:1.0.0` and `ghcr.io/iamkm23/service-report-signing-web:1.0.0`.

## VPS / production deployment (domain + HTTPS)

1. On the VPS, install Docker and download the same two files as above, then set in `.env`:

```env
BASE_URL=https://sign.yourdomain.com
WEB_PORT=2222
COMPANY_NAME="Your Company Pte Ltd"
SESSION_SECRET=<openssl rand -hex 32>
MONGODB_URI=mongodb://mongo:27017/service-report-signing
```

2. Start the stack (prebuilt images, no build):

```bash
docker compose pull
docker compose up -d
docker compose logs -f
```

3. Put Caddy or Nginx in front of the web port and terminate HTTPS there. Caddy on the host example:

```caddy
sign.yourdomain.com {
  reverse_proxy 127.0.0.1:2222
}
```

Open `https://sign.yourdomain.com/admin` → **First-time setup**. Only `web` is published; `api` stays on the internal Docker network (`api:3001`).

### Using MongoDB Atlas instead of the bundled container

**1) Point `.env` at Atlas** (no `docker-compose.yml` edit needed):

```env
MONGODB_URI=mongodb+srv://user:pass@cluster.xxxxx.mongodb.net/service-report-signing?retryWrites=true&w=majority
```

Whitelist your server/public IP in **Atlas → Network Access**, then apply and verify:

```bash
docker compose up -d                    # recreates api with the new URI
docker compose logs api | grep MongoDB  # should show mongodb+srv://...
```

At this point the app uses Atlas; the bundled `mongo` container just sits there unused. No compose edit is required.

**2) Optional — remove the unused local MongoDB container.** Edit `docker-compose.yml` and comment out the entire `mongo:` service block **and** the `depends_on:` block under `api:` (commenting out `mongo:` alone is not enough because `api` depends on it):

```yaml
services:
  # mongo:
  #   image: mongo:7
  #   restart: unless-stopped
  #   volumes:
  #     - mongo_data:/data/db
  #   healthcheck:
  #     test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
  #     interval: 5s
  #     timeout: 3s
  #     retries: 10
  #     start_period: 10s

  api:
    image: ghcr.io/iamkm23/service-report-signing-api:latest
    env_file: .env
    environment:
      # Keep this line — it passes the Atlas URI from .env into the container
      - MONGODB_URI=${MONGODB_URI:-mongodb://mongo:27017/service-report-signing}
      - PORT=3001
      - NODE_ENV=production
    # depends_on:
    #   mongo:
    #     condition: service_healthy
    restart: unless-stopped
```

Then restart and remove the old local mongo container:

```bash
docker compose up -d --remove-orphans
```

The `mongo_data` volume (if any local data exists there) is left untouched; `--remove-orphans` only stops and removes the now-unused `mongo` container. Do **not** use `down -v`.

### Updates, logs & backups

```bash
docker compose pull && docker compose up -d   # update
docker compose logs -f api web                # logs
curl http://localhost:2222/api/company        # health via web proxy (should return companyName)
```

Back up the bundled MongoDB volume:

```bash
docker run --rm -v service-report-signing_mongo_data:/data -v "$(pwd)":/backup mongo:7 mongodump --out /backup/dump-$(date +%F)
```

See [`docs/GHCR_DEPLOYMENT.md`](./docs/GHCR_DEPLOYMENT.md) for GHCR details and [`docs/DOMAIN_MAPPING.md`](./docs/DOMAIN_MAPPING.md) for domain/reverse-proxy notes.

## Local development (from source)

Need Node 20.9+ and Docker (for MongoDB). Pick one path:

### A) Docker dev stack (no local Node install needed)

```bash
cp .env.example .env
# edit .env: set SESSION_SECRET (e.g. openssl rand -hex 32); WEB_PORT defaults to 2222
docker compose -f docker-compose.dev.yml up --build -d
```

Open `http://localhost:2222/admin` (or the `WEB_PORT` you set) — create the first admin via **First-time setup**.

### B) Native dev (hot reload)

```bash
# 1) MongoDB on your machine (skip if you already have MongoDB on 127.0.0.1:27017)
docker run -d --name mongo-dev -p 127.0.0.1:27017:27017 mongo:7

# 2) Env — set MONGODB_URI=mongodb://127.0.0.1:27017/service-report-signing and SESSION_SECRET
cp .env.example .env

# 3) Install & run both (api on :3001, web on :3000)
npm install
npm run dev
# or separately: npm run dev:api / npm run dev:web
```

Open `http://localhost:3000/admin` — create the first admin via **First-time setup**.

## Env vars

See `.env.example`. Key ones:

- `SESSION_SECRET` — long random string (used for JWT); must not be left as the placeholder in production
- `BASE_URL` — public URL seen in signing links (e.g. `http://localhost:2222` or `https://sign.yourdomain.com`)
- `WEB_PORT` — host port for web (default `2222`; only `web` is exposed)
- `MONGODB_URI` — `mongodb://mongo:27017/service-report-signing` (bundled container) or Atlas `mongodb+srv://...`
- `COMPANY_NAME` — default company name placeholder (also editable at runtime in App Settings → Company, no rebuild)
- `COOKIE_SECURE` — optional `true`/`false` to force Secure session cookies (default: automatic from request protocol)
- `SMTP_*`, `OFFICE_EMAIL` — email copies
- `WHATSAPP_*` — Cloud API (or use the wa.me button)

## Structure

```
apps/api   Express 5.1 — MongoDB, PDF, email, WhatsApp, auth
apps/web   Next.js 16.5.3 — admin dashboard + signing page
```

## License

[MIT](./LICENSE) © 2026 iamkm23
