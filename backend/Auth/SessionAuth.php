<?php
declare(strict_types=1);

namespace Teochew\Auth;

use Teochew\Repositories\AdminUserRepository;

final class SessionAuth
{
    private const SESSION_USER_ID = '_teochew_admin_id';

    public function __construct(private readonly AdminUserRepository $adminRepo)
    {
    }

    public function startSession(): void
    {
        if (session_status() === PHP_SESSION_NONE && !headers_sent()) {
            session_start([
                'cookie_httponly' => true,
                'cookie_samesite' => 'Lax',
                'use_strict_mode' => true,
            ]);
        }
    }

    /** @return array<string, mixed>|null */
    public function attemptLogin(string $email, string $password): ?array
    {
        $this->startSession();
        $user = $this->adminRepo->findByEmail(strtolower(trim($email)));
        if ($user === null || (int)$user['is_active'] !== 1) {
            return null;
        }
        if (!password_verify($password, (string)$user['password_hash'])) {
            return null;
        }
        session_regenerate_id(true);
        $_SESSION[self::SESSION_USER_ID] = (int)$user['id'];
        $this->adminRepo->touchLastLogin((int)$user['id']);
        return $this->sanitizeUser($user);
    }

    /** @return array<string, mixed>|null */
    public function loginById(int $adminId): ?array
    {
        $this->startSession();
        $user = $this->adminRepo->findById($adminId);
        if ($user === null || (int)$user['is_active'] !== 1) {
            return null;
        }
        session_regenerate_id(true);
        $_SESSION[self::SESSION_USER_ID] = (int)$user['id'];
        $this->adminRepo->touchLastLogin((int)$user['id']);
        return $this->sanitizeUser($user);
    }

    /** @return array<string, mixed>|null */
    public function currentUser(): ?array
    {
        $this->startSession();
        $id = $_SESSION[self::SESSION_USER_ID] ?? null;
        if (!is_int($id) && !is_numeric($id)) {
            return null;
        }
        $user = $this->adminRepo->findById((int)$id);
        if ($user === null || (int)$user['is_active'] !== 1) {
            return null;
        }
        return $this->sanitizeUser($user);
    }

    public function logout(): void
    {
        $this->startSession();
        unset($_SESSION[self::SESSION_USER_ID]);
        session_regenerate_id(true);
    }

    /** @param array<string, mixed> $user
     *  @return array<string, mixed> */
    private function sanitizeUser(array $user): array
    {
        return [
            'id' => (int)$user['id'],
            'email' => (string)$user['email'],
            'display_name' => (string)$user['display_name'],
            'role' => (string)$user['role'],
            'onboarding_completed' => $user['onboarding_completed_at'] !== null,
            'last_login_at' => $user['last_login_at'],
        ];
    }
}
