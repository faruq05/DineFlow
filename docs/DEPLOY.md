# DineFlow — Putting it on a server

Every value below is filled into `docker/prod/.env` or the admin screens. No code change is needed.

## Fill these values
| What | Where |
|---|---|
| Server (2 vCPU, 4 GB, Docker), ports 80 and 443 open | your host |
| Three domains with DNS A records to the server | `ORDER_DOMAIN`, `STAFF_DOMAIN`, `PLATFORM_DOMAIN` |
| A fourth domain for the public website | `SITE_DOMAIN` (also sets the canonical links and sitemap; rebuild after a change). Then platform Settings: public contact details and where website messages are emailed. Publish the real plans in the platform admin |
| TLS certificates (automatic, Let's Encrypt) | `SSL_EMAIL` |
| App key, database password, credential key (`openssl rand -base64 32`, keys as `base64:...`) | `APP_KEY`, `DB_PASSWORD`, `PLATFORM_CREDENTIALS_KEY` |
| SMTP account for password resets | `MAIL_*` |
| SMS seller | `SMS_DRIVER=gateway`, then platform Settings (`docs/SMS.md`) |
| WhatsApp (optional) | platform Settings (`docs/SMS.md`) |
| Guests paying online (optional) | `PAYMENT_DRIVER=sslcommerz`, then each owner: dashboard Settings, Payments |
| DineFlow charging restaurants online (optional) | platform Settings: SSLCommerz slots, provider `sslcommerz` |
| AI waiter (optional) | `COMPOSE_PROFILES=ai`, `AI_ENABLED=true`, `AI_INTERNAL_SECRET`, a Gemini or Groq key |
| Backups | cron, below |

## First start
```
git clone https://github.com/faruq05/DineFlow.git && cd DineFlow
cp docker/prod/.env.example docker/prod/.env      # fill it in
sh docker/prod/first-boot.sh                      # refuses while values are missing
```
Then create your admin account with the command it prints. Each restaurant signs up at `https://<STAFF_DOMAIN>`, sets its menu, charges and tables, and prints the QR codes.

Sign-in uses bearer tokens and each app calls the API on its own domain, so there are no cookie, CORS or stateful-domain settings to fill. Caddy is the only proxy in front of PHP.

## Before real guests
- Guests confirm their phone with a code, so an SMS seller has to be connected.
- SSLCommerz was built from their SDK and has never talked to a real store. Run one payment on a sandbox store (success, cancel and a closed browser) before going live, and check the IPN address is set in their panel. Refunds are made in SSLCommerz's panel.
- To rehearse without providers, set `APP_ENV=staging` and `SMS_DRIVER=mock`: codes show on screen. Do not give a staging site to real guests.

## Updating
`git pull`, then the same `up -d --build` and `migrate --force`. Take a backup first.

## Backups
```
sh docker/backup.sh docker/prod/compose.yml docker/prod/.env
sh docker/restore-drill.sh backups/db-<stamp>.dump docker/prod/compose.yml docker/prod/.env
```
Run the backup nightly from cron, copy the files to another machine, and run the drill monthly.

## Load test (2026-12-23, local)
Production images on one 8-core Windows PC (WSL 2), one restaurant with 40 dishes, default 20 PHP workers, 3 second bursts. All requests returned 200.

| Request | At once | Per second | p50 | p95 |
|---|---|---|---|---|
| Guest menu | 1 | 15 | 68 ms | 85 ms |
| Guest menu | 10 | 38 | 280 ms | 380 ms |
| Guest menu | 30 | 33 | 938 ms | 1632 ms |
| Kitchen board (few orders) | 10 | 69 | 142 ms | 211 ms |

Enough for the pilot. The guest menu levels off near 35 to 40 a second on this PC; cache it if a server shows the same under real use. Not measured: ordering writes, the AI waiter, long runs, a real server.
