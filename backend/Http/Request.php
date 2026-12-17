<?php
declare(strict_types=1);

namespace TeochewShowcase\Http;

final class Request
{
    public readonly string $method;
    public readonly string $path;
    /** @var array<string, mixed> */
    public readonly array $query;
    /** @var array<string, mixed> */
    private ?array $jsonBody = null;

    public function __construct()
    {
        $this->method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $uri = (string)($_SERVER['REQUEST_URI'] ?? '/');
        $parsed = parse_url($uri, PHP_URL_PATH);
        $this->path = is_string($parsed) ? rtrim($parsed, '/') ?: '/' : '/';
        $this->query = $_GET;
    }

    /** @return array<string, mixed> */
    public function json(): array
    {
        if ($this->jsonBody !== null) {
            return $this->jsonBody;
        }
        $raw = file_get_contents('php://input');
        if (!is_string($raw) || trim($raw) === '') {
            $this->jsonBody = [];
            return $this->jsonBody;
        }
        $decoded = json_decode($raw, true);
        $this->jsonBody = is_array($decoded) ? $decoded : [];
        return $this->jsonBody;
    }

    public function header(string $name): string
    {
        $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        return (string)($_SERVER[$key] ?? '');
    }

    public function queryString(string $key, string $default = ''): string
    {
        return isset($this->query[$key]) ? trim((string)$this->query[$key]) : $default;
    }

    public function queryInt(string $key, int $default = 0): int
    {
        return isset($this->query[$key]) && is_numeric($this->query[$key]) ? (int)$this->query[$key] : $default;
    }
}
