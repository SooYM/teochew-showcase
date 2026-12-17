<?php
declare(strict_types=1);

namespace TeochewShowcase\Repositories;

final class BoothRepository extends BaseRepository
{
    /** @return list<array<string, mixed>> */
    public function listCategories(): array
    {
        return $this->pdo->query(
            'SELECT id, code, name_zh, name_en, sort_order FROM booth_categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
        )->fetchAll();
    }

    /** @return list<array<string, mixed>> */
    public function listZones(): array
    {
        return $this->pdo->query(
            'SELECT id, code, name_zh, name_en, floor_label, sort_order FROM booth_zones WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
        )->fetchAll();
    }

    /** @return list<array<string, mixed>> */
    public function listBooths(string $categoryCode = '', string $zoneCode = '', string $query = '', bool $includeInactive = false): array
    {
        $where = [];
        $params = [];
        if (!$includeInactive) {
            $where[] = 'b.is_active = 1';
        }
        if ($categoryCode !== '') {
            $where[] = 'c.code = ?';
            $params[] = $categoryCode;
        }
        if ($zoneCode !== '') {
            $where[] = 'z.code = ?';
            $params[] = $zoneCode;
        }
        if ($query !== '') {
            $where[] = '(b.booth_code LIKE ? OR b.name_zh LIKE ? OR b.name_en LIKE ? OR b.description_zh LIKE ? OR b.description_en LIKE ? OR b.exhibitor_org LIKE ?)';
            $like = '%' . $query . '%';
            array_push($params, $like, $like, $like, $like, $like, $like);
        }
        $sql = 'SELECT b.*, c.code AS category_code, c.name_zh AS category_name_zh, c.name_en AS category_name_en,
                       z.code AS zone_code, z.name_zh AS zone_name_zh, z.name_en AS zone_name_en, z.floor_label
                FROM booths b
                INNER JOIN booth_categories c ON c.id = b.category_id
                INNER JOIN booth_zones z ON z.id = b.zone_id';
        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' ORDER BY b.sort_order ASC, b.id ASC';

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT b.*, c.code AS category_code, c.name_zh AS category_name_zh, c.name_en AS category_name_en,
                    z.code AS zone_code, z.name_zh AS zone_name_zh, z.name_en AS zone_name_en, z.floor_label
             FROM booths b
             INNER JOIN booth_categories c ON c.id = b.category_id
             INNER JOIN booth_zones z ON z.id = b.zone_id
             WHERE b.id = ? LIMIT 1'
        );
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @param array<string, mixed> $data */
    public function create(array $data): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO booths (booth_code, category_id, zone_id, name_zh, name_en, description_zh, description_en, highlights_zh, highlights_en, exhibitor_org, contact_info, video_url, is_featured, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
        );
        $stmt->execute([
            $data['booth_code'],
            (int)$data['category_id'],
            (int)$data['zone_id'],
            $data['name_zh'],
            $data['name_en'],
            $data['description_zh'],
            $data['description_en'],
            $data['highlights_zh'] ?? '',
            $data['highlights_en'] ?? '',
            $data['exhibitor_org'] ?? '',
            $data['contact_info'] ?? '',
            $data['video_url'] ?: null,
            !empty($data['is_featured']) ? 1 : 0,
            (int)($data['sort_order'] ?? 99),
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE booths
             SET booth_code = ?, category_id = ?, zone_id = ?, name_zh = ?, name_en = ?, description_zh = ?, description_en = ?,
                 highlights_zh = ?, highlights_en = ?, exhibitor_org = ?, contact_info = ?, video_url = ?, is_featured = ?, sort_order = ?
             WHERE id = ?'
        );
        $stmt->execute([
            $data['booth_code'],
            (int)$data['category_id'],
            (int)$data['zone_id'],
            $data['name_zh'],
            $data['name_en'],
            $data['description_zh'],
            $data['description_en'],
            $data['highlights_zh'] ?? '',
            $data['highlights_en'] ?? '',
            $data['exhibitor_org'] ?? '',
            $data['contact_info'] ?? '',
            $data['video_url'] ?: null,
            !empty($data['is_featured']) ? 1 : 0,
            (int)($data['sort_order'] ?? 99),
            $id,
        ]);
    }

    public function delete(int $id): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM booths WHERE id = ?');
        $stmt->execute([$id]);
    }
}
