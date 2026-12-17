<?php
declare(strict_types=1);

namespace TeochewShowcase\Repositories;

final class AdminUserRepository extends BaseRepository
{
    /** @return array<string, mixed>|null */
    public function findActiveByEmail(string $email): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, email, display_name, password_hash, role, is_active FROM admin_users WHERE email = ? AND is_active = 1 LIMIT 1'
        );
        $stmt->execute([strtolower(trim($email))]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    public function touchLastLogin(int $id): void
    {
        $stmt = $this->pdo->prepare('UPDATE admin_users SET last_login_at = NOW() WHERE id = ?');
        $stmt->execute([$id]);
    }
}
