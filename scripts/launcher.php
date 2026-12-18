<?php
declare(strict_types=1);

$root = dirname(__DIR__);
require_once $root . '/backend/autoload.php';

use TeochewShowcase\Config\AppConfig;
use TeochewShowcase\Database\Connection;

$checkOnly = in_array('--check', $argv ?? [], true);
$webPort = 3360;
$dbPort = 3369;
$php = 'C:\\xampp\\php\\php.exe';
$mysqld = 'C:\\xampp\\mysql\\bin\\mysqld.exe';
$dataDir = $root . '\\data\\mysql';

$isPortOpen = static function (int $port): bool {
    $fp = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.5);
    if (is_resource($fp)) {
        fclose($fp);
        return true;
    }
    return false;
};

$isDbReady = static function () use ($root): bool {
    try {
        $cfg = new AppConfig($root);
        (new Connection($cfg))->pdo()->query('SELECT 1');
        return true;
    } catch (\Throwable) {
        return false;
    }
};

$webUp = $isPortOpen($webPort);
$dbUp = $isPortOpen($dbPort);
$dbReady = $dbUp ? $isDbReady() : false;

if ($checkOnly) {
    echo "Teochew Showcase check passed.\n";
    echo "  Project:  {$root}\n";
    echo '  Web 3360: ' . ($webUp ? 'listening' : 'free') . "\n";
    echo '  DB  3369: ' . ($dbUp ? 'running' : 'stopped') . ' (PDO ready: ' . ($dbReady ? 'True' : 'False') . ")\n";
    exit(0);
}

if ($webUp) {
    fwrite(STDERR, "Port {$webPort} is already in use. Stop it before launching again.\n");
    exit(1);
}

if (!$dbUp) {
    echo "Starting owned MariaDB on 127.0.0.1:{$dbPort}...\n";
    $cmd = sprintf('start /B "" "%s" "--datadir=%s" --port=%d --bind-address=127.0.0.1 --console --skip-grant-tables=0 > NUL 2>&1', $mysqld, $dataDir, $dbPort);
    pclose(popen('cmd /c ' . $cmd, 'r'));
    $ready = false;
    for ($i = 0; $i < 30; $i++) {
        usleep(500000);
        if ($isDbReady()) {
            $ready = true;
            break;
        }
    }
    if (!$ready) {
        fwrite(STDERR, "MariaDB failed to become ready on 127.0.0.1:{$dbPort}.\n");
        exit(1);
    }
}

echo "Teochew Showcase: http://127.0.0.1:{$webPort} (DB 127.0.0.1:{$dbPort}) - Ctrl+C stops web server.\n";
$publicDir = $root . '\\public';
$router = $publicDir . '\\app.php';
$serveCmd = sprintf('"%s" -d display_errors=0 -d log_errors=1 -S 127.0.0.1:%d -t "%s" "%s"', $php, $webPort, $publicDir, $router);
passthru($serveCmd, $code);
exit($code);
