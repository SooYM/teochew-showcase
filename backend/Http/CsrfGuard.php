<?php
declare(strict_types=1);

namespace Teochew\Http;

final class CsrfGuard
{
    private const SESSION_KEY = '_teochew_csrf_token';

    public function token(): string
    {
        $this->ensureSession();
        if (empty($_SESSION[self::SESSION_KEY]) || !is_string($_SESSION[self::SESSION_KEY])) {
            $_SESSION[self::SESSION_KEY] = bin2hex(random_bytes(32));
        }
        return $_SESSION[self::SESSION_KEY];
    }

    public function verify(Request $request): bool
    {
        $this->ensureSession();
        $expected = $_SESSION[self::SESSION_KEY] ?? '';
        if (!is_string($expected) || $expected === '') {
            return false;
        }
        $provided = $request->header('x-csrf-token');
        if ($provided === '') {
            $bodyToken = $request->input('csrf_token', '');
            $provided = is_string($bodyToken) ? $bodyToken : '';
        }
        return $provided !== '' && hash_equals($expected, $provided);
    }

    private function ensureSession(): void
    {
        if (session_status() === PHP_SESSION_NONE && !headers_sent()) {
            session_start([
                'cookie_httponly' => true,
                'cookie_samesite' => 'Lax',
                'use_strict_mode' => true,
            ]);
        }
    }
}
