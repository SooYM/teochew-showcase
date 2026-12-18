<?php
declare(strict_types=1);

namespace Teochew\Repositories;

final class SettingsRepository extends BaseRepository
{
    /** @return array<string, string> */
    public function all(): array
    {
        $stmt = $this->pdo->query('SELECT setting_key, setting_value FROM app_settings');
        $map = [];
        foreach ($stmt->fetchAll() as $row) {
            $map[(string)$row['setting_key']] = (string)$row['setting_value'];
        }
        return $map;
    }

    /** @param array<string, string> $pairs */
    public function saveMany(array $pairs, ?int $adminId = null): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO app_settings (setting_key, setting_value, updated_by)
             VALUES (:k, :v, :uid)
             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)'
        );
        foreach ($pairs as $k => $v) {
            if (!preg_match('/^[a-z0-9_]{2,64}$/', $k)) {
                continue;
            }
            $stmt->execute([':k' => $k, ':v' => $v, ':uid' => $adminId]);
        }
    }
}
