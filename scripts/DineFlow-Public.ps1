# Public test links for DineFlow through free Cloudflare quick tunnels (no account, no domain).
# Links change every run; QR codes printed earlier stop working; the PC must stay on.
# The Platform Admin (5175) is off unless you say yes at the prompt.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root 'backend\.env'
$urlFile = Join-Path $root 'scripts\public-tunnel.local.txt'
$logDir = Join-Path $env:TEMP 'dineflow-tunnels'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$script:started = @()

function Set-PublicGuestUrl([string]$value) {
    $lines = Get-Content $envFile
    $found = $false
    $out = foreach ($l in $lines) {
        if ($l -match '^PUBLIC_GUEST_URL=') { $found = $true; "PUBLIC_GUEST_URL=$value" } else { $l }
    }
    if (-not $found) { $out += "PUBLIC_GUEST_URL=$value" }
    Set-Content -Path $envFile -Value $out -Encoding utf8
    Push-Location $root
    try { docker compose -f docker/compose.yml up -d app queue scheduler | Out-Null } finally { Pop-Location }
}

function Start-CloudflareTunnel([string]$exe, [int]$port, [string]$name) {
    # Cloudflare answers 429 when it is busy; wait longer each time, and say so.
    $waits = @(20, 45, 90, 120)
    for ($attempt = 0; $attempt -le $waits.Count; $attempt++) {
        $log = Join-Path $logDir "cf-$port-$attempt.log"
        Remove-Item $log -ErrorAction SilentlyContinue
        $p = Start-Process -FilePath $exe -ArgumentList @('tunnel', '--url', "http://localhost:$port", '--no-autoupdate') -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden -PassThru
        $script:started += $p
        for ($i = 0; $i -lt 45; $i++) {
            Start-Sleep -Seconds 1
            $text = ''
            foreach ($f in @($log, "$log.err")) { if (Test-Path $f) { $text += Get-Content $f -Raw } }
            if ($text -match 'https://[a-z0-9-]+\.trycloudflare\.com') { return $matches[0] }
            if ($text -match '429|Too Many|Tunnelstore request failed') { break }
            if ($p.HasExited) { break }
        }
        if ($p.HasExited -eq $false) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
        if ($attempt -lt $waits.Count) {
            Write-Warning "Cloudflare is rate-limiting quick tunnels for $name. Waiting $($waits[$attempt]) seconds, then trying again."
            Start-Sleep -Seconds $waits[$attempt]
        }
    }
    return $null
}

function Start-LocalTunnel([string]$npxExe, [int]$port) {
    $log = Join-Path $logDir "lt-$port.log"
    Remove-Item $log -ErrorAction SilentlyContinue
    $p = Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', "npx --yes localtunnel --port $port") -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden -PassThru
    $script:started += $p
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 1
        $text = ''
        foreach ($f in @($log, "$log.err")) { if (Test-Path $f) { $text += Get-Content $f -Raw } }
        if ($text -match 'https://[a-z0-9-]+\.loca\.lt') { return $matches[0] }
        if ($p.HasExited) { return $null }
    }
    return $null
}

function Start-Ngrok([string]$exe, [int]$port, [string]$tokenFile) {
    $token = (Get-Content $tokenFile -Raw).Trim()
    if (-not $token) { return $null }
    $env:NGROK_AUTHTOKEN = $token
    $log = Join-Path $logDir "ngrok-$port.log"
    Remove-Item $log -ErrorAction SilentlyContinue
    $p = Start-Process -FilePath $exe -ArgumentList @('http', "$port", '--log', 'stdout', '--log-format', 'json') -RedirectStandardOutput $log -WindowStyle Hidden -PassThru
    $script:started += $p
    try { for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        try { $api = Invoke-RestMethod -Uri 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 3 } catch { continue }
        $pub = @($api.tunnels | Where-Object { $_.public_url -like 'https://*' })
        if ($pub.Count -gt 0) { return $pub[0].public_url }
    } } finally { Remove-Item Env:NGROK_AUTHTOKEN -ErrorAction SilentlyContinue }
    return $null
}

function Test-Url([string]$url) {
    try { (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 8).StatusCode -eq 200 } catch { $false }
}

try {
    Write-Host ''
    Write-Host '== DineFlow public links ==' -ForegroundColor Cyan

    # 1. The apps must already be running.
    $checks = @{ 'API' = 'http://localhost:8000/up'; 'Guest app' = 'http://localhost:5173/'; 'Restaurant dashboard' = 'http://localhost:5174/' }
    $withPlatform = (Read-Host 'Also publish the Platform Admin (5175)? It holds money and staff logins. Type yes to include it, anything else to skip') -eq 'yes'
    if ($withPlatform) { $checks['Platform Admin'] = 'http://localhost:5175/' }
    foreach ($name in $checks.Keys) {
        if (-not (Test-Url $checks[$name])) { throw "$name is not answering at $($checks[$name]). Start DineFlow-Start.bat first." }
    }

    # 2. Free tunnel providers, tried in order. Cloudflare first; localtunnel (npx, no account) and ngrok
    #    (only with a token the owner saved in the git-ignored file) are the fallbacks.
    $cf = Get-Command cloudflared -ErrorAction SilentlyContinue
    if (-not $cf) {
        Write-Host 'Installing cloudflared with winget (free)...'
        winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements | Out-Host
        $cf = Get-Command cloudflared -ErrorAction SilentlyContinue
    }
    $ngrok = Get-Command ngrok -ErrorAction SilentlyContinue
    $ngrokToken = Join-Path $root 'scripts\ngrok-token.local.txt'
    $npx = Get-Command npx -ErrorAction SilentlyContinue

    # 3. One tunnel per app, started a few seconds apart so Cloudflare's quick-tunnel limit is less likely.
    $ports = [ordered]@{ 'Guest menu (scan the table QR)' = 5173; 'Restaurant dashboard' = 5174 }
    if ($withPlatform) { $ports['Platform Admin'] = 5175 }
    $links = [ordered]@{}
    $providerUsed = @{}
    foreach ($name in $ports.Keys) {
        $port = $ports[$name]
        if ($links.Count -gt 0) { Start-Sleep -Seconds 5 }
        $url = $null
        if ($cf) { $url = Start-CloudflareTunnel $cf.Source $port $name }
        if ($url) { $providerUsed[$name] = 'Cloudflare' }
        if (-not $url -and $npx) {
            Write-Host "Trying localtunnel for $name (no account, free)..."
            $url = Start-LocalTunnel $npx.Source $port
            if ($url) { $providerUsed[$name] = 'localtunnel' }
        }
        if (-not $url -and $ngrok -and (Test-Path $ngrokToken)) {
            Write-Host "Trying ngrok for $name (your token file)..."
            $url = Start-Ngrok $ngrok.Source $port $ngrokToken
            if ($url) { $providerUsed[$name] = 'ngrok' }
        }
        if (-not $url) { throw "No free public address for $name. Cloudflare may be rate-limiting this network; wait 10 minutes and run again. See docs/PUBLIC_TESTING.md." }
        $links[$name] = $url
    }

    # 4. The guest app's QR links use the public address while the tunnel runs.
    $guest = $links['Guest menu (scan the table QR)']
    Set-PublicGuestUrl $guest
    Start-Sleep -Seconds 8

    $report = @('DineFlow public links (valid only while this window is open)', (Get-Date -Format 'yyyy-MM-dd HH:mm'), '')
    foreach ($name in $links.Keys) { $report += "$name`: $($links[$name])" }
    $report += ''
    $report += 'Tables: a QR made now uses the guest link above. Older printed QR codes do not work.'
    Set-Content -Path $urlFile -Value $report -Encoding utf8

    Write-Host ''
    Write-Host '+------------------------------------------------------------+' -ForegroundColor Green
    foreach ($name in $links.Keys) { Write-Host ("| {0,-30} {1,-27}|" -f $name, $links[$name]) -ForegroundColor Green }
    Write-Host '+------------------------------------------------------------+' -ForegroundColor Green
    Write-Host "Saved to $urlFile (git-ignored). Links change each run. Keep this window open and the PC on."
    Write-Host 'Press Enter to stop the tunnels and go back to local links.'
    [void](Read-Host)
}
finally {
    foreach ($p in $script:started) { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    try { Set-PublicGuestUrl '' ; Write-Host 'Local links restored.' } catch { Write-Warning "Could not clear PUBLIC_GUEST_URL: $_. Clear it in backend\.env and run docker compose up -d app." }
}
