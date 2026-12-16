[CmdletBinding()]
param(
    [switch]$IncludePostgres,
    [string]$BackendDir = "",
    [int]$PostgresPort = 55436
)

$ErrorActionPreference = "Stop"

$FeRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if ([string]::IsNullOrWhiteSpace($BackendDir)) {
    $BackendDir = [System.IO.Path]::GetFullPath((Join-Path $FeRoot "..\ai-receptionist-web-be-java"))
}

$PoEnvDir = Join-Path $FeRoot "test-results\po-env"
$PidTargets = @(
    @{ Name = "HTTPS proxy"; File = (Join-Path $PoEnvDir "https-proxy.pid") },
    @{ Name = "Frontend preview"; File = (Join-Path $PoEnvDir "frontend.pid") },
    @{ Name = "Backend"; File = (Join-Path $PoEnvDir "backend.pid") }
)

function Stop-TrackedProcessTree {
    param(
        [string]$Name,
        [string]$PidFile
    )
    if (-not (Test-Path $PidFile)) {
        Write-Host "[SKIP] $Name (no PID file at $PidFile)"
        return
    }

    $raw = (Get-Content $PidFile -TotalCount 1 -ErrorAction SilentlyContinue)
    $procId = 0
    if (-not [int]::TryParse($raw, [ref]$procId) -or $procId -le 0) {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        Write-Host "[WARN] $Name had invalid PID file; removed $PidFile"
        return
    }

    $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($null -eq $proc) {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        Write-Host "[OK] $Name (PID $procId) already stopped"
        return
    }

    Write-Host "[..] Stopping $Name (PID $procId process tree)..."
    & taskkill.exe /PID $procId /T /F *> $null
    Start-Sleep -Milliseconds 300
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host "[OK] Stopped $Name (PID $procId)"
}

foreach ($target in $PidTargets) {
    Stop-TrackedProcessTree -Name $target.Name -PidFile $target.File
}

if ($IncludePostgres) {
    $pgCtl = Join-Path $BackendDir "target\pg17\bin\pg_ctl.exe"
    $pgIsReady = Join-Path $BackendDir "target\pg17\bin\pg_isready.exe"
    $pgDataDir = Join-Path $BackendDir "target\pg6"

    if ((Test-Path $pgIsReady) -and (Test-Path $pgCtl) -and (Test-Path $pgDataDir)) {
        & $pgIsReady -h 127.0.0.1 -p $PostgresPort -U postgres *> $null
        if ($LASTEXITCODE -eq 0) {
            Write-Host "[..] Stopping PostgreSQL ($pgDataDir)..."
            & $pgCtl -D $pgDataDir stop -m fast | Out-Null
            Write-Host "[OK] PostgreSQL stopped"
        }
        else {
            Write-Host "[OK] PostgreSQL already stopped"
        }
    }
}
