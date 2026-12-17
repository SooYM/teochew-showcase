<?php
declare(strict_types=1);

namespace TeochewShowcase\Auth;

final class SessionAuth
{
    private const SESSION_KEY = 'teochew_showcase_admin';

    public function __construct()
    {
        if (session_status() !== PHP_SESSION_ACTIVE) {
            session_set_cookie_params([
                'lifetime' => 0,
                'path' => '/',
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
            session_start();
        }
    }

    /** @param array{id:int,email:string,display_name:string,role:string} $admin */
    public function login(array $admin): void
    {
        session_regenerate_id(true);
        $_SESSION[self::SESSION_KEY] = [
            'id' => (int)$admin['id'],
            'email' => (string)$admin['email'],
            'display_name' => (string)$admin['display_name'],
            'role' => (string)$admin['role'],
        ];
    }

    public function logout(): void
    {
        unset($_SESSION[self::SESSION_KEY]);
        session_regenerate_id(true);
    }

    /** @return array{id:int,email:string,display_name:string,role:string}|null */
    public function user(): ?array
    {
        $u = $_SESSION[self::SESSION_KEY] ?? null;
        return is_array($u) && isset($u['id']) ? $u : null;
    }

    public function isAdmin(): bool
    {
        $u = $this->user();
        return $u !== null && in_array($u['role'], ['admin', 'superadmin'], true);
    }
}
