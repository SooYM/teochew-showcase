[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $root 'data\mysql'
$installDb = 'C:\xampp\mysql\bin\mysql_install_db.exe'
$mysqld = 'C:\xampp\mysql\bin\mysqld.exe'
$php = 'C:\xampp\php\php.exe'
$port = 3369

if (-not (Test-Path $installDb) -or -not (Test-Path $mysqld)) {
    throw "XAMPP MariaDB binaries not found under C:\xampp\mysql\bin."
}

$existing = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
if (-not (Test-Path (Join-Path $dataDir 'mysql'))) {
    New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
    Write-Output "Initializing isolated MariaDB data directory at $dataDir..."
    & $installDb --datadir="$dataDir" --service="" 2>&1 | Out-Null
}

$startedHere = $false
$proc = $null
if (-not $existing) {
    Write-Output "Starting MariaDB on 127.0.0.1:$port..."
    $proc = Start-Process -FilePath $mysqld -ArgumentList @(
        "`"--datadir=$dataDir`"",
        "--port=$port",
        "--bind-address=127.0.0.1",
        "--console",
        "--skip-grant-tables=0"
    ) -WindowStyle Hidden -PassThru
    $startedHere = $true

    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        $conn = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
        if ($conn) { $ready = $true; break }
    }
    if (-not $ready) {
        throw "MariaDB failed to listen on 127.0.0.1:$port within 15 seconds."
    }
}

Write-Output "Running schema migration and seeding superadmin ai@qiu.edu.my..."
& $php (Join-Path $root 'scripts\db-setup.php')
if ($LASTEXITCODE -ne 0) {
    throw "Migration failed with exit code $LASTEXITCODE."
}
Write-Output "Database ready on 127.0.0.1:$port."
