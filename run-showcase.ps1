param([switch]$Check)
$launcher = Join-Path $PSScriptRoot 'scripts\launcher.php'
if ($Check) { & 'C:\xampp\php\php.exe' $launcher '--check' } else { & 'C:\xampp\php\php.exe' $launcher }
exit $LASTEXITCODE
