<?php
declare(strict_types=1);

namespace Teochew\Repositories;

final class CatalogRepository extends BaseRepository
{
    /** @return list<array<string, mixed>> */
    public function listHotelPackages(bool $activeOnly = true): array
    {
        $sql = 'SELECT id, code, hotel_name, room_type, rate_rm, is_active, sort_order, updated_at
                FROM hotel_packages'
            . ($activeOnly ? ' WHERE is_active = 1' : '')
            . ' ORDER BY sort_order ASC, id ASC';
        $rows = $this->pdo->query($sql)->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['rate_rm'] = (float)$r['rate_rm'];
            $r['is_active'] = (int)$r['is_active'];
            $r['sort_order'] = (int)$r['sort_order'];
            $rateLabel = fmod($r['rate_rm'], 1.0) === 0.0
                ? (string)(int)$r['rate_rm']
                : number_format($r['rate_rm'], 2, '.', '');
            $r['label'] = sprintf('%s-%s: %s (RM%s)', $r['code'], $r['hotel_name'], $r['room_type'], $rateLabel);
        }
        return $rows;
    }

    /** @return list<array<string, mixed>> */
    public function listPositions(bool $activeOnly = true): array
    {
        $sql = 'SELECT id, code, name_zh, name_en, fee_rm, is_observer, is_active, sort_order
                FROM convention_positions'
            . ($activeOnly ? ' WHERE is_active = 1' : '')
            . ' ORDER BY sort_order ASC, id ASC';
        $rows = $this->pdo->query($sql)->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['fee_rm'] = (float)$r['fee_rm'];
            $r['is_observer'] = (int)$r['is_observer'];
            $r['is_active'] = (int)$r['is_active'];
            $r['sort_order'] = (int)$r['sort_order'];
        }
        return $rows;
    }

    /** @return list<array<string, mixed>> */
    public function listAccommodationTypes(bool $activeOnly = true): array
    {
        $sql = 'SELECT id, code, name_zh, name_en, requires_hotel, bills_hotel, is_active, sort_order
                FROM accommodation_types'
            . ($activeOnly ? ' WHERE is_active = 1' : '')
            . ' ORDER BY sort_order ASC, id ASC';
        $rows = $this->pdo->query($sql)->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['requires_hotel'] = (int)$r['requires_hotel'];
            $r['bills_hotel'] = (int)$r['bills_hotel'];
            $r['is_active'] = (int)$r['is_active'];
        }
        return $rows;
    }

    /** @return list<array<string, mixed>> */
    public function listActivities(bool $activeOnly = true): array
    {
        $sql = 'SELECT id, code, seq, label_zh, label_en, exclusive_group, image_stored_name, is_featured, is_active
                FROM convention_activities'
            . ($activeOnly ? ' WHERE is_active = 1' : '')
            . ' ORDER BY seq ASC, id ASC';
        $rows = $this->pdo->query($sql)->fetchAll();
        foreach ($rows as &$r) {
            $r['db_id'] = (int)$r['id'];
            $r['id'] = (string)$r['code'];
            $r['seq'] = (int)$r['seq'];
            $r['label'] = (string)$r['label_zh'];
            $r['is_featured'] = (int)$r['is_featured'];
            $r['is_active'] = (int)$r['is_active'];
            $r['image_url'] = !empty($r['image_stored_name'])
                ? '/api/media/activities/' . rawurlencode((string)$r['code']) . '?v=' . rawurlencode((string)$r['image_stored_name'])
                : null;
        }
        return $rows;
    }

    public function setActivityImage(string $code, ?string $storedName): void
    {
        $stmt = $this->pdo->prepare('UPDATE convention_activities SET image_stored_name = :img WHERE code = :code');
        $stmt->execute([':img' => $storedName, ':code' => trim($code)]);
    }

    public function findActivityImage(string $code): ?string
    {
        $stmt = $this->pdo->prepare('SELECT image_stored_name FROM convention_activities WHERE code = :code LIMIT 1');
        $stmt->execute([':code' => trim($code)]);
        $val = $stmt->fetchColumn();
        return is_string($val) && $val !== '' ? $val : null;
    }

    /** @param array<string, mixed> $data */
    public function createActivity(array $data): string
    {
        $labelZh = trim((string)($data['label_zh'] ?? ''));
        if ($labelZh === '') {
            throw new \InvalidArgumentException('活动日程名称不能为空');
        }
        $labelEn = trim((string)($data['label_en'] ?? ''));
        $maxSeq = (int)$this->pdo->query('SELECT COALESCE(MAX(seq), 0) FROM convention_activities')->fetchColumn();
        $seq = isset($data['seq']) && (int)$data['seq'] > 0 ? (int)$data['seq'] : ($maxSeq + 1);
        $rawCode = preg_replace('/[^a-zA-Z0-9_]/', '', trim((string)($data['code'] ?? ''))) ?? '';
        $code = $rawCode !== '' ? strtolower($rawCode) : sprintf('act_%02d_%s', $seq, substr(bin2hex(random_bytes(2)), 0, 4));
        $exclusive = trim((string)($data['exclusive_group'] ?? ''));
        $isFeatured = !empty($data['is_featured']) ? 1 : 0;

        $stmt = $this->pdo->prepare(
            'INSERT INTO convention_activities (code, seq, label_zh, label_en, exclusive_group, is_featured, is_active)
             VALUES (:code, :seq, :zh, :en, :excl, :feat, 1)'
        );
        $stmt->execute([
            ':code' => $code,
            ':seq' => $seq,
            ':zh' => $labelZh,
            ':en' => $labelEn,
            ':excl' => $exclusive !== '' ? $exclusive : null,
            ':feat' => $isFeatured,
        ]);
        return $code;
    }

    /** @param array<string, mixed> $data */
    public function updateActivity(string $code, array $data): void
    {
        $cleanCode = trim($code);
        $labelZh = trim((string)($data['label_zh'] ?? ''));
        if ($labelZh === '') {
            throw new \InvalidArgumentException('活动日程名称不能为空');
        }
        $labelEn = trim((string)($data['label_en'] ?? ''));
        $seq = max(1, (int)($data['seq'] ?? 1));
        $exclusive = trim((string)($data['exclusive_group'] ?? ''));
        $isFeatured = !empty($data['is_featured']) ? 1 : 0;
        $isActive = isset($data['is_active']) ? ((int)$data['is_active'] ? 1 : 0) : 1;

        $stmt = $this->pdo->prepare(
            'UPDATE convention_activities
             SET seq = :seq, label_zh = :zh, label_en = :en, exclusive_group = :excl, is_featured = :feat, is_active = :active
             WHERE code = :code'
        );
        $stmt->execute([
            ':seq' => $seq,
            ':zh' => $labelZh,
            ':en' => $labelEn,
            ':excl' => $exclusive !== '' ? $exclusive : null,
            ':feat' => $isFeatured,
            ':active' => $isActive,
            ':code' => $cleanCode,
        ]);
    }

    public function deleteActivity(string $code): void
    {
        $stmt = $this->pdo->prepare('UPDATE convention_activities SET is_active = 0 WHERE code = :code');
        $stmt->execute([':code' => trim($code)]);
    }

    /**
     * Derives the overall convention date range (min..max) from all active convention_activities.
     *
     * @return array{zh: string, en: string}|null
     */
    public function computeConventionDateRange(int $defaultYear = 2027): ?array
    {
        $rows = $this->listActivities(true);
        $dates = [];
        foreach ($rows as $row) {
            $label = (string)($row['label_zh'] ?? '');
            if (preg_match('/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/u', $label, $m)) {
                $y = !empty($m[1]) ? (int)$m[1] : $defaultYear;
                $mo = (int)$m[2];
                $d = (int)$m[3];
                if ($mo >= 1 && $mo <= 12 && $d >= 1 && $d <= 31) {
                    $key = sprintf('%04d-%02d-%02d', $y, $mo, $d);
                    $dates[$key] = ['y' => $y, 'm' => $mo, 'd' => $d];
                }
            }
        }
        if ($dates === []) {
            return null;
        }
        ksort($dates);
        $first = reset($dates);
        $last = end($dates);
        $monthsEn = [1 => 'JAN', 2 => 'FEB', 3 => 'MAR', 4 => 'APR', 5 => 'MAY', 6 => 'JUN', 7 => 'JUL', 8 => 'AUG', 9 => 'SEP', 10 => 'OCT', 11 => 'NOV', 12 => 'DEC'];

        if ($first === $last) {
            $zh = sprintf('%d年%d月%d日', $first['y'], $first['m'], $first['d']);
            $en = sprintf('%d %s %d', $first['d'], $monthsEn[$first['m']], $first['y']);
        } elseif ($first['y'] === $last['y'] && $first['m'] === $last['m']) {
            $zh = sprintf('%d年%d月%d日至%d月%d日', $first['y'], $first['m'], $first['d'], $last['m'], $last['d']);
            $en = sprintf('%d–%d %s %d', $first['d'], $last['d'], $monthsEn[$first['m']], $first['y']);
        } elseif ($first['y'] === $last['y']) {
            $zh = sprintf('%d年%d月%d日至%d月%d日', $first['y'], $first['m'], $first['d'], $last['m'], $last['d']);
            $en = sprintf('%d %s – %d %s %d', $first['d'], $monthsEn[$first['m']], $last['d'], $monthsEn[$last['m']], $first['y']);
        } else {
            $zh = sprintf('%d年%d月%d日至%d年%d月%d日', $first['y'], $first['m'], $first['d'], $last['y'], $last['m'], $last['d']);
            $en = sprintf('%d %s %d – %d %s %d', $first['d'], $monthsEn[$first['m']], $first['y'], $last['d'], $monthsEn[$last['m']], $last['y']);
        }

        return ['zh' => $zh, 'en' => $en];
    }

    /** @return list<array<string, mixed>> */
    public function listMealCategories(bool $activeOnly = true): array
    {
        $sql = 'SELECT id, code, label_zh, label_en, options_json, sort_order, is_active
                FROM meal_categories'
            . ($activeOnly ? ' WHERE is_active = 1' : '')
            . ' ORDER BY sort_order ASC, id ASC';
        $rows = $this->pdo->query($sql)->fetchAll();
        foreach ($rows as &$r) {
            $r['db_id'] = (int)$r['id'];
            $r['id'] = (string)$r['code'];
            $r['label'] = (string)$r['label_zh'];
            $r['options'] = json_decode((string)$r['options_json'], true) ?: [];
            unset($r['options_json']);
        }
        return $rows;
    }

    /** @param array<string, mixed> $data */
    public function updateHotelPackage(int $id, array $data): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE hotel_packages
             SET hotel_name = :hotel, room_type = :room, rate_rm = :rate, is_active = :active
             WHERE id = :id'
        );
        $stmt->execute([
            ':hotel' => trim((string)($data['hotel_name'] ?? '')),
            ':room' => trim((string)($data['room_type'] ?? '')),
            ':rate' => max(0.0, round((float)($data['rate_rm'] ?? 0), 2)),
            ':active' => isset($data['is_active']) ? ((int)$data['is_active'] ? 1 : 0) : 1,
            ':id' => $id,
        ]);
    }

    /** @param array<string, mixed> $data */
    public function createHotelPackage(array $data): int
    {
        $code = strtoupper(preg_replace('/[^A-Z0-9_]/i', '', trim((string)($data['code'] ?? ''))) ?? '');
        $stmt = $this->pdo->prepare(
            'INSERT INTO hotel_packages (code, hotel_name, room_type, rate_rm, is_active, sort_order)
             VALUES (:code, :hotel, :room, :rate, 1, :sort)'
        );
        $maxSort = (int)$this->pdo->query('SELECT COALESCE(MAX(sort_order), 0) FROM hotel_packages')->fetchColumn();
        $stmt->execute([
            ':code' => $code,
            ':hotel' => trim((string)($data['hotel_name'] ?? '')),
            ':room' => trim((string)($data['room_type'] ?? '')),
            ':rate' => max(0.0, round((float)($data['rate_rm'] ?? 0), 2)),
            ':sort' => $maxSort + 1,
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public function updatePosition(int $id, array $data): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE convention_positions
             SET name_zh = :zh, name_en = :en, fee_rm = :fee, is_active = :active
             WHERE id = :id'
        );
        $stmt->execute([
            ':zh' => trim((string)($data['name_zh'] ?? '')),
            ':en' => trim((string)($data['name_en'] ?? '')),
            ':fee' => max(0.0, round((float)($data['fee_rm'] ?? 0), 2)),
            ':active' => isset($data['is_active']) ? ((int)$data['is_active'] ? 1 : 0) : 1,
            ':id' => $id,
        ]);
    }

    /** @return array<string, mixed> Full bundle for RegistrationCatalog hydration */
    public function loadHydrationBundle(): array
    {
        return [
            'hotel_packages' => $this->listHotelPackages(true),
            'positions' => $this->listPositions(true),
            'accommodation_types' => $this->listAccommodationTypes(true),
            'activities' => $this->listActivities(true),
            'meals' => $this->listMealCategories(true),
        ];
    }
}
