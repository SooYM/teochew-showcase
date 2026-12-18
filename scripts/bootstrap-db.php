<?php
declare(strict_types=1);

use Teochew\Config\AppConfig;
use Teochew\Database\Connection;
use Teochew\Database\SchemaMigrator;

$rootDir = dirname(__DIR__);
require_once $rootDir . '/backend/autoload.php';

$config = new AppConfig($rootDir);
$connection = new Connection($config);
(new SchemaMigrator($connection, $config))->migrateAndSeed();
echo "DB_BOOTSTRAP_OK\n";
