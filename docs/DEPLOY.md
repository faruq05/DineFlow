# DineFlow — Putting it on a server

Needed from the owner: a server (2 vCPU, 4 GB is enough for a pilot) with Docker, two domain names pointing at it, and an SMS provider.

## First start
```
git clone https://github.com/faruq05/DineFlow.git && cd DineFlow
cp docker/prod/.env.example docker/prod/.env      # fill it in
docker compose -f docker/prod/compose.yml --env-file docker/prod/.env up -d --build
docker compose -f docker/prod/compose.yml --env-file docker/prod/.env exec app php artisan migrate --force
docker compose -f docker/prod/compose.yml --env-file docker/prod/.env exec app php artisan dineflow:make-admin you@example.com
```
Each restaurant then signs up at `https://<STAFF_DOMAIN>`, sets its menu, charges and tables, and prints the QR codes.

## What stops a real launch today
- **SMS.** Guests confirm their phone with a code, and only a mock sender exists. With `APP_ENV=production` the app refuses to start with the mock. Once a provider is chosen, its adapter goes behind `SmsProvider`.
- **Online payment** stays off (`PAYMENT_DRIVER=none`) until a real gateway has credentials.

When the SMS adapter is added, cap codes per phone number and per restaurant per day, so nobody can run up the bill.

To rehearse before then, set `APP_ENV=staging`: codes are shown on screen and no SMS is sent. Do not give a staging site to real guests.

## Updating
`git pull`, then the same `up -d --build` and `migrate --force`. Take a backup first.

## Backups
```
sh docker/backup.sh docker/prod/compose.yml docker/prod/.env
sh docker/restore-drill.sh backups/db-<stamp>.dump docker/prod/compose.yml docker/prod/.env
```
Run the backup nightly from cron, copy the files to another machine, and run the drill monthly.
