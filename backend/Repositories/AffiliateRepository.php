<?php
declare(strict_types=1);

namespace Teochew\Repositories;

final class AffiliateRepository extends BaseRepository
{
    /** @return list<array<string, mixed>> */
    public function listActive(): array
    {
        $stmt = $this->pdo->query(
            'SELECT id, code, name_zh, name_en, region, default_email, invite_token, sort_order
             FROM affiliates WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
        );
        return $stmt->fetchAll();
    }

    /** @return list<array<string, mixed>> */
    public function listAll(): array
    {
        $stmt = $this->pdo->query(
            'SELECT id, code, name_zh, name_en, region, default_email, invite_token, is_active, sort_order
             FROM affiliates ORDER BY sort_order ASC, id ASC'
        );
        return $stmt->fetchAll();
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM affiliates WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed>|null */
    public function findByInviteToken(string $token): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM affiliates WHERE invite_token = :token AND is_active = 1 LIMIT 1');
        $stmt->execute([':token' => trim($token)]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @param array<string, mixed> $data */
    public function create(array $data): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO affiliates (code, name_zh, name_en, region, default_email, invite_token, is_active, sort_order)
             VALUES (:code, :name_zh, :name_en, :region, :email, :token, :active, :sort)'
        );
        $stmt->execute([
            ':code' => strtoupper(trim((string)($data['code'] ?? ('AFF-' . strtoupper(bin2hex(random_bytes(3))))))),
            ':name_zh' => trim((string)($data['name_zh'] ?? '')),
            ':name_en' => trim((string)($data['name_en'] ?? '')),
            ':region' => trim((string)($data['region'] ?? '')),
            ':email' => trim((string)($data['default_email'] ?? '')) ?: null,
            ':token' => bin2hex(random_bytes(16)),
            ':active' => isset($data['is_active']) ? (int)(bool)$data['is_active'] : 1,
            ':sort' => (int)($data['sort_order'] ?? 100),
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE affiliates
             SET name_zh = :name_zh, name_en = :name_en, region = :region, default_email = :email, is_active = :active
             WHERE id = :id'
        );
        $stmt->execute([
            ':id' => $id,
            ':name_zh' => trim((string)($data['name_zh'] ?? '')),
            ':name_en' => trim((string)($data['name_en'] ?? '')),
            ':region' => trim((string)($data['region'] ?? '')),
            ':email' => trim((string)($data['default_email'] ?? '')) ?: null,
            ':active' => isset($data['is_active']) ? (int)(bool)$data['is_active'] : 1,
        ]);
    }
}
