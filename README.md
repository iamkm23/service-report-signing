# Service Report Signing — monorepo (Next.js + Express + MongoDB)

Self-hosted signing system — monorepo edition:
- **Staff** at `/admin` (Docker dev: `http://localhost:2222`, native dev: `http://localhost:3000`)
- **Client** at `/s/<token>` (same web app, proxied to Express API)
- **API** internal only at `http://api:3001` (or `:3001` in native dev); browser uses relative `/api/*`
- After signing: report locks, signed PDF generated, email/WhatsApp notifications
- Report numbers: `YYYYMMDDSRnn` (e.g. `20261223SR01`); the daily sequence restarts at `01` each day (Singapore time)

## Structure

```
apps/api   Express 5.1 — MongoDB, PDF, email, WhatsApp, auth
apps/web   Next.js 16.5.3 — admin dashboard + signing page
```

## Quick start (local dev)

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

- `SESSION_SECRET` — long random string (used for JWT)
- `BASE_URL` — public URL seen in signing links (e.g. `http://localhost:2222` or `https://sign.yourdomain.com`)
- `WEB_PORT` — host port for web (default `2222` like immich's `2283`; only `web` is exposed)
- `MONGODB_URI` — `mongodb://mongo:27017/service-report-signing` (local) or Atlas `mongodb+srv://...`
- `COMPANY_NAME` — default company name placeholder (also editable at runtime in App Settings → Company, no rebuild)
- `SMTP_*`, `OFFICE_EMAIL` — email copies
- `WHATSAPP_*` — Cloud API (or use wa.me button)

## VPS deployment (Docker)

This is the recommended production path — `web` on `:80`, `api` internal, MongoDB either local or Atlas.

### 1) Prerequisites on VPS

```bash
# Ubuntu/Debian
sudo apt update && sudo apt install -y docker.io docker-compose-plugin git
sudo systemctl enable --now docker
```

### 2) Clone & env

```bash
git clone <your-repo-url> service-report-signing
cd service-report-signing
cp .env.example .env
nano .env
```

Set for production:

```env
BASE_URL=https://sign.yourdomain.com
WEB_PORT=2222
COMPANY_NAME="Your Company Pte Ltd"   # placeholder — also editable in App Settings → Company
SESSION_SECRET=<openssl rand -hex 32>

# MongoDB — pick one:

# Option A) Local (simple, data in mongo_data volume)
MONGODB_URI=mongodb://mongo:27017/service-report-signing

# Option B) Atlas (recommended for prod)
# MONGODB_URI=mongodb+srv://user:pass@cluster.xxxxx.mongodb.net/service-report-signing?retryWrites=true&w=majority

# Email / WhatsApp optional
SMTP_HOST=
OFFICE_EMAIL=
WHATSAPP_TOKEN=
```

### 3a) With local Mongo (docker-compose default)

```bash
docker compose up --build -d   # prod: docker compose up -d (pulls ghcr.io images)
docker compose logs -f
# web: http://<VPS_IP>:2222/admin (single port like immich's 2283, controlled by WEB_PORT)
# api: internal http://api:3001 only (no host port)
```

Data persists in the `mongo_data` volume. Back it up with `docker run --rm -v service-report-signing_mongo_data:/data -v $(pwd):/backup alpine tar czf /backup/mongo_backup.tgz /data`.

### 3b) With Atlas (no local mongo container)

Comment out the `mongo` service and the `MONGODB_URI` override, then restart:

```yaml
# docker-compose.yml
services:
#  mongo:   <- comment out
#    image: mongo:7
  api:
    environment:
      # - MONGODB_URI=mongodb://mongo:27017/service-report-signing  <- remove, use .env Atlas URI
      - PORT=3001
```

```bash
docker compose up --build -d
# api logs should show: [api] MongoDB connected: mongodb+srv://...
```

Whitelist your VPS IP in Atlas → Network Access, and keep a strong Atlas user password.

### 4) Create first admin & staff

Open `https://sign.yourdomain.com/admin` → **First-time setup (create admin)** → email + password + name → Log in.

As admin, go **App Settings** → **Staff management** → create colleagues as `staff` (they can `＋ New report` and `Reports` but cannot see App Settings).

### 5) SSL / domain

Put nginx or Caddy in front of `web:3000` (single port like immich — no api port exposed):

```caddy
sign.yourdomain.com {
  reverse_proxy web:3000
}
```

No `NEXT_PUBLIC_*` rebuild needed — browser uses relative `/api` via Next.js rewrites; company name is changed in App Settings → Company.

### 6) Updates

```bash
git pull
docker compose up --build -d
```

### 7) Logs & health

```bash
docker compose logs -f api web
curl http://localhost:2222/api/company   # via web proxy (api has no host port)
# api is internal only (http://api:3001); only web is published
```

Keep Node 20.9+, keep `SESSION_SECRET` stable across restarts, and back up MongoDB (Atlas does this automatically).

## License

[MIT](./LICENSE) © 2026 iamkm23
