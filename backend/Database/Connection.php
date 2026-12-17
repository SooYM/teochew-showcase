<?php
declare(strict_types=1);

namespace TeochewShowcase\Database;

use PDO;
use TeochewShowcase\Config\AppConfig;

final class Connection
{
    private ?PDO $pdo = null;

    public function __construct(private readonly AppConfig $config)
    {
    }

    public function pdo(): PDO
    {
        if ($this->pdo instanceof PDO) {
            return $this->pdo;
        }
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            $this->config->dbHost(),
            $this->config->dbPort(),
            $this->config->dbName()
        );
        $this->pdo = new PDO($dsn, $this->config->dbUser(), $this->config->dbPass(), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $this->pdo->exec("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
        return $this->pdo;
    }

    public function serverPdo(): PDO
    {
        $dsn = sprintf(
            'mysql:host=%s;port=%d;charset=utf8mb4',
            $this->config->dbHost(),
            $this->config->dbPort()
        );
        return new PDO($dsn, $this->config->dbUser(), $this->config->dbPass(), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
    }
}
