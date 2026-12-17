<?php
declare(strict_types=1);

namespace TeochewShowcase\Http;

final class CsrfGuard
{
    private const SESSION_KEY = 'teochew_showcase_csrf';

    public static function token(): string
    {
        if (session_status() !== PHP_SESSION_ACTIVE) {
            session_start();
        }
        if (empty($_SESSION[self::SESSION_KEY]) || !is_string($_SESSION[self::SESSION_KEY])) {
            $_SESSION[self::SESSION_KEY] = bin2hex(random_bytes(32));
        }
        return $_SESSION[self::SESSION_KEY];
    }

    public static function verify(Request $request): bool
    {
        $expected = self::token();
        $provided = $request->header('X-CSRF-Token');
        if ($provided === '' && isset($_POST['_csrf'])) {
            $provided = (string)$_POST['_csrf'];
        }
        return $provided !== '' && hash_equals($expected, $provided);
    }
}
