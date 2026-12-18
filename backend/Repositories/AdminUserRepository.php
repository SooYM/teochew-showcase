<?php
declare(strict_types=1);

namespace Teochew\Repositories;

final class AdminUserRepository extends BaseRepository
{
    /** @return array<string, mixed>|null */
    public function findByEmail(string $email): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM admin_users WHERE email = :email LIMIT 1');
        $stmt->execute([':email' => strtolower(trim($email))]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM admin_users WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return list<array<string, mixed>> */
    public function listAll(): array
    {
        $stmt = $this->pdo->query(
            'SELECT id, email, display_name, role, is_active, onboarding_completed_at, last_login_at, created_at
             FROM admin_users ORDER BY id ASC'
        );
        return $stmt->fetchAll();
    }

    public function touchLastLogin(int $id): void
    {
        $stmt = $this->pdo->prepare('UPDATE admin_users SET last_login_at = NOW() WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    public function markOnboardingCompleted(int $id): void
    {
        $stmt = $this->pdo->prepare('UPDATE admin_users SET onboarding_completed_at = NOW() WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    public function updatePassword(int $id, string $newPassword): void
    {
        $hash = password_hash($newPassword, PASSWORD_DEFAULT);
        $stmt = $this->pdo->prepare('UPDATE admin_users SET password_hash = :hash WHERE id = :id');
        $stmt->execute([':hash' => $hash, ':id' => $id]);
    }

    public function create(string $email, string $displayName, string $password, string $role): int
    {
        $allowed = ['superadmin', 'admin', 'attendance_officer', 'viewer'];
        $stmt = $this->pdo->prepare(
            'INSERT INTO admin_users (email, display_name, password_hash, role, is_active)
             VALUES (:email, :name, :hash, :role, 1)'
        );
        $stmt->execute([
            ':email' => strtolower(trim($email)),
            ':name' => trim($displayName),
            ':hash' => password_hash($password, PASSWORD_DEFAULT),
            ':role' => in_array($role, $allowed, true) ? $role : 'admin',
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): void
    {
        $allowed = ['superadmin', 'admin', 'attendance_officer', 'viewer'];
        $role = in_array((string)($data['role'] ?? ''), $allowed, true) ? (string)$data['role'] : 'admin';
        $sql = 'UPDATE admin_users SET display_name = :name, email = :email, role = :role, is_active = :active';
        $params = [
            ':id' => $id,
            ':name' => trim((string)($data['display_name'] ?? '')),
            ':email' => strtolower(trim((string)($data['email'] ?? ''))),
            ':role' => $role,
            ':active' => isset($data['is_active']) ? (int)(bool)$data['is_active'] : 1,
        ];
        if (!empty($data['password']) && is_string($data['password']) && strlen($data['password']) >= 8) {
            $sql .= ', password_hash = :hash';
            $params[':hash'] = password_hash($data['password'], PASSWORD_DEFAULT);
        }
        $sql .= ' WHERE id = :id';
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
    }

    public function delete(int $id): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM admin_users WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }
}
