<?php
declare(strict_types=1);

namespace Teochew\Config;

final class AppConfig
{
    /** @var array<string, string> */
    private array $values;
    private string $rootDir;

    public function __construct(string $rootDir, ?string $envFile = null)
    {
        $this->rootDir = rtrim($rootDir, "\\/");
        $this->values = [];
        $file = $envFile ?? ($this->rootDir . DIRECTORY_SEPARATOR . '.env');
        if (is_file($file)) {
            $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if ($lines !== false) {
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
                    if (
                        (str_starts_with($val, '"') && str_ends_with($val, '"')) ||
                        (str_starts_with($val, "'") && str_ends_with($val, "'"))
                    ) {
                        $val = substr($val, 1, -1);
                    }
                    $this->values[$key] = $val;
                }
            }
        }
        $tz = $this->get('APP_TIMEZONE', 'Asia/Kuala_Lumpur');
        date_default_timezone_set($tz);
    }

    public function get(string $key, string $default = ''): string
    {
        $envVal = getenv($key);
        if ($envVal !== false && $envVal !== '') {
            return (string)$envVal;
        }
        if (isset($this->values[$key]) && $this->values[$key] !== '') {
            return $this->values[$key];
        }
        if ($key === 'APP_URL') {
            $renderUrl = getenv('RENDER_EXTERNAL_URL');
            if ($renderUrl !== false && $renderUrl !== '') {
                return (string)$renderUrl;
            }
        }
        return $default;
    }

    public function getInt(string $key, int $default = 0): int
    {
        return (int)$this->get($key, (string)$default);
    }

    public function rootDir(): string
    {
        return $this->rootDir;
    }

    public function uploadDir(): string
    {
        return $this->rootDir . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'uploads';
    }

    public function isProduction(): bool
    {
        return strtolower($this->get('APP_ENV', 'local')) === 'production';
    }
}
