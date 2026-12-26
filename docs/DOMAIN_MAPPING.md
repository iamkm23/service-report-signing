# Domain → VPS Mapping — servicereport.example.com

How your subdomain points to your VPS and serves the app.

## 1) Big picture

```
Staff / Client browser
        |
        |  https://servicereport.example.com
        |  https://servicereport.example.com/s/<token>
        v
+-------------------------------+
|  DNS  example.com     |  <-- IT manages this zone
|  A  servicereport  -> 203.0.113.10  (your VPS public IP)
+-------------------------------+
        |
        v
+-------------------------------+
|  VPS  203.0.113.10            |  <-- you manage this
|  :80 / :443  Caddy / Nginx   |  terminates SSL (*.example.com)
|    |                         |
|    |-- /api/*  -->  api:3001  |  Express + PDF + auth (NEXT builds signing links)
|    |-- /*      -->  web:3000  |  Next.js (admin + signing page)
|    |                         |
|    +----> MongoDB Atlas -----|  or local mongo_data volume
+-------------------------------+
```

* **DNS** is just a phonebook: `servicereport.example.com = your VPS IP`.
* **VPS** is the server that *answers* for that name (reads `Host:` header, serves the right site, provides SSL).
* **App** reads that name from the request Host (via `X-Forwarded-Host`); no `NEXT_PUBLIC_*` build needed. Optional `BASE_URL` in `.env` can override if your proxy strips Host.

## 2) What to ask IT (takes 2 minutes)

In the `example.com` DNS zone (Cloudflare / GoDaddy / company DNS):

```
Type:  A
Name:  servicereport
Value: 203.0.113.10   <- your VPS public IP (find with `curl ifconfig.me` on VPS)
TTL:   3600 (or Auto)
```

If they use CNAME instead:

```
Type:  CNAME
Name:  servicereport
Value: vps123.provider.com.   <- hostname that already resolves to VPS IP
```

No other change — they keep control of the main domain.

## 3) What you do on the VPS (once)

**a) Open ports**

```bash
sudo ufw allow 80,443/tcp
```

**b) Set env to match the subdomain (before building!)**

```env
# .env (WEB_PORT controls host mapping like immich's 2283)
WEB_PORT=2222
SESSION_SECRET=<openssl rand -hex 32>
MONGODB_URI=mongodb+srv://user:pass@cluster.../service-report-signing
# Optional: COMPANY_NAME="Your Company Pte Ltd" (also editable in App Settings → Company)
```

No rebuild needed for domain/company changes — runtime via `/api/company`.

**c) Reverse proxy (handles hostname + auto-HTTPS)**

Caddy is simplest (auto Let's Encrypt). Put next to `docker-compose.yml`:

```caddy
# Caddyfile — single port like immich (api has no host port)
servicereport.example.com {
  reverse_proxy web:3000
}
```

`docker-compose.yml` exposes only `web` on `${WEB_PORT:-2222}:3000` (api internal `api:3001`); Caddy/Nginx listens on `80/443` and proxies to `web:3000`.

**d) Build**

```bash
docker compose up --build -d
docker compose logs -f
```

## 4) Flow for a signing link

```
1. Staff creates report in https://servicereport.example.com/admin
   -> API saves report, generates token, returns link
   -> Link = BASE_URL + /s/<token>
   -> = https://servicereport.example.com/s/ab12...

2. Staff sends that link via WhatsApp

3. Client opens https://servicereport.example.com/s/ab12...
   Browser -> DNS (VPS IP) -> VPS Caddy (SSL OK) -> web:3000
   web proxies /api/* to api:3001 internally (browser uses relative /api, no NEXT_PUBLIC_*) -> shows clean signing UI

4. Client signs -> POST /api/sign/<token> -> PDF now has both signatures
   Download: https://servicereport.example.com/api/sign/<token>/pdf
```

If DNS still points elsewhere, the link will be unreachable — that’s why the IT `A` record must match your VPS IP exactly.

## 5) How to verify

```bash
# on any machine
dig servicereport.example.com   # should return VPS IP
curl -i https://servicereport.example.com/health
curl -i https://servicereport.example.com/admin   # should return HTML
```

If `dig` is wrong, tell IT to fix the A record. If `curl` fails but `dig` is right, check VPS firewall / Caddy logs.

## 6) Common mistakes

* Forgetting `SESSION_SECRET` rotation -> all staff logged out (keep it stable).
* Exposing `api:3001` on host (`3001:3001`) — keep it internal; only `web` needs `${WEB_PORT:-2222}:3000`.
