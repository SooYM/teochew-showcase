<?php
declare(strict_types=1);

use Teochew\Config\AppConfig;
use Teochew\Database\Connection;
use Teochew\Database\SchemaMigrator;

$rootDir = dirname(__DIR__);
require_once $rootDir . '/backend/autoload.php';

$config = new AppConfig($rootDir);
$connection = new Connection($config);
$migrator = new SchemaMigrator($connection, $config);
$migrator->migrateAndSeed();

echo "Migration and seed completed successfully.\n";
echo "Superadmin: " . $config->get('SUPERADMIN_EMAIL', 'ai@qiu.edu.my') . "\n";
