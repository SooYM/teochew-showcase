<?php
declare(strict_types=1);

namespace TeochewShowcase\Repositories;

final class EventRepository extends BaseRepository
{
    /** @return list<array<string, mixed>> */
    public function listDays(): array
    {
        return $this->pdo->query(
            'SELECT id, day_code, event_date, label_zh, label_en, sort_order FROM event_days ORDER BY sort_order ASC, id ASC'
        )->fetchAll();
    }

    /** @return list<array<string, mixed>> */
    public function listVenues(): array
    {
        return $this->pdo->query(
            'SELECT id, venue_code, name_zh, name_en, level_label, address_zh, address_en, sort_order FROM event_venues ORDER BY sort_order ASC, id ASC'
        )->fetchAll();
    }

    /** @return array<string, array{zh:string,en:string}> */
    public function getMeta(): array
    {
        $rows = $this->pdo->query('SELECT meta_key, value_zh, value_en FROM event_info_meta')->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $out[(string)$r['meta_key']] = [
                'zh' => (string)$r['value_zh'],
                'en' => (string)$r['value_en'],
            ];
        }
        return $out;
    }

    /** @return list<array<string, mixed>> */
    public function listEvents(string $dayCode = '', bool $includeInactive = false): array
    {
        $where = [];
        $params = [];
        if (!$includeInactive) {
            $where[] = 'e.is_active = 1';
        }
        if ($dayCode !== '') {
            $where[] = 'd.day_code = ?';
            $params[] = $dayCode;
        }
        $sql = 'SELECT e.*, d.day_code, d.event_date, d.label_zh AS day_label_zh, d.label_en AS day_label_en,
                       v.venue_code, v.name_zh AS venue_name_zh, v.name_en AS venue_name_en, v.level_label, v.address_zh, v.address_en
                FROM events e
                INNER JOIN event_days d ON d.id = e.day_id
                INNER JOIN event_venues v ON v.id = e.venue_id';
        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' ORDER BY d.sort_order ASC, e.sort_order ASC, e.id ASC';

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    /** @param array<string, mixed> $data */
    public function create(array $data): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO events (event_code, day_id, venue_id, title_zh, title_en, summary_zh, summary_en, start_time, end_time, category_tag, is_featured, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
        );
        $stmt->execute([
            $data['event_code'],
            (int)$data['day_id'],
            (int)$data['venue_id'],
            $data['title_zh'],
            $data['title_en'],
            $data['summary_zh'],
            $data['summary_en'],
            $data['start_time'],
            $data['end_time'] ?? '',
            $data['category_tag'] ?? 'plenary',
            !empty($data['is_featured']) ? 1 : 0,
            (int)($data['sort_order'] ?? 99),
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE events
             SET event_code = ?, day_id = ?, venue_id = ?, title_zh = ?, title_en = ?, summary_zh = ?, summary_en = ?,
                 start_time = ?, end_time = ?, category_tag = ?, is_featured = ?, sort_order = ?
             WHERE id = ?'
        );
        $stmt->execute([
            $data['event_code'],
            (int)$data['day_id'],
            (int)$data['venue_id'],
            $data['title_zh'],
            $data['title_en'],
            $data['summary_zh'],
            $data['summary_en'],
            $data['start_time'],
            $data['end_time'] ?? '',
            $data['category_tag'] ?? 'plenary',
            !empty($data['is_featured']) ? 1 : 0,
            (int)($data['sort_order'] ?? 99),
            $id,
        ]);
    }

    public function delete(int $id): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM events WHERE id = ?');
        $stmt->execute([$id]);
    }
}
