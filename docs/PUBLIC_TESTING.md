# Testing DineFlow from anywhere (free, temporary)

Uses Cloudflare "quick tunnels": no account, no domain, no cost. Your PC serves the apps and Cloudflare gives each one a public `https://….trycloudflare.com` address.

## Before you start
1. Start DineFlow with `scripts\DineFlow-Start.bat` (Docker Desktop running). Wait for the windows to finish starting.
2. Make sure the demo logins have strong passwords. Do this before any link is shared (see below).

## Steps
1. Double-click `scripts\DineFlow-Public.bat`.
2. It asks whether to include the **Platform Admin**. Type `yes` only when you need it: it holds money and staff logins. Otherwise press Enter.
3. If `cloudflared` is missing, it installs it with winget (free).
4. It prints the links in a box and saves them to `scripts\public-tunnel.local.txt` (git-ignored).
5. Keep the window open. Press Enter in it to stop the links and restore local addresses.

## Things to know
- **Links change every run.** Send the new ones each time.
- **QR codes printed earlier stop working.** While the tunnel runs, a new QR made in the dashboard points to the public guest link. When it stops, QR links go back to the LAN or localhost address.
- **The PC must stay on** and awake, with Docker running.
- **Speed depends on your upload.** Photos and the AI chat stream go through Cloudflare.
- **Do not use real customer data or real money.** Payments stay test/cash only (`PAYMENT_DRIVER=none` in development).

## Passwords (change before sharing)
The demo accounts (owner and staff, `@urbanplate.test`, and the platform super admin) were created with known passwords. Anyone with a link can try them.
- Change the owner and super admin passwords before you share a link. The platform command `php artisan dineflow:make-admin <email> --reset` gives the super admin a new random password, shown once in your own terminal. Save it to a local file, not chat.
- Owner passwords can be changed from the dashboard after you sign in with the current one, or with the password-reset email (Mailpit locally).
- Keep the new passwords in a local, git-ignored file (`scripts\public-credentials.local.txt` is ignored).

## What the script changes
- It sets `PUBLIC_GUEST_URL` in `backend\.env` while the tunnels run, then clears it when you stop. Nothing is committed.
- It recreates the `app`, `queue` and `scheduler` containers to load that value.
- It does not change the database.

## Free providers and the rate limit
The launcher tries these in order, one app at a time, about 5 seconds apart:

1. **Cloudflare quick tunnels** (`cloudflared`, installed with winget). Free, no account. Cloudflare can answer `429 Tunnelstore request failed` when it is busy. The launcher then waits 20, 45, 90 and 120 seconds, says so in the window, and tries again. If it still fails, it moves to the next provider.
2. **localtunnel** (`npx localtunnel`, needs Node.js). Free, no account. Its links look like `https://<name>.loca.lt`. On first visit a page asks for a *tunnel password*: it is the public IP address of the PC, which the page shows you. Enter that once in the browser.
3. **ngrok**, only if you have saved a token yourself in `scripts\ngrok-token.local.txt` (git-ignored, one line). Never paste the token into chat.

Whichever provider gives the link, the guest QR links use it while the launcher runs.

When you press Enter to stop, the launcher stops every tunnel process it started and restores the local addresses.

## Troubleshooting
- "not answering": start DineFlow-Start.bat first.
- No public address from any provider: wait 10 minutes and run the script again. Logs are in `%TEMP%\dineflow-tunnels`.
- Vite says "Blocked request": the app was started before the `.trycloudflare.com` allowance. Restart that panel window (Ctrl+C, then `pnpm dev:…` again).
