@echo off
setlocal
title DineFlow Launcher

set "PROJECT=E:\projects\DineFlow"
set "FRONTEND=%PROJECT%\frontend"
set "TABLE_PATH=/t/0eaaba6869aad2ca1da3c82c5cc2531328d6536ebb3fa810098d67fcd247c7b6"
set "TABLE_URL=http://localhost:5173%TABLE_PATH%"

echo.
echo ==========================================
echo             DINEFLOW STARTUP
echo ==========================================
echo.

REM Find this PC's Wi-Fi/LAN address so a phone on the same network can open DineFlow.
set "LAN_HOST="
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "$r=Get-NetRoute -DestinationPrefix 0.0.0.0/0 | Sort-Object RouteMetric | Select-Object -First 1; (Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $r.InterfaceIndex | Where-Object {$_.PrefixOrigin -ne 'WellKnown'} | Select-Object -First 1).IPAddress" 2^>nul`) do set "LAN_HOST=%%I"
if defined LAN_HOST (
    echo This PC on your network: %LAN_HOST%
) else (
    echo No network address found. Localhost still works; the phone steps need Wi-Fi.
)
echo.

REM Step 1: Docker Desktop must already be running.
echo [1/4] Checking Docker Engine...
docker info >nul 2>&1
if errorlevel 1 (
    echo.
    echo Docker is not running.
    echo Open Docker Desktop, wait until it says Running,
    echo then double-click this file again.
    echo.
    pause
    exit /b 1
)
echo Docker Engine is running.
echo.

if not exist "%PROJECT%\docker\compose.yml" (
    echo ERROR: Project not found at %PROJECT%
    pause
    exit /b 1
)

if not exist "%FRONTEND%\package.json" (
    echo ERROR: Frontend folder or package.json was not found.
    pause
    exit /b 1
)

REM Step 2: Start backend and AI together, using the AI profile.
echo [2/4] Starting backend and AI services...
start "DineFlow Backend + AI" cmd /k "cd /d %PROJECT% && docker compose -f docker/compose.yml --profile ai up -d && docker compose -f docker/compose.yml --profile ai ps"
if errorlevel 1 (
    echo Could not launch the backend terminal.
    pause
    exit /b 1
)

REM Step 3: Start customer/guest frontend in its own terminal.
echo [3/4] Starting guest app, dashboard and platform admin...
start "DineFlow Guest App" cmd /k "cd /d %FRONTEND% && pnpm dev:customer"

REM Step 4: Start dashboard frontend in its own terminal.
echo [4/4] Starting restaurant dashboard and platform admin...
start "DineFlow Dashboard" cmd /k "cd /d %FRONTEND% && pnpm dev:dashboard"
start "DineFlow Platform Admin" cmd /k "cd /d %FRONTEND% && pnpm dev:platform"
start "DineFlow Website" cmd /k "cd /d %FRONTEND% && pnpm dev:website"

echo.
echo Waiting 15 seconds for the frontends to start...
timeout /t 15 /nobreak >nul
start "" "%TABLE_URL%"
if defined LAN_HOST echo Table link for the phone: http://%LAN_HOST%:5173%TABLE_PATH%

echo.
echo ==========================================
echo DineFlow startup commands have been launched.
echo Keep all the terminal windows open.
echo Guest app:      http://localhost:5173
echo Dashboard:      http://localhost:5174
echo Platform admin: http://localhost:5175
echo Website:        http://localhost:5176
if defined LAN_HOST (
    echo.
    echo ON YOUR PHONE ^(same Wi-Fi^):
    echo Guest app:      http://%LAN_HOST%:5173
    echo Dashboard:      http://%LAN_HOST%:5174
    echo Platform admin: http://%LAN_HOST%:5175
    echo Website:        http://%LAN_HOST%:5176
    echo First time only: run scripts\allow-phone-access.bat as administrator.
    echo.
)
echo If a page loads before Vite is ready,
echo wait a moment and refresh the browser.
echo ==========================================
echo.
echo To stop the frontends, press Ctrl+C in their
echo respective terminal windows (Guest App, Dashboard, Platform Admin, Website).
echo To stop backend and AI containers, run this
echo from %PROJECT%:
echo docker compose -f docker/compose.yml --profile ai stop
echo.
echo Do NOT use "down -v"; it can delete database data.
echo.
pause
endlocal
