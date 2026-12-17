<?php
declare(strict_types=1);

namespace TeochewShowcase\Config;

final class AppConfig
{
    /** @var array<string, string> */
    private array $env = [];
    private readonly string $rootDir;

    public function __construct(string $rootDir)
    {
        $this->rootDir = rtrim($rootDir, '/\\');
        $this->loadEnvFile($this->rootDir . DIRECTORY_SEPARATOR . '.env');
    }

    private function loadEnvFile(string $path): void
    {
        if (!is_file($path)) {
            return;
        }
        $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            return;
        }
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                continue;
            }
            $pos = strpos($trimmed, '=');
            if ($pos === false) {
                continue;
            }
            $key = trim(substr($trimmed, 0, $pos));
            $val = trim(substr($trimmed, $pos + 1));
            if (strlen($val) >= 2 && (($val[0] === '"' && $val[-1] === '"') || ($val[0] === "'" && $val[-1] === "'"))) {
                $val = substr($val, 1, -1);
            }
            $this->env[$key] = $val;
        }
    }

    public function get(string $key, string $default = ''): string
    {
        if (array_key_exists($key, $this->env)) {
            return $this->env[$key];
        }
        $sys = getenv($key);
        return $sys !== false ? (string)$sys : $default;
    }

    public function rootDir(): string
    {
        return $this->rootDir;
    }

    public function dbHost(): string
    {
        return $this->get('DB_HOST', '127.0.0.1');
    }

    public function dbPort(): int
    {
        return (int)$this->get('DB_PORT', '3369');
    }

    public function dbName(): string
    {
        return $this->get('DB_NAME', 'teochew_showcase');
    }

    public function dbUser(): string
    {
        return $this->get('DB_USER', 'root');
    }

    public function dbPass(): string
    {
        return $this->get('DB_PASS', '');
    }

    public function maxUploadBytes(): int
    {
        return max(1048576, (int)$this->get('MAX_UPLOAD_BYTES', '10485760'));
    }

    public function uploadsDir(string $sub = 'photos'): string
    {
        return $this->rootDir . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . $sub;
    }
}
