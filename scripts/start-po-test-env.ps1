[CmdletBinding()]
param(
    [switch]$Rebuild,
    [switch]$Https,
    [switch]$CheckOnly,
    [string]$BackendDir = "",
    [int]$PostgresPort = 55436,
    [int]$BackendPort = 18085,
    [int]$FrontendPort = 4180,
    [int]$HttpsPort = 4443
)

$ErrorActionPreference = "Stop"

$FeRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if ([string]::IsNullOrWhiteSpace($BackendDir)) {
    $BackendDir = [System.IO.Path]::GetFullPath((Join-Path $FeRoot "..\ai-receptionist-web-be-java"))
}

$PoEnvDir = Join-Path $FeRoot "test-results\po-env"
$CertDir = Join-Path $PoEnvDir "cert"
$BackendLog = Join-Path $PoEnvDir "backend.log"
$BackendErrLog = Join-Path $PoEnvDir "backend.err.log"
$FrontendLog = Join-Path $PoEnvDir "frontend.log"
$FrontendErrLog = Join-Path $PoEnvDir "frontend.err.log"
$HttpsProxyLog = Join-Path $PoEnvDir "https-proxy.log"
$HttpsProxyErrLog = Join-Path $PoEnvDir "https-proxy.err.log"
$PostgresLog = Join-Path $PoEnvDir "postgres.log"

$BackendPidFile = Join-Path $PoEnvDir "backend.pid"
$FrontendPidFile = Join-Path $PoEnvDir "frontend.pid"
$HttpsProxyPidFile = Join-Path $PoEnvDir "https-proxy.pid"
$HttpsProxyScript = Join-Path $PoEnvDir "https-proxy.mjs"
$PfxPath = Join-Path $CertDir "po-lan.pfx"

$PgBinDir = Join-Path $BackendDir "target\pg17\bin"
$PgIsReady = Join-Path $PgBinDir "pg_isready.exe"
$PgCtl = Join-Path $PgBinDir "pg_ctl.exe"
$PgDataDir = Join-Path $BackendDir "target\pg6"
$Phase5Script = Join-Path $BackendDir "scripts\phase5-local.ps1"
$CredFile = Join-Path $BackendDir "target\phase5-local.json"
$DistIndex = Join-Path $FeRoot "dist\index.html"
$PoseTaskAsset = Join-Path $FeRoot "public\game\v7\motion\v1\pose.task"
$DistPoseTaskAsset = Join-Path $FeRoot "dist\game\v7\motion\v1\pose.task"

function Test-PortListening {
    param([int]$Port)
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    return $null -ne $conn
}

function Test-PostgresReady {
    if (-not (Test-Path $PgIsReady)) { return $false }
    & $PgIsReady -h 127.0.0.1 -p $PostgresPort -U postgres *> $null
    return ($LASTEXITCODE -eq 0)
}

function Get-LanIPv4Addresses {
    $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object {
            $_.IPAddress -ne "127.0.0.1" -and
            $_.IPAddress -notlike "169.254.*" -and
            $_.AddressState -eq "Preferred"
        } |
        ForEach-Object {
            $iface = Get-NetAdapter -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue
            [PSCustomObject]@{
                IP      = $_.IPAddress
                Alias   = $_.InterfaceAlias
                Virtual = ($iface -and $iface.Virtual) -or ($_.InterfaceAlias -match "vEthernet|WSL|Hyper-V|Docker|Loopback")
            }
        } |
        Sort-Object Virtual, IP

    return @($ips | Select-Object -ExpandProperty IP -Unique)
}

function Invoke-HttpCheck {
    param(
        [string]$Url,
        [int]$TimeoutSec = 5,
        [hashtable]$Headers = @{}
    )
    try {
        $resp = Invoke-WebRequest -Uri $Url -Method Get -Headers $Headers -UseBasicParsing -TimeoutSec $TimeoutSec
        return [PSCustomObject]@{ Ok = ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300); StatusCode = $resp.StatusCode; Length = $resp.RawContentLength; Error = "" }
    }
    catch {
        $status = 0
        if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
            $status = [int]$_.Exception.Response.StatusCode
        }
        return [PSCustomObject]@{ Ok = $false; StatusCode = $status; Length = 0; Error = $_.Exception.Message }
    }
}

function Invoke-BackendAndCatalogCheck {
    param([string]$BaseUrl)
    if (Test-Path $CredFile) {
        try {
            $cred = Get-Content $CredFile -Raw | ConvertFrom-Json
            $loginBody = @{
                phoneNumber = $cred.student
                password    = $cred.password
                idDevice    = "po-env-healthcheck"
            } | ConvertTo-Json -Compress

            $loginResp = Invoke-RestMethod -Uri "$BaseUrl/api/v1/auth/login" -Method Post -ContentType "application/json" -Body $loginBody -TimeoutSec 10
            if (-not $loginResp.accessToken) {
                return [PSCustomObject]@{ Ok = $false; Detail = "Login succeeded without accessToken" }
            }
            $catalogResp = Invoke-WebRequest -Uri "$BaseUrl/api/v1/game/v7/catalog" -Method Get -Headers @{ Authorization = "Bearer $($loginResp.accessToken)" } -UseBasicParsing -TimeoutSec 10
            return [PSCustomObject]@{ Ok = ($catalogResp.StatusCode -eq 200); Detail = "login + /api/v1/game/v7/catalog HTTP $($catalogResp.StatusCode)" }
        }
        catch {
            return [PSCustomObject]@{ Ok = $false; Detail = $_.Exception.Message }
        }
    }

    $fallback = Invoke-HttpCheck -Url "$BaseUrl/api/v1/game/v7/catalog"
    if ($fallback.Ok -or $fallback.StatusCode -eq 401 -or $fallback.StatusCode -eq 403) {
        return [PSCustomObject]@{ Ok = $true; Detail = "/api/v1/game/v7/catalog responded HTTP $($fallback.StatusCode) (no phase5-local.json for auth)" }
    }
    return [PSCustomObject]@{ Ok = $false; Detail = $fallback.Error }
}

function New-EphemeralBase64Secret {
    param([int]$ByteLength = 64)
    $bytes = New-Object byte[] $ByteLength
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    return [Convert]::ToBase64String($bytes)
}

function Ensure-Directory {
    param([string]$Path)
    if (-not (Test-Path $Path)) {
        New-Item -ItemType Directory -Path $Path -Force | Out-Null
    }
}

function Start-PostgresIfNeeded {
    if (Test-PostgresReady) {
        Write-Host "[OK] PostgreSQL already ready on 127.0.0.1:$PostgresPort"
        return
    }
    if (-not (Test-Path $PgDataDir)) {
        throw "PostgreSQL data directory not found: $PgDataDir"
    }
    $postmasterPidFile = Join-Path $PgDataDir "postmaster.pid"
    if (Test-Path $postmasterPidFile) {
        $rawPid = Get-Content $postmasterPidFile -TotalCount 1 -ErrorAction SilentlyContinue
        $parsedPid = 0
        if ([int]::TryParse($rawPid, [ref]$parsedPid)) {
            $existing = Get-Process -Id $parsedPid -ErrorAction SilentlyContinue
            if (-not $existing) {
                Remove-Item $postmasterPidFile -Force -ErrorAction SilentlyContinue
            }
        }
    }

    Write-Host "[..] Starting PostgreSQL on 127.0.0.1:$PostgresPort..."
    & $PgCtl -D $PgDataDir -l $PostgresLog -o "-h 127.0.0.1 -p $PostgresPort" start | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "pg_ctl start failed with exit code $LASTEXITCODE. Check $PostgresLog"
    }

    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
        if (Test-PostgresReady) {
            Write-Host "[OK] PostgreSQL ready on 127.0.0.1:$PostgresPort"
            return
        }
        Start-Sleep -Milliseconds 500
    }
    throw "PostgreSQL did not become ready on 127.0.0.1:$PostgresPort within 20s"
}

function Start-BackendIfNeeded {
    if (Test-PortListening -Port $BackendPort) {
        Write-Host "[OK] Backend already listening on 127.0.0.1:$BackendPort"
        return
    }

    $hadJwt = -not [string]::IsNullOrWhiteSpace($env:PHASE5_JWT)
    if (-not $hadJwt) {
        $env:PHASE5_JWT = New-EphemeralBase64Secret -ByteLength 64
    }

    Write-Host "[..] Starting standard Spring Boot Backend on 127.0.0.1:$BackendPort (log: $BackendLog)..."
    try {
        $proc = Start-Process -FilePath "powershell.exe" `
            -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $Phase5Script, "-Standard") `
            -WorkingDirectory $BackendDir `
            -RedirectStandardOutput $BackendLog `
            -RedirectStandardError $BackendErrLog `
            -WindowStyle Hidden `
            -PassThru
        Set-Content -Path $BackendPidFile -Value $proc.Id -Encoding ascii
    }
    finally {
        if (-not $hadJwt) {
            Remove-Item Env:PHASE5_JWT -ErrorAction SilentlyContinue
        }
    }

    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline) {
        if (Test-PortListening -Port $BackendPort) {
            Write-Host "[OK] Backend listening on 127.0.0.1:$BackendPort (PID $($proc.Id))"
            return
        }
        if ($proc.HasExited) {
            throw "Backend process exited early (exit code $($proc.ExitCode)). Check $BackendLog and $BackendErrLog"
        }
        Start-Sleep -Seconds 2
    }
    throw "Backend did not start listening on 127.0.0.1:$BackendPort within 90s. Check $BackendLog"
}

function Build-FrontendIfNeeded {
    if (-not $Rebuild -and (Test-Path $DistIndex)) {
        Write-Host "[OK] Frontend dist/ already exists (pass -Rebuild to force rebuild)"
        return
    }

    Write-Host "[..] Building Frontend production dist/ with VITE_JAVA_API_URL=/api/v1..."
    $prevApiUrl = $env:VITE_JAVA_API_URL
    $env:VITE_JAVA_API_URL = "/api/v1"
    Push-Location $FeRoot
    try {
        & cmd.exe /c "npm run build"
        if ($LASTEXITCODE -ne 0) {
            throw "Frontend build failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
        if ($null -eq $prevApiUrl) {
            Remove-Item Env:VITE_JAVA_API_URL -ErrorAction SilentlyContinue
        }
        else {
            $env:VITE_JAVA_API_URL = $prevApiUrl
        }
    }
    Write-Host "[OK] Frontend dist/ built"
}

function Start-FrontendIfNeeded {
    if (Test-PortListening -Port $FrontendPort) {
        Write-Host "[OK] Frontend preview already listening on 0.0.0.0:$FrontendPort"
        return
    }

    Write-Host "[..] Starting Vite preview on 0.0.0.0:$FrontendPort (log: $FrontendLog)..."
    $proc = Start-Process -FilePath "cmd.exe" `
        -ArgumentList @("/c", "npm run preview -- --host 0.0.0.0 --port $FrontendPort --strictPort") `
        -WorkingDirectory $FeRoot `
        -RedirectStandardOutput $FrontendLog `
        -RedirectStandardError $FrontendErrLog `
        -WindowStyle Hidden `
        -PassThru
    Set-Content -Path $FrontendPidFile -Value $proc.Id -Encoding ascii

    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
        if (Test-PortListening -Port $FrontendPort) {
            Write-Host "[OK] Frontend preview listening on 0.0.0.0:$FrontendPort (PID $($proc.Id))"
            return
        }
        if ($proc.HasExited) {
            throw "Frontend preview exited early (exit code $($proc.ExitCode)). Check $FrontendLog and $FrontendErrLog"
        }
        Start-Sleep -Milliseconds 500
    }
    throw "Frontend preview did not start listening on port $FrontendPort within 20s"
}

function Write-HttpsProxyScript {
    $js = @'
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';

const pfxPath = process.env.PO_HTTPS_PFX_PATH;
const passphrase = process.env.PO_HTTPS_PFX_PASS;
const listenPort = Number(process.env.PO_HTTPS_PORT || 4443);
const targetHost = '127.0.0.1';
const targetPort = Number(process.env.PO_FRONTEND_PORT || 4180);

const options = {
  pfx: fs.readFileSync(pfxPath),
  passphrase,
};

const server = https.createServer(options, (req, res) => {
  const headers = { ...req.headers };
  headers['x-forwarded-proto'] = 'https';
  const proxyReq = http.request(
    {
      hostname: targetHost,
      port: targetPort,
      path: req.url,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );
  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain' });
    }
    res.end('Bad Gateway: ' + err.message);
  });
  req.pipe(proxyReq, { end: true });
});

server.listen(listenPort, '0.0.0.0', () => {
  console.log(`HTTPS proxy listening on 0.0.0.0:${listenPort} -> http://${targetHost}:${targetPort}`);
});
'@
    Set-Content -Path $HttpsProxyScript -Value $js -Encoding utf8
}

function Start-HttpsProxyIfNeeded {
    if (Test-PortListening -Port $HttpsPort) {
        Write-Host "[OK] HTTPS proxy already listening on 0.0.0.0:$HttpsPort"
        return
    }

    Ensure-Directory -Path $CertDir
    $lanIps = Get-LanIPv4Addresses
    $sanParts = @("DNS=localhost", "IPAddress=127.0.0.1")
    foreach ($ip in $lanIps) {
        $sanParts += "IPAddress=$ip"
    }
    $sanExt = "2.5.29.17={text}" + ($sanParts -join "&")

    $passplain = New-EphemeralBase64Secret -ByteLength 24
    $securePass = ConvertTo-SecureString -String $passplain -AsPlainText -Force

    Write-Host "[..] Generating local self-signed certificate in $CertDir..."
    $cert = New-SelfSignedCertificate `
        -Subject "CN=TaekLink-PO-Local" `
        -CertStoreLocation "Cert:\CurrentUser\My" `
        -KeyAlgorithm RSA `
        -KeyLength 2048 `
        -NotAfter (Get-Date).AddDays(30) `
        -TextExtension @($sanExt)

    try {
        Export-PfxCertificate -Cert $cert -FilePath $PfxPath -Password $securePass | Out-Null
    }
    finally {
        Remove-Item -Path ("Cert:\CurrentUser\My\" + $cert.Thumbprint) -Force -ErrorAction SilentlyContinue
    }

    Write-HttpsProxyScript

    $env:PO_HTTPS_PFX_PATH = $PfxPath
    $env:PO_HTTPS_PFX_PASS = $passplain
    $env:PO_HTTPS_PORT = "$HttpsPort"
    $env:PO_FRONTEND_PORT = "$FrontendPort"

    Write-Host "[..] Starting Node HTTPS proxy on 0.0.0.0:$HttpsPort -> http://127.0.0.1:$FrontendPort..."
    try {
        $proc = Start-Process -FilePath "node" `
            -ArgumentList @($HttpsProxyScript) `
            -WorkingDirectory $FeRoot `
            -RedirectStandardOutput $HttpsProxyLog `
            -RedirectStandardError $HttpsProxyErrLog `
            -WindowStyle Hidden `
            -PassThru
        Set-Content -Path $HttpsProxyPidFile -Value $proc.Id -Encoding ascii
    }
    finally {
        Remove-Item Env:PO_HTTPS_PFX_PATH, Env:PO_HTTPS_PFX_PASS, Env:PO_HTTPS_PORT, Env:PO_FRONTEND_PORT -ErrorAction SilentlyContinue
        $passplain = $null
    }

    $deadline = (Get-Date).AddSeconds(15)
    while ((Get-Date) -lt $deadline) {
        if (Test-PortListening -Port $HttpsPort) {
            Write-Host "[OK] HTTPS proxy listening on 0.0.0.0:$HttpsPort (PID $($proc.Id))"
            return
        }
        if ($proc.HasExited) {
            throw "HTTPS proxy exited early (exit code $($proc.ExitCode)). Check $HttpsProxyLog and $HttpsProxyErrLog"
        }
        Start-Sleep -Milliseconds 500
    }
    throw "HTTPS proxy did not start listening on port $HttpsPort within 15s"
}

function Invoke-HealthChecks {
    param([switch]$IsCheckOnly)

    $failures = 0

    $pgOk = Test-PostgresReady
    if ($pgOk) {
        Write-Host "[PASS] PostgreSQL pg_isready (127.0.0.1:$PostgresPort)"
    }
    else {
        Write-Host "[$(if ($IsCheckOnly) { 'INFO' } else { 'FAIL' })] PostgreSQL not ready on 127.0.0.1:$PostgresPort"
        if (-not $IsCheckOnly) { $failures++ }
    }

    $beUp = Test-PortListening -Port $BackendPort
    if ($beUp) {
        $beCheck = Invoke-BackendAndCatalogCheck -BaseUrl "http://127.0.0.1:$BackendPort"
        if ($beCheck.Ok) {
            Write-Host "[PASS] Backend API ($($beCheck.Detail))"
        }
        else {
            Write-Host "[FAIL] Backend API check failed: $($beCheck.Detail)"
            $failures++
        }
    }
    else {
        Write-Host "[$(if ($IsCheckOnly) { 'INFO' } else { 'FAIL' })] Backend not listening on 127.0.0.1:$BackendPort"
        if (-not $IsCheckOnly) { $failures++ }
    }

    $feUp = Test-PortListening -Port $FrontendPort
    if ($feUp) {
        $gameCheck = Invoke-HttpCheck -Url "http://127.0.0.1:$FrontendPort/game"
        if ($gameCheck.Ok) {
            Write-Host "[PASS] Frontend /game (HTTP $($gameCheck.StatusCode))"
        }
        else {
            Write-Host "[FAIL] Frontend /game failed: $($gameCheck.Error)"
            $failures++
        }

        $poseCheck = Invoke-HttpCheck -Url "http://127.0.0.1:$FrontendPort/game/v7/motion/v1/pose.task"
        if ($poseCheck.Ok -and $poseCheck.Length -gt 0) {
            Write-Host "[PASS] MediaPipe asset /game/v7/motion/v1/pose.task (HTTP $($poseCheck.StatusCode), $($poseCheck.Length) bytes)"
        }
        else {
            Write-Host "[FAIL] MediaPipe asset /game/v7/motion/v1/pose.task failed (status=$($poseCheck.StatusCode), $($poseCheck.Error))"
            $failures++
        }

        if ($beUp) {
            $proxyCheck = Invoke-BackendAndCatalogCheck -BaseUrl "http://127.0.0.1:$FrontendPort"
            if ($proxyCheck.Ok) {
                Write-Host "[PASS] Frontend /api proxy ($($proxyCheck.Detail))"
            }
            else {
                Write-Host "[FAIL] Frontend /api proxy failed: $($proxyCheck.Detail)"
                $failures++
            }
        }
    }
    else {
        Write-Host "[$(if ($IsCheckOnly) { 'INFO' } else { 'FAIL' })] Frontend preview not listening on port $FrontendPort"
        if (-not $IsCheckOnly) { $failures++ }
    }

    if ($Https -or (Test-PortListening -Port $HttpsPort)) {
        if (Test-PortListening -Port $HttpsPort) {
            $env:NODE_TLS_REJECT_UNAUTHORIZED = "0"
            try {
                $httpsProbe = & node -e "fetch('https://127.0.0.1:$HttpsPort/game').then(r => { console.log(r.status); process.exit(r.ok ? 0 : 1); }).catch(e => { console.error(e.message); process.exit(1); })"
                if ($LASTEXITCODE -eq 0) {
                    Write-Host "[PASS] HTTPS proxy /game (HTTP $httpsProbe on port $HttpsPort)"
                }
                else {
                    Write-Host "[FAIL] HTTPS proxy /game probe failed"
                    $failures++
                }
            }
            finally {
                Remove-Item Env:NODE_TLS_REJECT_UNAUTHORIZED -ErrorAction SilentlyContinue
            }
        }
        else {
            Write-Host "[$(if ($IsCheckOnly) { 'INFO' } else { 'FAIL' })] HTTPS proxy not listening on port $HttpsPort"
            if (-not $IsCheckOnly) { $failures++ }
        }
    }

    return $failures
}

# --- Prerequisite checks ---
$prereqs = @(
    @{ Name = "Backend repo"; Path = $BackendDir },
    @{ Name = "pg_isready.exe"; Path = $PgIsReady },
    @{ Name = "pg_ctl.exe"; Path = $PgCtl },
    @{ Name = "phase5-local.ps1"; Path = $Phase5Script },
    @{ Name = "MediaPipe pose.task"; Path = $PoseTaskAsset }
)

$missingPrereqs = @()
foreach ($item in $prereqs) {
    if (-not (Test-Path $item.Path)) {
        $missingPrereqs += "$($item.Name): $($item.Path)"
    }
}
if ($missingPrereqs.Count -gt 0) {
    throw ("Missing prerequisites:`n - " + ($missingPrereqs -join "`n - "))
}

if ($CheckOnly) {
    Write-Host "=== PO Test Env CheckOnly ==="
    Write-Host "[OK] Prerequisites verified (backend repo, pg17 tools, phase5-local.ps1, pose.task)"
    if (Test-Path $DistIndex) {
        Write-Host "[OK] Production build dist/index.html present"
    }
    else {
        Write-Host "[WARN] Production build dist/index.html missing (will build on start)"
    }
    if (Test-Path $DistPoseTaskAsset) {
        Write-Host "[OK] Production MediaPipe asset dist/game/v7/motion/v1/pose.task present"
    }
    else {
        Write-Host "[WARN] Production MediaPipe asset dist/game/v7/motion/v1/pose.task missing"
    }
    if (Test-Path $CredFile) {
        Write-Host "[OK] Test credential file exists: $CredFile"
    }
    else {
        Write-Host "[WARN] Test credential file not yet generated: $CredFile"
    }
    if ($Https) {
        $hasNewSelfSigned = $null -ne (Get-Command New-SelfSignedCertificate -ErrorAction SilentlyContinue)
        Write-Host "[$(if ($hasNewSelfSigned) { 'OK' } else { 'FAIL' })] New-SelfSignedCertificate available for -Https"
        if (-not $hasNewSelfSigned) { exit 1 }
    }
    $checkFailures = Invoke-HealthChecks -IsCheckOnly
    if ($checkFailures -gt 0) { exit 1 }
    exit 0
}

Ensure-Directory -Path $PoEnvDir

Start-PostgresIfNeeded
Start-BackendIfNeeded
Build-FrontendIfNeeded
Start-FrontendIfNeeded
if ($Https) {
    Start-HttpsProxyIfNeeded
}

Write-Host ""
Write-Host "=== Health Checks ==="
$failures = Invoke-HealthChecks
if ($failures -gt 0) {
    throw "PO test environment started with $failures failing health check(s)."
}

$lanIps = Get-LanIPv4Addresses
Write-Host ""
Write-Host "=== PO Test Environment Ready ==="
Write-Host "Local HTTP : http://127.0.0.1:$FrontendPort/game"
foreach ($ip in $lanIps) {
    Write-Host "LAN HTTP   : http://${ip}:$FrontendPort/game"
}
if ($Https) {
    Write-Host "Local HTTPS: https://127.0.0.1:$HttpsPort/game"
    foreach ($ip in $lanIps) {
        Write-Host "LAN HTTPS  : https://${ip}:$HttpsPort/game"
    }
    Write-Host "Note       : Mobile camera access on LAN requires HTTPS; accept the local self-signed cert warning on first visit."
}
Write-Host "Credentials: ..\ai-receptionist-web-be-java\target\phase5-local.json"
Write-Host "Stop cmd   : powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\stop-po-test-env.ps1"
