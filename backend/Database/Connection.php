<?php
declare(strict_types=1);

namespace Teochew\Database;

use PDO;
use PDOException;
use RuntimeException;
use Teochew\Config\AppConfig;

final class Connection
{
    private ?PDO $pdo = null;

    public function __construct(private readonly AppConfig $config)
    {
    }

    public function pdo(): PDO
    {
        if ($this->pdo !== null) {
            return $this->pdo;
        }

        $host = $this->config->get('DB_HOST', '127.0.0.1');
        $port = $this->config->getInt('DB_PORT', 3249);
        $dbName = $this->config->get('DB_NAME', 'teochew_2027');
        $user = $this->config->get('DB_USER', 'root');
        $pass = $this->config->get('DB_PASS', '');

        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $host, $port, $dbName);
        try {
            $pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci, sql_mode='STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'",
            ]);
        } catch (PDOException $e) {
            throw new RuntimeException('Database connection failed: ' . $e->getMessage(), 0, $e);
        }

        $this->pdo = $pdo;
        return $this->pdo;
    }

    public function serverPdo(): PDO
    {
        $host = $this->config->get('DB_HOST', '127.0.0.1');
        $port = $this->config->getInt('DB_PORT', 3249);
        $user = $this->config->get('DB_USER', 'root');
        $pass = $this->config->get('DB_PASS', '');
        $dsn = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $host, $port);
        return new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
    }
}
