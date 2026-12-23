# Public test links for DineFlow through free Cloudflare quick tunnels (no account, no domain).
# Links change every run; QR codes printed earlier stop working; the PC must stay on.
# The Platform Admin (5175) is off unless you say yes at the prompt.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root 'backend\.env'
$urlFile = Join-Path $root 'scripts\public-tunnel.local.txt'
$logDir = Join-Path $env:TEMP 'dineflow-tunnels'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$started = @()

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

    # 2. cloudflared, free, from winget if missing.
    $cf = Get-Command cloudflared -ErrorAction SilentlyContinue
    if (-not $cf) {
        Write-Host 'Installing cloudflared with winget (free)...'
        winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements | Out-Host
        $cf = Get-Command cloudflared -ErrorAction SilentlyContinue
        if (-not $cf) { throw 'cloudflared is not on PATH. Open a new terminal after installing, then run this again.' }
    }

    # 3. One quick tunnel per app; read the address each prints.
    $ports = [ordered]@{ 'Guest menu (scan the table QR)' = 5173; 'Restaurant dashboard' = 5174 }
    if ($withPlatform) { $ports['Platform Admin'] = 5175 }
    $links = [ordered]@{}
    foreach ($name in $ports.Keys) {
        $port = $ports[$name]
        $log = Join-Path $logDir "tunnel-$port.log"
        Remove-Item $log -ErrorAction SilentlyContinue
        $p = Start-Process -FilePath $cf.Source -ArgumentList @('tunnel', '--url', "http://localhost:$port", '--no-autoupdate') -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden -PassThru
        $started += $p
        $url = $null
        for ($i = 0; $i -lt 60 -and -not $url; $i++) {
            Start-Sleep -Seconds 1
            $text = ''
            foreach ($f in @($log, "$log.err")) { if (Test-Path $f) { $text += Get-Content $f -Raw } }
            if ($text -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $url = $matches[0] }
        }
        if (-not $url) { throw "No public address for $name after 60 seconds. See $log" }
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
    foreach ($p in $started) { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    try { Set-PublicGuestUrl '' ; Write-Host 'Local links restored.' } catch { Write-Warning "Could not clear PUBLIC_GUEST_URL: $_. Clear it in backend\.env and run docker compose up -d app." }
}
