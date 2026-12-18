<?php
declare(strict_types=1);

use Teochew\Config\AppConfig;
use Teochew\Database\Connection;
use Teochew\Database\PortalSeeder;

$rootDir = dirname(__DIR__);
require_once $rootDir . '/backend/autoload.php';

$cfg = new AppConfig($rootDir);
$conn = new Connection($cfg);
(new PortalSeeder($conn->pdo()))->seedAll();
echo "PORTAL_SEED_OK\n";
