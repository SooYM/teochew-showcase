<?php
declare(strict_types=1);

namespace Teochew\Repositories;

final class PortalRepository extends BaseRepository
{
    /** @return array<string, mixed>|null */
    public function findMemberByEmail(string $email): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM member_users WHERE email = :email LIMIT 1');
        $stmt->execute([':email' => strtolower(trim($email))]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed>|null */
    public function findMemberById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM member_users WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed>|null */
    public function findMemberByQrToken(string $token): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM member_users WHERE qr_token = :t AND is_active = 1 LIMIT 1');
        $stmt->execute([':t' => trim($token)]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @param array<string, string> $data */
    public function createMember(array $data): int
    {
        $tempCode = 'TC27-M' . strtoupper(bin2hex(random_bytes(3)));
        $stmt = $this->pdo->prepare(
            'INSERT INTO member_users (member_code, email, display_name, name_en, phone, affiliate_name, password_hash, qr_token, is_active)
             VALUES (:code, :email, :name, :name_en, :phone, :aff, :hash, :token, 1)'
        );
        $stmt->execute([
            ':code' => $tempCode,
            ':email' => strtolower(trim($data['email'])),
            ':name' => trim($data['display_name']),
            ':name_en' => trim($data['name_en'] ?? ''),
            ':phone' => trim($data['phone'] ?? ''),
            ':aff' => trim($data['affiliate_name'] ?? ''),
            ':hash' => password_hash($data['password'], PASSWORD_DEFAULT),
            ':token' => bin2hex(random_bytes(16)),
        ]);
        $id = (int)$this->pdo->lastInsertId();
        $finalCode = sprintf('TC27-M%04d', $id);
        $upd = $this->pdo->prepare('UPDATE member_users SET member_code = :c WHERE id = :id');
        $upd->execute([':c' => $finalCode, ':id' => $id]);
        return $id;
    }

    public function findOrCreateOAuthMember(string $provider, string $providerId, string $email, string $name): int
    {
        $stmt = $this->pdo->prepare(
            'SELECT id FROM member_users WHERE oauth_provider = :p AND oauth_provider_id = :pid LIMIT 1'
        );
        $stmt->execute([':p' => $provider, ':pid' => $providerId]);
        $row = $stmt->fetch();
        if (is_array($row)) {
            return (int)$row['id'];
        }

        $byEmail = $this->findMemberByEmail($email);
        if ($byEmail !== null) {
            $upd = $this->pdo->prepare(
                'UPDATE member_users SET oauth_provider = :p, oauth_provider_id = :pid WHERE id = :id'
            );
            $upd->execute([':p' => $provider, ':pid' => $providerId, ':id' => (int)$byEmail['id']]);
            return (int)$byEmail['id'];
        }

        $id = $this->createMember([
            'email' => $email,
            'display_name' => $name,
            'name_en' => $name,
            'phone' => '',
            'affiliate_name' => '',
            'password' => bin2hex(random_bytes(16)),
        ]);
        $upd = $this->pdo->prepare(
            'UPDATE member_users SET oauth_provider = :p, oauth_provider_id = :pid WHERE id = :id'
        );
        $upd->execute([':p' => $provider, ':pid' => $providerId, ':id' => $id]);
        return $id;
    }

    public function touchMemberLogin(int $id): void
    {
        $stmt = $this->pdo->prepare('UPDATE member_users SET last_login_at = NOW() WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    /** @return list<array<string, mixed>> */
    public function listAllMembers(): array
    {
        return $this->pdo->query(
            "SELECT m.id, m.member_code, m.email, m.display_name, m.name_en, m.phone, m.affiliate_name,
                    m.rep_status, m.rep_affiliate_name, m.rep_notes, m.rep_requested_at, m.rep_reviewed_at,
                    m.qr_token, m.oauth_provider, m.is_active, m.last_login_at, m.created_at,
                    CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS face_enrolled
             FROM member_users m
             LEFT JOIN face_enrollments f ON f.member_id = m.id
             ORDER BY CASE WHEN m.rep_status = 'pending' THEN 0 ELSE 1 END, m.id DESC"
        )->fetchAll();
    }

    public function submitRepresentativeRequest(int $memberId, string $affiliateName, string $notes): void
    {
        $stmt = $this->pdo->prepare(
            "UPDATE member_users
             SET rep_status = 'pending',
                 rep_affiliate_name = :aff,
                 rep_notes = :notes,
                 rep_requested_at = NOW(),
                 rep_reviewed_at = NULL
             WHERE id = :id"
        );
        $stmt->execute([
            ':aff' => trim($affiliateName),
            ':notes' => trim($notes) !== '' ? trim($notes) : null,
            ':id' => $memberId,
        ]);
    }

    public function reviewRepresentativeRequest(int $memberId, string $status): void
    {
        if (!in_array($status, ['none', 'pending', 'approved', 'rejected'], true)) {
            throw new \InvalidArgumentException('无效的审核状态');
        }
        if ($status === 'approved') {
            $stmt = $this->pdo->prepare(
                "UPDATE member_users
                 SET rep_status = 'approved',
                     affiliate_name = CASE WHEN rep_affiliate_name IS NOT NULL AND TRIM(rep_affiliate_name) != '' THEN rep_affiliate_name ELSE affiliate_name END,
                     rep_reviewed_at = NOW()
                 WHERE id = :id"
            );
            $stmt->execute([':id' => $memberId]);
            return;
        }
        $stmt = $this->pdo->prepare(
            'UPDATE member_users SET rep_status = :st, rep_reviewed_at = NOW() WHERE id = :id'
        );
        $stmt->execute([':st' => $status, ':id' => $memberId]);
    }

    /** @param array<string, mixed> $data */
    public function updateMember(int $id, array $data): void
    {
        $sql = 'UPDATE member_users
                SET email = :email, display_name = :name, name_en = :name_en,
                    phone = :phone, affiliate_name = :aff, is_active = :active';
        $params = [
            ':id' => $id,
            ':email' => strtolower(trim((string)($data['email'] ?? ''))),
            ':name' => trim((string)($data['display_name'] ?? '')),
            ':name_en' => trim((string)($data['name_en'] ?? '')),
            ':phone' => trim((string)($data['phone'] ?? '')),
            ':aff' => trim((string)($data['affiliate_name'] ?? '')),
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

    public function deleteMember(int $id): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM member_users WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    /** @param list<array<string, mixed>> $rows @return list<array<string, mixed>> */
    private function attachBoothImageUrls(array $rows): array
    {
        $publicBoothDir = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'images' . DIRECTORY_SEPARATOR . 'booths';
        foreach ($rows as &$r) {
            if (!empty($r['image_stored_name'])) {
                $r['image_url'] = '/api/media/booths/' . (int)$r['id'] . '?v=' . rawurlencode((string)$r['image_stored_name']);
            } else {
                $codeSlug = strtolower(preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($r['booth_code'] ?? '')) ?: '');
                $staticFile = $codeSlug !== '' ? ($publicBoothDir . DIRECTORY_SEPARATOR . $codeSlug . '.jpg') : '';
                $r['image_url'] = ($staticFile !== '' && is_file($staticFile))
                    ? '/images/booths/' . $codeSlug . '.jpg'
                    : null;
            }
            $storedVid = !empty($r['video_stored_name'])
                ? '/api/media/booths/' . (int)$r['id'] . '/video?v=' . rawurlencode((string)$r['video_stored_name'])
                : null;
            $extVid = !empty($r['video_url']) ? trim((string)$r['video_url']) : null;
            $r['video_url'] = $storedVid ?? $extVid;
            $r['external_video_url'] = $extVid;
        }
        return $rows;
    }

    /** @return list<array<string, mixed>> */
    public function listAllBoothsAdmin(): array
    {
        return $this->attachBoothImageUrls(
            $this->pdo->query('SELECT * FROM booths ORDER BY sort_order ASC, id ASC')->fetchAll()
        );
    }

    public function setBoothImage(int $id, ?string $storedName): void
    {
        $stmt = $this->pdo->prepare('UPDATE booths SET image_stored_name = :img WHERE id = :id');
        $stmt->execute([':img' => $storedName, ':id' => $id]);
    }

    public function findBoothImage(int $id): ?string
    {
        $stmt = $this->pdo->prepare('SELECT image_stored_name FROM booths WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $val = $stmt->fetchColumn();
        return is_string($val) && $val !== '' ? $val : null;
    }

    public function setBoothVideo(int $id, ?string $storedName): void
    {
        $stmt = $this->pdo->prepare('UPDATE booths SET video_stored_name = :vid WHERE id = :id');
        $stmt->execute([':vid' => $storedName, ':id' => $id]);
    }

    public function findBoothVideo(int $id): ?string
    {
        $stmt = $this->pdo->prepare('SELECT video_stored_name FROM booths WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $val = $stmt->fetchColumn();
        return is_string($val) && $val !== '' ? $val : null;
    }

    /** @param array<string, mixed> $d */
    public function createBooth(array $d): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO booths (booth_code, name_zh, name_en, category, zone, description_zh, description_en, highlights_zh, highlights_en, video_url, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $vidUrl = trim((string)($d['video_url'] ?? ''));
        $stmt->execute([
            strtoupper(trim((string)($d['booth_code'] ?? ('B' . random_int(10, 99))))),
            trim((string)($d['name_zh'] ?? '')),
            trim((string)($d['name_en'] ?? ($d['name_zh'] ?? ''))),
            (string)($d['category'] ?? 'tea_heritage'),
            trim((string)($d['zone'] ?? 'Main Foyer')),
            trim((string)($d['description_zh'] ?? '')),
            trim((string)($d['description_en'] ?? ($d['description_zh'] ?? ''))),
            trim((string)($d['highlights_zh'] ?? '')),
            trim((string)($d['highlights_en'] ?? '')),
            $vidUrl !== '' ? $vidUrl : null,
            isset($d['is_active']) ? (int)(bool)$d['is_active'] : 1,
            (int)($d['sort_order'] ?? 50),
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $d */
    public function updateBooth(int $id, array $d): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE booths SET booth_code = ?, name_zh = ?, name_en = ?, category = ?, zone = ?,
             description_zh = ?, description_en = ?, highlights_zh = ?, highlights_en = ?, video_url = ?, is_active = ?
             WHERE id = ?'
        );
        $vidUrl = trim((string)($d['video_url'] ?? ''));
        $stmt->execute([
            strtoupper(trim((string)($d['booth_code'] ?? ''))),
            trim((string)($d['name_zh'] ?? '')),
            trim((string)($d['name_en'] ?? ($d['name_zh'] ?? ''))),
            (string)($d['category'] ?? 'tea_heritage'),
            trim((string)($d['zone'] ?? 'Main Foyer')),
            trim((string)($d['description_zh'] ?? '')),
            trim((string)($d['description_en'] ?? ($d['description_zh'] ?? ''))),
            trim((string)($d['highlights_zh'] ?? '')),
            trim((string)($d['highlights_en'] ?? '')),
            $vidUrl !== '' ? $vidUrl : null,
            isset($d['is_active']) ? (int)(bool)$d['is_active'] : 1,
            $id,
        ]);
    }

    public function deleteBooth(int $id): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM booths WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    /** @return list<array<string, mixed>> */
    public function listAllRagDocuments(): array
    {
        return $this->pdo->query('SELECT * FROM rag_documents ORDER BY id DESC')->fetchAll();
    }

    /** @param array<string, mixed> $d */
    public function createRagDocument(array $d): int
    {
        $vis = in_array((string)($d['visibility'] ?? 'public'), ['public', 'member', 'admin'], true)
            ? (string)$d['visibility']
            : 'public';
        $docKey = trim((string)($d['doc_key'] ?? '')) ?: ('doc_' . date('YmdHis') . '_' . bin2hex(random_bytes(3)));
        $stmt = $this->pdo->prepare(
            'INSERT INTO rag_documents (doc_key, title_zh, title_en, visibility, tags, content_zh, content_en)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $docKey,
            trim((string)($d['title_zh'] ?? '')),
            trim((string)($d['title_en'] ?? ($d['title_zh'] ?? ''))),
            $vis,
            trim((string)($d['tags'] ?? '')),
            trim((string)($d['content_zh'] ?? '')),
            trim((string)($d['content_en'] ?? ($d['content_zh'] ?? ''))),
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $d */
    public function updateRagDocument(int $id, array $d): void
    {
        $vis = in_array((string)($d['visibility'] ?? 'public'), ['public', 'member', 'admin'], true)
            ? (string)$d['visibility']
            : 'public';
        $stmt = $this->pdo->prepare(
            'UPDATE rag_documents SET title_zh = ?, title_en = ?, visibility = ?, tags = ?, content_zh = ?, content_en = ?
             WHERE id = ?'
        );
        $stmt->execute([
            trim((string)($d['title_zh'] ?? '')),
            trim((string)($d['title_en'] ?? ($d['title_zh'] ?? ''))),
            $vis,
            trim((string)($d['tags'] ?? '')),
            trim((string)($d['content_zh'] ?? '')),
            trim((string)($d['content_en'] ?? ($d['content_zh'] ?? ''))),
            $id,
        ]);
    }

    public function deleteRagDocument(int $id): void
    {
        $stmt = $this->pdo->prepare('DELETE FROM rag_documents WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    /** @return list<array<string, mixed>> */
    public function listAllDelegateFaceEnrollments(): array
    {
        return $this->pdo->query(
            "SELECT d.id AS delegate_id, d.face_descriptor_json AS descriptor_json,
                    d.name_zh AS display_name, r.reference_no AS member_code, r.affiliate_name
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE d.face_descriptor_json IS NOT NULL AND r.status != 'cancelled'"
        )->fetchAll();
    }

    /** @param list<float> $descriptor */
    public function upsertDelegateFaceEnrollment(int $delegateId, array $descriptor): void
    {
        $stmt = $this->pdo->prepare('UPDATE convention_delegates SET face_descriptor_json = :d WHERE id = :id');
        $stmt->execute([':d' => json_encode($descriptor), ':id' => $delegateId]);
    }

    /** @return array<string, mixed> */
    public function kioskSummary(): array
    {
        $enrolledMembers = (int)$this->pdo->query('SELECT COUNT(*) FROM face_enrollments')->fetchColumn();
        $enrolledDelegates = (int)$this->pdo->query(
            "SELECT COUNT(*) FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE d.face_descriptor_json IS NOT NULL AND r.status != 'cancelled'"
        )->fetchColumn();

        $members = $this->pdo->query(
            'SELECT m.id, m.member_code, m.display_name, m.affiliate_name,
                    CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS face_enrolled
             FROM member_users m
             LEFT JOIN face_enrollments f ON f.member_id = m.id
             WHERE m.is_active = 1
             ORDER BY m.id DESC LIMIT 100'
        )->fetchAll();

        $delegates = $this->pdo->query(
            "SELECT d.id, r.reference_no AS member_code, d.name_zh AS display_name, r.affiliate_name,
                    CASE WHEN d.face_descriptor_json IS NOT NULL THEN 1 ELSE 0 END AS face_enrolled
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE r.status != 'cancelled'
             ORDER BY d.id DESC LIMIT 100"
        )->fetchAll();

        return [
            'enrolled_members' => $enrolledMembers,
            'enrolled_delegates' => $enrolledDelegates,
            'total_enrolled' => $enrolledMembers + $enrolledDelegates,
            'members' => $members,
            'delegates' => $delegates,
        ];
    }

    /** @return array<string, mixed>|null */
    public function findMemberByCodeOrToken(string $raw): ?array
    {
        $clean = trim($raw);
        if ($clean === '') {
            return null;
        }
        // Extract pass= or code= if full QR URL was scanned
        if (str_contains($clean, 'pass=')) {
            parse_str((string)parse_url($clean, PHP_URL_QUERY), $q);
            if (!empty($q['pass']) && is_string($q['pass'])) {
                $clean = trim($q['pass']);
            }
        }
        $stmt = $this->pdo->prepare(
            'SELECT * FROM member_users WHERE (qr_token = :v1 OR member_code = :v2) AND is_active = 1 LIMIT 1'
        );
        $stmt->execute([':v1' => $clean, ':v2' => strtoupper($clean)]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed> */
    public function recordAttendanceUnified(
        ?int $memberId,
        ?int $delegateId,
        string $attendeeName,
        string $attendeeCode,
        string $affiliateName,
        string $sessionName,
        string $method,
        ?float $similarity
    ): array {
        if ($memberId !== null) {
            $stmt = $this->pdo->prepare(
                'INSERT INTO attendance_logs (member_id, delegate_id, attendee_name, attendee_code, affiliate_name, session_name, method, similarity_score)
                 VALUES (:mid, NULL, :aname, :acode, :aff, :sess, :method, :sim)
                 ON DUPLICATE KEY UPDATE attendee_name = VALUES(attendee_name), attendee_code = VALUES(attendee_code),
                 affiliate_name = VALUES(affiliate_name), method = VALUES(method), similarity_score = VALUES(similarity_score), checked_in_at = NOW()'
            );
            $stmt->execute([
                ':mid' => $memberId,
                ':aname' => $attendeeName,
                ':acode' => $attendeeCode,
                ':aff' => $affiliateName,
                ':sess' => trim($sessionName),
                ':method' => $method,
                ':sim' => $similarity,
            ]);
            $q = $this->pdo->prepare('SELECT * FROM attendance_logs WHERE member_id = :mid AND session_name = :sess LIMIT 1');
            $q->execute([':mid' => $memberId, ':sess' => trim($sessionName)]);
            return $q->fetch() ?: [];
        }

        // Delegate check-in (deduplicate by delegate_id + session_name)
        $chk = $this->pdo->prepare('SELECT id FROM attendance_logs WHERE delegate_id = :did AND session_name = :sess LIMIT 1');
        $chk->execute([':did' => $delegateId, ':sess' => trim($sessionName)]);
        $existingId = $chk->fetchColumn();
        if ($existingId) {
            $upd = $this->pdo->prepare(
                'UPDATE attendance_logs SET similarity_score = :sim, method = :m, checked_in_at = NOW() WHERE id = :id'
            );
            $upd->execute([':sim' => $similarity, ':m' => $method, ':id' => (int)$existingId]);
            $id = (int)$existingId;
        } else {
            $ins = $this->pdo->prepare(
                'INSERT INTO attendance_logs (member_id, delegate_id, attendee_name, attendee_code, affiliate_name, session_name, method, similarity_score)
                 VALUES (NULL, :did, :aname, :acode, :aff, :sess, :method, :sim)'
            );
            $ins->execute([
                ':did' => $delegateId,
                ':aname' => $attendeeName,
                ':acode' => $attendeeCode,
                ':aff' => $affiliateName,
                ':sess' => trim($sessionName),
                ':method' => $method,
                ':sim' => $similarity,
            ]);
            $id = (int)$this->pdo->lastInsertId();
        }
        $q = $this->pdo->prepare('SELECT * FROM attendance_logs WHERE id = :id LIMIT 1');
        $q->execute([':id' => $id]);
        return $q->fetch() ?: [];
    }

    /** @return list<array<string, mixed>> */
    public function listBooths(?string $category = null): array
    {
        if ($category !== null && $category !== '' && $category !== 'all') {
            $stmt = $this->pdo->prepare(
                'SELECT * FROM booths WHERE is_active = 1 AND category = :cat ORDER BY sort_order ASC, id ASC'
            );
            $stmt->execute([':cat' => $category]);
            return $this->attachBoothImageUrls($stmt->fetchAll());
        }
        return $this->attachBoothImageUrls(
            $this->pdo->query('SELECT * FROM booths WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')->fetchAll()
        );
    }

    /** @param list<string> $categories
     *  @return list<array<string, mixed>> */
    public function listBoothsByCategories(array $categories): array
    {
        if ($categories === []) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($categories), '?'));
        $stmt = $this->pdo->prepare(
            "SELECT * FROM booths WHERE is_active = 1 AND category IN ({$placeholders}) ORDER BY sort_order ASC"
        );
        $stmt->execute(array_values($categories));
        return $stmt->fetchAll();
    }

    /** @param array<string, mixed> $data */
    public function saveImageRecommendation(array $data): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO image_recommendations (
                member_id, admin_id, original_filename, stored_filename, mime_type,
                top_category, confidence, scores_json, recommended_booths_json
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $data['member_id'] ?? null,
            $data['admin_id'] ?? null,
            $data['original_filename'],
            $data['stored_filename'],
            $data['mime_type'],
            $data['top_category'],
            $data['confidence'],
            json_encode($data['scores'], JSON_UNESCAPED_UNICODE),
            json_encode($data['recommended_booths'], JSON_UNESCAPED_UNICODE),
        ]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @return list<array<string, mixed>> */
    public function listImageRecommendations(?int $memberId = null, int $limit = 12): array
    {
        if ($memberId !== null) {
            $stmt = $this->pdo->prepare(
                'SELECT * FROM image_recommendations WHERE member_id = :mid ORDER BY created_at DESC LIMIT ' . max(1, $limit)
            );
            $stmt->execute([':mid' => $memberId]);
            $rows = $stmt->fetchAll();
        } else {
            $rows = $this->pdo->query(
                'SELECT * FROM image_recommendations ORDER BY created_at DESC LIMIT ' . max(1, $limit)
            )->fetchAll();
        }
        foreach ($rows as &$r) {
            $r['scores'] = json_decode((string)$r['scores_json'], true) ?: [];
            $r['recommended_booths'] = json_decode((string)$r['recommended_booths_json'], true) ?: [];
            unset($r['scores_json'], $r['recommended_booths_json']);
        }
        return $rows;
    }

    /** @param list<float> $descriptor */
    public function upsertFaceEnrollment(int $memberId, array $descriptor): void
    {
        $json = json_encode($descriptor);
        $stmt = $this->pdo->prepare(
            'INSERT INTO face_enrollments (member_id, descriptor_json, sample_count)
             VALUES (:mid, :desc, 1)
             ON DUPLICATE KEY UPDATE descriptor_json = VALUES(descriptor_json), sample_count = sample_count + 1'
        );
        $stmt->execute([':mid' => $memberId, ':desc' => $json]);
    }

    /** @return array<string, mixed>|null */
    public function findFaceEnrollment(int $memberId): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM face_enrollments WHERE member_id = :mid LIMIT 1');
        $stmt->execute([':mid' => $memberId]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return list<array<string, mixed>> */
    public function listAllFaceEnrollments(): array
    {
        return $this->pdo->query(
            'SELECT f.member_id, f.descriptor_json, m.member_code, m.display_name, m.affiliate_name, m.email
             FROM face_enrollments f
             INNER JOIN member_users m ON m.id = f.member_id
             WHERE m.is_active = 1'
        )->fetchAll();
    }

    /** @return array<string, mixed> */
    public function recordAttendance(int $memberId, string $sessionName, string $method, ?float $similarity): array
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO attendance_logs (member_id, session_name, method, similarity_score)
             VALUES (:mid, :sess, :method, :sim)
             ON DUPLICATE KEY UPDATE method = VALUES(method), similarity_score = VALUES(similarity_score), checked_in_at = NOW()'
        );
        $stmt->execute([
            ':mid' => $memberId,
            ':sess' => trim($sessionName),
            ':method' => in_array($method, ['face_recognition', 'qr_scan', 'manual'], true) ? $method : 'face_recognition',
            ':sim' => $similarity,
        ]);
        $q = $this->pdo->prepare(
            'SELECT a.*, m.member_code, m.display_name, m.affiliate_name
             FROM attendance_logs a
             INNER JOIN member_users m ON m.id = a.member_id
             WHERE a.member_id = :mid AND a.session_name = :sess LIMIT 1'
        );
        $q->execute([':mid' => $memberId, ':sess' => trim($sessionName)]);
        return $q->fetch() ?: [];
    }

    /** @return list<array<string, mixed>> */
    public function listAttendanceLogs(?int $memberId = null): array
    {
        if ($memberId !== null) {
            $stmt = $this->pdo->prepare(
                'SELECT a.*, COALESCE(a.attendee_code, m.member_code) AS member_code,
                        COALESCE(a.attendee_name, m.display_name) AS display_name,
                        COALESCE(a.affiliate_name, m.affiliate_name) AS affiliate_name
                 FROM attendance_logs a
                 LEFT JOIN member_users m ON m.id = a.member_id
                 WHERE a.member_id = :mid ORDER BY a.checked_in_at DESC'
            );
            $stmt->execute([':mid' => $memberId]);
            return $stmt->fetchAll();
        }
        return $this->pdo->query(
            'SELECT a.*, COALESCE(a.attendee_code, m.member_code) AS member_code,
                    COALESCE(a.attendee_name, m.display_name) AS display_name,
                    COALESCE(a.affiliate_name, m.affiliate_name) AS affiliate_name
             FROM attendance_logs a
             LEFT JOIN member_users m ON m.id = a.member_id
             ORDER BY a.checked_in_at DESC LIMIT 200'
        )->fetchAll();
    }

    /** @param list<string> $visibilities
     *  @return list<array<string, mixed>> */
    public function listRagDocuments(array $visibilities): array
    {
        $placeholders = implode(',', array_fill(0, count($visibilities), '?'));
        $stmt = $this->pdo->prepare("SELECT * FROM rag_documents WHERE visibility IN ({$placeholders})");
        $stmt->execute(array_values($visibilities));
        return $stmt->fetchAll();
    }

    /** @param list<string> $sources */
    public function saveChatMessage(
        string $role,
        ?int $actorId,
        string $question,
        string $answer,
        array $sources,
        bool $blocked,
        string $sessionId = 'default'
    ): void {
        $cleanSession = substr(preg_replace('/[^a-zA-Z0-9_\-]/', '', $sessionId) ?: 'default', 0, 64);
        $stmt = $this->pdo->prepare(
            'INSERT INTO chat_messages (actor_role, actor_id, session_id, question, answer, sources_json, blocked_by_rbac)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $role,
            $actorId,
            $cleanSession,
            $question,
            $answer,
            json_encode($sources, JSON_UNESCAPED_UNICODE),
            $blocked ? 1 : 0,
        ]);
    }

    /** @return list<array<string, mixed>> */
    public function listChatHistory(
        string $role,
        ?int $actorId,
        int $limit = 40,
        ?string $sessionId = null,
        ?string $sessionPrefix = null
    ): array {
        $sql = 'SELECT id, session_id, question, answer, sources_json, blocked_by_rbac, created_at
                FROM chat_messages
                WHERE actor_role = :role AND ((:aid IS NULL AND actor_id IS NULL) OR actor_id = :aid2)';
        $params = [':role' => $role, ':aid' => $actorId, ':aid2' => $actorId];
        if ($sessionPrefix !== null && $sessionPrefix !== '') {
            $sql .= ' AND session_id LIKE :sprefix';
            $params[':sprefix'] = $sessionPrefix . '%';
        }
        if ($sessionId !== null && $sessionId !== '') {
            $sql .= ' AND session_id = :sid';
            $params[':sid'] = substr(preg_replace('/[^a-zA-Z0-9_\-]/', '', $sessionId) ?: 'default', 0, 64);
        }
        $sql .= ' ORDER BY id DESC LIMIT ' . max(1, $limit);
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $rows = array_reverse($stmt->fetchAll());
        foreach ($rows as &$r) {
            $r['sources'] = json_decode((string)($r['sources_json'] ?? '[]'), true) ?: [];
            unset($r['sources_json']);
        }
        return $rows;
    }

    /** @return list<array<string, mixed>> */
    public function listChatSessions(string $role, ?int $actorId, int $limit = 30, ?string $sessionPrefix = null): array
    {
        $sql = 'SELECT session_id,
                    COUNT(*) AS message_count,
                    MAX(created_at) AS updated_at,
                    SUBSTRING_INDEX(GROUP_CONCAT(question ORDER BY id ASC SEPARATOR "\n"), "\n", 1) AS title
             FROM chat_messages
             WHERE actor_role = :role AND ((:aid IS NULL AND actor_id IS NULL) OR actor_id = :aid2)';
        $params = [':role' => $role, ':aid' => $actorId, ':aid2' => $actorId];
        if ($sessionPrefix !== null && $sessionPrefix !== '') {
            $sql .= ' AND session_id LIKE :sprefix';
            $params[':sprefix'] = $sessionPrefix . '%';
        }
        $sql .= ' GROUP BY session_id ORDER BY MAX(id) DESC LIMIT ' . max(1, $limit);
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['message_count'] = (int)$r['message_count'];
            $t = trim((string)($r['title'] ?? ''));
            $r['title'] = mb_strlen($t) > 28 ? mb_substr($t, 0, 28) . '…' : ($t !== '' ? $t : '新对话');
        }
        return $rows;
    }

    public function deleteChatSession(string $role, ?int $actorId, string $sessionId, ?string $sessionPrefix = null): int
    {
        $cleanSession = substr(preg_replace('/[^a-zA-Z0-9_\-]/', '', $sessionId) ?: '', 0, 64);
        if ($cleanSession === '') {
            return 0;
        }
        if ($sessionPrefix !== null && $sessionPrefix !== '' && !str_starts_with($cleanSession, $sessionPrefix)) {
            $cleanSession = substr($sessionPrefix . $cleanSession, 0, 64);
        }
        $stmt = $this->pdo->prepare(
            'DELETE FROM chat_messages
             WHERE actor_role = :role AND ((:aid IS NULL AND actor_id IS NULL) OR actor_id = :aid2) AND session_id = :sid'
        );
        $stmt->execute([':role' => $role, ':aid' => $actorId, ':aid2' => $actorId, ':sid' => $cleanSession]);
        return $stmt->rowCount();
    }

    public function clearActorChatHistory(string $role, ?int $actorId, ?string $sessionPrefix = null): int
    {
        $sql = 'DELETE FROM chat_messages
                WHERE actor_role = :role AND ((:aid IS NULL AND actor_id IS NULL) OR actor_id = :aid2)';
        $params = [':role' => $role, ':aid' => $actorId, ':aid2' => $actorId];
        if ($sessionPrefix !== null && $sessionPrefix !== '') {
            $sql .= ' AND session_id LIKE :sprefix';
            $params[':sprefix'] = $sessionPrefix . '%';
        }
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->rowCount();
    }

    /** @return array<string, mixed> */
    public function portalSummaryStats(): array
    {
        return [
            'total_members' => (int)$this->pdo->query('SELECT COUNT(*) FROM member_users')->fetchColumn(),
            'total_booths' => (int)$this->pdo->query('SELECT COUNT(*) FROM booths WHERE is_active = 1')->fetchColumn(),
            'total_face_enrolled' => (int)$this->pdo->query('SELECT COUNT(*) FROM face_enrollments')->fetchColumn(),
            'total_attendance_checkins' => (int)$this->pdo->query('SELECT COUNT(*) FROM attendance_logs')->fetchColumn(),
            'total_onnx_analyses' => (int)$this->pdo->query('SELECT COUNT(*) FROM image_recommendations')->fetchColumn(),
            'total_event_photos' => (int)$this->pdo->query('SELECT COUNT(*) FROM event_photos')->fetchColumn(),
        ];
    }

    public function updateMemberOnboarding(int $memberId, string $affiliateName, string $phone): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE member_users
             SET affiliate_name = :aff, phone = :phone, onboarding_completed_at = COALESCE(onboarding_completed_at, NOW())
             WHERE id = :id'
        );
        $stmt->execute([
            ':aff' => trim($affiliateName),
            ':phone' => trim($phone),
            ':id' => $memberId,
        ]);
    }

    public function syncMemberRegisteredName(int $memberId, string $nameZh, string $nameEn): void
    {
        $zh = trim($nameZh);
        $en = trim($nameEn);
        if ($zh === '' && $en === '') {
            return;
        }
        $stmt = $this->pdo->prepare(
            'UPDATE member_users
             SET display_name = :zh, name_en = CASE WHEN :en != "" THEN :en2 ELSE name_en END
             WHERE id = :id'
        );
        $stmt->execute([
            ':zh' => $zh !== '' ? $zh : $en,
            ':en' => $en,
            ':en2' => $en,
            ':id' => $memberId,
        ]);
    }

    /**
     * Matches logged-in member's email and/or normalized phone number with delegates
     * submitted in bulk convention registrations by their association representative.
     *
     * @return array{delegations: list<array<string, mixed>>, face_descriptor_json: ?string}
     */
    public function findMatchedBulkDelegations(string $email, string $phone, ?int $memberId = null): array
    {
        $normEmail = strtolower(trim($email));
        $normPhone = \Teochew\Domain\DuplicateDelegateDetector::normalizePhone($phone);
        if ($normEmail === '' && $normPhone === '') {
            return ['delegations' => [], 'face_descriptor_json' => null];
        }

        $rows = $this->pdo->query(
            "SELECT d.id AS delegate_id, d.name_zh, d.name_en, d.gender, d.ic_number, d.phone AS delegate_phone, d.email AS delegate_email,
                    d.affiliate_position, d.convention_position, d.accommodation_type, d.hotel_package,
                    d.checkin_date, d.checkout_date, d.nights, d.activities_json, d.meals_json, d.face_descriptor_json,
                    r.id AS registration_id, r.member_id AS reg_member_id, r.reference_no, r.edit_token, r.affiliate_name, r.contact_email, r.contact_phone, r.status AS registration_status
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE r.status != 'cancelled'
             ORDER BY r.id DESC, d.sort_order ASC"
        )->fetchAll();

        $matched = [];
        $foundFaceJson = null;
        foreach ($rows as $row) {
            $delPhoneNorm = \Teochew\Domain\DuplicateDelegateDetector::normalizePhone((string)($row['delegate_phone'] ?? ''));
            $regPhoneNorm = \Teochew\Domain\DuplicateDelegateDetector::normalizePhone((string)($row['contact_phone'] ?? ''));
            $delEmailNorm = strtolower(trim((string)($row['delegate_email'] ?? '')));
            $regEmailNorm = strtolower(trim((string)($row['contact_email'] ?? '')));

            $delPhoneMatch = ($normPhone !== '' && $delPhoneNorm === $normPhone);
            $delEmailMatch = ($normEmail !== '' && $delEmailNorm === $normEmail);
            $isBatchOwner = ($memberId !== null && $row['reg_member_id'] !== null && (int)$row['reg_member_id'] === $memberId)
                || ($normEmail !== '' && $regEmailNorm === $normEmail)
                || ($normPhone !== '' && $regPhoneNorm === $normPhone);

            $phoneMatch = $delPhoneMatch || ($normPhone !== '' && $regPhoneNorm === $normPhone);
            $emailMatch = $delEmailMatch || ($normEmail !== '' && $regEmailNorm === $normEmail);
            if (!$phoneMatch && !$emailMatch) {
                continue;
            }

            if ($foundFaceJson === null && !empty($row['face_descriptor_json'])) {
                $foundFaceJson = (string)$row['face_descriptor_json'];
            }
            $matched[] = [
                'delegate_id' => (int)$row['delegate_id'],
                'registration_id' => (int)$row['registration_id'],
                'reference_no' => (string)$row['reference_no'],
                // Never leak batch edit_token to non-owner individual delegates (PDPA privacy boundary)
                'edit_token' => $isBatchOwner ? (string)($row['edit_token'] ?? '') : '',
                'is_batch_owner' => $isBatchOwner,
                'can_edit_self' => true,
                'affiliate_name' => (string)$row['affiliate_name'],
                'name_zh' => (string)$row['name_zh'],
                'name_en' => (string)$row['name_en'],
                'delegate_phone' => (string)($row['delegate_phone'] ?? ''),
                'convention_position' => (string)$row['convention_position'],
                'accommodation_type' => (string)$row['accommodation_type'],
                'hotel_package' => (string)($row['hotel_package'] ?? ''),
                'checkin_date' => $row['checkin_date'],
                'checkout_date' => $row['checkout_date'],
                'nights' => (int)$row['nights'],
                'registration_status' => (string)$row['registration_status'],
                'face_enrolled' => !empty($row['face_descriptor_json']),
                'match_reason' => ($phoneMatch && $emailMatch) ? 'email+phone' : ($phoneMatch ? 'phone' : 'email'),
            ];
        }

        return ['delegations' => $matched, 'face_descriptor_json' => $foundFaceJson];
    }

    /**
     * @param array<string, mixed> $meta
     * @param list<array{box: mixed, descriptor: list<float>}> $faces
     */
    public function createEventPhoto(array $meta, array $faces): int
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO event_photos
             (uploader_member_id, uploader_admin_id, uploader_name, caption, original_filename, stored_filename, mime_type, face_count)
             VALUES (:mid, :aid, :uname, :cap, :orig, :stored, :mime, :fc)'
        );
        $stmt->execute([
            ':mid' => $meta['uploader_member_id'],
            ':aid' => $meta['uploader_admin_id'],
            ':uname' => (string)$meta['uploader_name'],
            ':cap' => (string)$meta['caption'],
            ':orig' => (string)$meta['original_filename'],
            ':stored' => (string)$meta['stored_filename'],
            ':mime' => (string)$meta['mime_type'],
            ':fc' => count($faces),
        ]);
        $photoId = (int)$this->pdo->lastInsertId();

        if ($faces !== []) {
            $fStmt = $this->pdo->prepare(
                'INSERT INTO event_photo_faces (photo_id, face_index, box_json, descriptor_json)
                 VALUES (:pid, :idx, :box, :desc)'
            );
            foreach ($faces as $idx => $face) {
                $fStmt->execute([
                    ':pid' => $photoId,
                    ':idx' => $idx,
                    ':box' => json_encode($face['box'] ?? null),
                    ':desc' => json_encode($face['descriptor']),
                ]);
            }
        }
        return $photoId;
    }

    /** @return list<array<string, mixed>> */
    public function listEventPhotos(int $limit = 120): array
    {
        return $this->pdo->query(
            'SELECT id, uploader_name, caption, original_filename, mime_type, face_count, created_at
             FROM event_photos
             ORDER BY id DESC LIMIT ' . max(1, $limit)
        )->fetchAll();
    }

    /** @return array<string, mixed>|null */
    public function findEventPhotoById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM event_photos WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed>|null */
    public function deleteEventPhoto(int $id): ?array
    {
        $existing = $this->findEventPhotoById($id);
        if ($existing === null) {
            return null;
        }
        $this->pdo->beginTransaction();
        try {
            $delFaces = $this->pdo->prepare('DELETE FROM event_photo_faces WHERE photo_id = :id');
            $delFaces->execute([':id' => $id]);
            $delPhoto = $this->pdo->prepare('DELETE FROM event_photos WHERE id = :id');
            $delPhoto->execute([':id' => $id]);
            $this->pdo->commit();
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
        return $existing;
    }

    /** @return list<array<string, mixed>> */
    public function listAllEventPhotoFaces(): array
    {
        return $this->pdo->query(
            'SELECT photo_id, face_index, box_json, descriptor_json FROM event_photo_faces ORDER BY photo_id DESC, face_index ASC'
        )->fetchAll();
    }

    /**
     * Looks up an exact or high-similarity cached RAG/LLM answer for the same scope and context hash.
     *
     * @param list<string> $queryTokens
     * @return array{answer: string, sources: list<string>, hit_count: int, similarity: float}|null
     */
    public function findCachedRagAnswer(
        string $scope,
        string $queryHash,
        string $contextHash,
        array $queryTokens,
        float $minSimilarity = 0.58
    ): ?array {
        try {
            // 1. Exact normalized match
            $stmt = $this->pdo->prepare(
                'SELECT id, answer_text, sources_json, hit_count
                 FROM rag_answer_cache
                 WHERE cache_scope = :scope AND query_hash = :qh AND context_hash = :ch
                 LIMIT 1'
            );
            $stmt->execute([':scope' => $scope, ':qh' => $queryHash, ':ch' => $contextHash]);
            $exact = $stmt->fetch();
            if (is_array($exact)) {
                $upd = $this->pdo->prepare('UPDATE rag_answer_cache SET hit_count = hit_count + 1, last_hit_at = NOW() WHERE id = :id');
                $upd->execute([':id' => (int)$exact['id']]);
                $sources = json_decode((string)$exact['sources_json'], true);
                return [
                    'answer' => (string)$exact['answer_text'],
                    'sources' => is_array($sources) ? array_values(array_map('strval', $sources)) : [],
                    'hit_count' => (int)$exact['hit_count'] + 1,
                    'similarity' => 1.0,
                ];
            }

            // 2. Semantic token / CJK-bigram similarity match within same scope & context
            if (count($queryTokens) < 2) {
                return null;
            }
            $candStmt = $this->pdo->prepare(
                'SELECT id, tokens_json, answer_text, sources_json, hit_count
                 FROM rag_answer_cache
                 WHERE cache_scope = :scope AND context_hash = :ch
                 ORDER BY COALESCE(last_hit_at, created_at) DESC
                 LIMIT 80'
            );
            $candStmt->execute([':scope' => $scope, ':ch' => $contextHash]);
            $candidates = $candStmt->fetchAll();

            $querySet = array_flip($queryTokens);
            $qCount = count($querySet);
            $bestRow = null;
            $bestScore = 0.0;

            foreach ($candidates as $row) {
                $candTokens = json_decode((string)$row['tokens_json'], true);
                if (!is_array($candTokens) || count($candTokens) < 2) {
                    continue;
                }
                $cSet = array_flip($candTokens);
                $cCount = count($cSet);
                $inter = 0;
                foreach ($querySet as $tok => $_) {
                    if (isset($cSet[$tok])) {
                        $inter++;
                    }
                }
                if ($inter === 0) {
                    continue;
                }
                // Sørensen–Dice coefficient handles Chinese/English question paraphrases well
                $dice = (2.0 * $inter) / ($qCount + $cCount);
                if ($dice >= $minSimilarity && $dice > $bestScore) {
                    $bestScore = $dice;
                    $bestRow = $row;
                }
            }

            if (is_array($bestRow)) {
                $upd = $this->pdo->prepare('UPDATE rag_answer_cache SET hit_count = hit_count + 1, last_hit_at = NOW() WHERE id = :id');
                $upd->execute([':id' => (int)$bestRow['id']]);
                $sources = json_decode((string)$bestRow['sources_json'], true);
                return [
                    'answer' => (string)$bestRow['answer_text'],
                    'sources' => is_array($sources) ? array_values(array_map('strval', $sources)) : [],
                    'hit_count' => (int)$bestRow['hit_count'] + 1,
                    'similarity' => round($bestScore, 3),
                ];
            }
        } catch (\Throwable) {
            // Gracefully fall back if cache table is not yet migrated
        }
        return null;
    }

    /**
     * @param list<string> $tokens
     * @param list<string> $sources
     */
    public function saveCachedRagAnswer(
        string $scope,
        string $lang,
        string $queryHash,
        string $normalizedQuery,
        array $tokens,
        string $answer,
        array $sources,
        string $contextHash
    ): void {
        try {
            $stmt = $this->pdo->prepare(
                'INSERT INTO rag_answer_cache
                 (cache_scope, lang, query_hash, normalized_query, tokens_json, answer_text, sources_json, context_hash, hit_count, last_hit_at)
                 VALUES (:scope, :lang, :qh, :nq, :tok, :ans, :src, :ch, 0, NOW())
                 ON DUPLICATE KEY UPDATE
                   answer_text = VALUES(answer_text),
                   sources_json = VALUES(sources_json),
                   tokens_json = VALUES(tokens_json),
                   last_hit_at = NOW()'
            );
            $stmt->execute([
                ':scope' => $scope,
                ':lang' => $lang,
                ':qh' => $queryHash,
                ':nq' => mb_substr($normalizedQuery, 0, 500),
                ':tok' => json_encode(array_values(array_unique($tokens)), JSON_UNESCAPED_UNICODE),
                ':ans' => $answer,
                ':src' => json_encode(array_values(array_unique($sources)), JSON_UNESCAPED_UNICODE),
                ':ch' => $contextHash,
            ]);
        } catch (\Throwable) {
            // Non-fatal cache write error
        }
    }
}
