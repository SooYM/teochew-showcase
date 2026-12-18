<?php
declare(strict_types=1);

namespace Teochew\Repositories;

final class EventRsvpRepository extends BaseRepository
{
    /** @param array<string, mixed> $validated
     *  @return array<string, mixed> */
    public function create(array $validated): array
    {
        $prefixMap = [
            'banquet_a' => 'BQA',
            'banquet_b' => 'BQB',
            'forum_ai' => 'FOR',
        ];
        $prefix = $prefixMap[$validated['event_code']] ?? 'EVT';
        $tempRef = $prefix . '-' . strtoupper(bin2hex(random_bytes(4)));

        $stmt = $this->pdo->prepare(
            'INSERT INTO event_rsvps (
                reference_no, event_code, name_zh, name_en, organization, title, phone, attending, attendee_count, status
             ) VALUES (
                :ref, :code, :name_zh, :name_en, :org, :title, :phone, :attending, :cnt, :status
             )'
        );
        $stmt->execute([
            ':ref' => $tempRef,
            ':code' => $validated['event_code'],
            ':name_zh' => $validated['name_zh'],
            ':name_en' => $validated['name_en'],
            ':org' => $validated['organization'],
            ':title' => $validated['title'],
            ':phone' => $validated['phone'],
            ':attending' => $validated['attending'],
            ':cnt' => $validated['attendee_count'],
            ':status' => 'confirmed',
        ]);

        $id = (int)$this->pdo->lastInsertId();
        $finalRef = sprintf('%s2027-%04d', $prefix, $id);
        $upd = $this->pdo->prepare('UPDATE event_rsvps SET reference_no = :ref WHERE id = :id');
        $upd->execute([':ref' => $finalRef, ':id' => $id]);

        $rowStmt = $this->pdo->prepare('SELECT * FROM event_rsvps WHERE id = :id LIMIT 1');
        $rowStmt->execute([':id' => $id]);
        return $rowStmt->fetch() ?: [];
    }

    /**
     * @param list<array<string, mixed>> $validatedList
     * @return list<array<string, mixed>>
     */
    public function createBatchTransactional(array $validatedList): array
    {
        $this->pdo->beginTransaction();
        try {
            $saved = [];
            foreach ($validatedList as $item) {
                $saved[] = $this->create($item);
            }
            $this->pdo->commit();
            return $saved;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /** @return list<array<string, mixed>> */
    public function listAll(?string $eventCode = null): array
    {
        $sql = 'SELECT * FROM event_rsvps WHERE 1=1';
        $params = [];
        if ($eventCode !== null && $eventCode !== '' && $eventCode !== 'all') {
            $sql .= ' AND event_code = :code';
            $params[':code'] = $eventCode;
        }
        $sql .= ' ORDER BY created_at DESC, id DESC';
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    /** @return array<string, array{responses: int, attending_responses: int, headcount: int}> */
    public function statsByEvent(): array
    {
        $stmt = $this->pdo->query(
            "SELECT
                event_code,
                COUNT(*) AS responses,
                COALESCE(SUM(CASE WHEN attending = 1 AND status = 'confirmed' THEN 1 ELSE 0 END), 0) AS attending_responses,
                COALESCE(SUM(CASE WHEN attending = 1 AND status = 'confirmed' THEN attendee_count ELSE 0 END), 0) AS headcount
             FROM event_rsvps
             GROUP BY event_code"
        );
        $out = [
            'banquet_a' => ['responses' => 0, 'attending_responses' => 0, 'headcount' => 0],
            'banquet_b' => ['responses' => 0, 'attending_responses' => 0, 'headcount' => 0],
            'forum_ai' => ['responses' => 0, 'attending_responses' => 0, 'headcount' => 0],
        ];
        foreach ($stmt->fetchAll() as $row) {
            $code = (string)$row['event_code'];
            if (isset($out[$code])) {
                $out[$code] = [
                    'responses' => (int)$row['responses'],
                    'attending_responses' => (int)$row['attending_responses'],
                    'headcount' => (int)$row['headcount'],
                ];
            }
        }
        return $out;
    }
}
