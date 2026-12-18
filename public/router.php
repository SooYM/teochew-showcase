<?php
declare(strict_types=1);

// Router for PHP built-in development server (php -S 127.0.0.1:3240 -t public public/router.php)
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$uri = is_string($uri) ? $uri : '/';

if ($uri !== '/' && !str_starts_with($uri, '/api/') && $uri !== '/register.php') {
    $file = __DIR__ . $uri;
    if (is_file($file)) {
        return false;
    }
}

require __DIR__ . '/index.php';
