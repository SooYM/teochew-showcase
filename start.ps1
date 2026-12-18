[CmdletBinding()]
param([switch]$Check)

$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot
$HarnessDir = Join-Path $env:USERPROFILE '.codex\harness'
$RegistryPath = Join-Path $HarnessDir 'ports.json'
$PortEventScript = Join-Path $HarnessDir 'Write-PortEvent.ps1'
$DataDir = Join-Path $ProjectRoot 'data\mysql'
$LogDir = Join-Path $ProjectRoot 'storage\logs'
$Mysqld = 'C:\xampp\mysql\bin\mysqld.exe'
$Php = 'C:\xampp\php\php.exe'
$Owner = 'teochew-showcase'
$WebPort = 3360
$DbPort = 3369

function Write-Lifecycle([string]$Event, [string]$Service, [int]$Port, [string]$Detail) {
    if (Test-Path -LiteralPath $PortEventScript -PathType Leaf) {
        & $PortEventScript -Event $Event -Owner $Owner -Service $Service -Port $Port -Detail $Detail -ProjectPath $ProjectRoot
    }
}

function Assert-Reservation([int]$Port, [string[]]$AllowedServices) {
    if (-not (Test-Path -LiteralPath $RegistryPath -PathType Leaf)) {
        throw "Port registry missing at $RegistryPath."
    }
    $reg = Get-Content -LiteralPath $RegistryPath -Raw | ConvertFrom-Json
    $match = @($reg.reservations | Where-Object {
        $_.port -eq $Port -and $_.owner -eq $Owner -and $_.status -eq 'reserved' -and ($_.service -in $AllowedServices)
    })
    if ($match.Count -ne 1) {
        throw "Port $Port is not reserved for $Owner ($($AllowedServices -join '/')) in $RegistryPath."
    }
    $normExpected = [IO.Path]::GetFullPath($ProjectRoot).TrimEnd('\')
    $normActual = [IO.Path]::GetFullPath($match[0].projectPath).TrimEnd('\')
    if (-not [string]::Equals($normExpected, $normActual, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Port $Port projectPath mismatch in $RegistryPath ($normActual vs $normExpected)."
    }
}

function Get-ListenerInfo([int]$Port) {
    $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $conn) { return $null }
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
    return [pscustomobject]@{
        Port        = $Port
        Pid         = $conn.OwningProcess
        Name        = if ($proc) { $proc.Name } else { 'unknown' }
        CommandLine = if ($proc) { [string]$proc.CommandLine } else { '' }
    }
}

function Test-OwnDatabase {
    $info = Get-ListenerInfo $DbPort
    if (-not $info) { return 'stopped' }
    if ($info.Name -notlike 'mysqld*' -or ($info.CommandLine -notlike "*$DataDir*")) {
        throw "Port $DbPort is occupied by non-Teochew-Showcase process PID $($info.Pid) ($($info.Name)). Stop it manually; no fallback port selected."
    }
    return "running (PID $($info.Pid))"
}

function Test-DatabaseReady {
    $autoload = (Join-Path $ProjectRoot 'backend\autoload.php').Replace('\', '/')
    $rootFwd = $ProjectRoot.Replace('\', '/')
    $checkCode = "require '$autoload'; `$c = new TeochewShowcase\Config\AppConfig('$rootFwd'); (new TeochewShowcase\Database\Connection(`$c))->pdo()->query('SELECT 1'); echo 'DB_OK';"
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & $Php -r $checkCode 2>&1
        return ($LASTEXITCODE -eq 0 -and ($out -join '') -match 'DB_OK')
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $prev
    }
}

Assert-Reservation -Port $WebPort -AllowedServices @('web')
Assert-Reservation -Port $DbPort -AllowedServices @('mysql')

if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot '.env') -PathType Leaf)) {
    throw 'Missing .env file. Copy .env.example to .env first.'
}
if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot 'public\app.html') -PathType Leaf)) {
    throw 'Missing public\app.html. Build frontend first: cd frontend && npm run build.'
}
if (-not (Test-Path -LiteralPath (Join-Path $DataDir 'mysql') -PathType Container)) {
    throw 'Isolated MariaDB data directory not initialized. Run scripts\init-db.ps1 first.'
}

$dbState = Test-OwnDatabase
$webInfo = Get-ListenerInfo $WebPort

if ($Check) {
    $dbReady = if ($dbState -ne 'stopped') { Test-DatabaseReady } else { $false }
    $webState = if ($webInfo) { "listening (PID $($webInfo.Pid), $($webInfo.Name))" } else { 'free' }
    Write-Output "Teochew Showcase check passed."
    Write-Output "  Project:  $ProjectRoot"
    Write-Output "  Web 3360: $webState"
    Write-Output "  DB  3369: $dbState (PDO ready: $dbReady)"
    exit 0
}

if ($webInfo) {
    throw "Port $WebPort is already in use by PID $($webInfo.Pid) ($($webInfo.Name)). Stop it before launching again."
}

if (-not (Test-Path -LiteralPath $LogDir -PathType Container)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

if ($dbState -eq 'stopped') {
    Write-Lifecycle 'starting' 'mysql' $DbPort 'Starting verified owned MariaDB instance.'
    Start-Process -FilePath $Mysqld -ArgumentList @(
        "`"--datadir=$DataDir`"",
        "--port=$DbPort",
        "--bind-address=127.0.0.1",
        "--console",
        "--skip-grant-tables=0"
    ) -WindowStyle Hidden | Out-Null

    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-DatabaseReady) { $ready = $true; break }
    }
    if (-not $ready) {
        throw "MariaDB failed to become PDO-ready on 127.0.0.1:$DbPort."
    }
    Write-Lifecycle 'started' 'mysql' $DbPort 'Owned MariaDB instance ready.'
}

Write-Lifecycle 'starting' 'web' $WebPort 'Starting Teochew Showcase PHP built-in server.'
$phpArgs = @(
    '-d', 'display_errors=0',
    '-d', 'log_errors=1',
    '-d', ("error_log=" + (Join-Path $LogDir 'php-error.log')),
    '-S', "127.0.0.1:$WebPort",
    '-t', (Join-Path $ProjectRoot 'public'),
    (Join-Path $ProjectRoot 'public\router.php')
)
$argString = ($phpArgs | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
$webProcess = Start-Process -FilePath $Php -ArgumentList $argString -WorkingDirectory $ProjectRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $LogDir 'web-output.log') `
    -RedirectStandardError (Join-Path $LogDir 'web-error.log')

try {
    $deadline = [DateTime]::UtcNow.AddSeconds(25)
    $httpReady = $false
    do {
        $webProcess.Refresh()
        if ($webProcess.HasExited) {
            throw 'PHP server exited prematurely. Inspect storage\logs\web-error.log.'
        }
        try {
            $res = Invoke-RestMethod "http://127.0.0.1:$WebPort/api/health" -TimeoutSec 2
            if ($res.ok -eq $true) {
                $httpReady = $true
                break
            }
        } catch { }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)

    if (-not $httpReady) {
        throw "HTTP readiness check failed on http://127.0.0.1:$WebPort within 25 seconds."
    }

    Write-Lifecycle 'ready' 'web' $WebPort "Verified HTTP health and database; PHP PID $($webProcess.Id)."
    Write-Output "Teochew Showcase running at http://127.0.0.1:$WebPort (DB 127.0.0.1:$DbPort, PHP PID $($webProcess.Id))"
    $webProcess.WaitForExit()
} finally {
    $webProcess.Refresh()
    if (-not $webProcess.HasExited) {
        $webProcess.Kill()
        $webProcess.WaitForExit()
    }
    Write-Lifecycle 'stopped' 'web' $WebPort "Tracked PHP child $($webProcess.Id) stopped."
    $webProcess.Dispose()
}
