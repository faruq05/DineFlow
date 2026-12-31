# Testing DineFlow on a phone (same Wi-Fi)

1. Connect the phone to the same Wi-Fi as the PC (set the PC's network to "Private").
2. First time only: right-click `scripts\allow-phone-access.bat` > Run as administrator (opens ports 5173-5176 on private networks).
3. Double-click `DineFlow-Start.bat` (Docker Desktop must be running). It finds the PC's Wi-Fi address and prints phone links.
4. On the phone open `http://<PC address>:5173/t/<table token>` (the launcher prints one), or scan a QR made after step 3.
   Dashboard: `:5174`, platform admin: `:5175`, website: `:5176`.

How it works: the apps listen on all addresses and send `/api` to the backend through their own server, so no API address needs changing.
QR links use `CUSTOMER_APP_URL`; while that still says localhost, the backend swaps in `LAN_HOST` (set by the launcher) or the private
address the dashboard was opened on (`App\Support\Config\CustomerUrl`). A real `CUSTOMER_APP_URL` is never overridden.
Existing printed codes keep the address they were made with; make new ones (or rotate) after the address changes.

## Testing from outside the building (optional)
For a phone on mobile data, or a tester elsewhere, use `scripts\DineFlow-Public.bat`: it gives free public links for the guest app and dashboard. See [PUBLIC_TESTING.md](PUBLIC_TESTING.md). Links change each run, and the Platform Admin is only included if you say so.
