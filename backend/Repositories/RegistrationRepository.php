<?php
declare(strict_types=1);

namespace Teochew\Repositories;

use Teochew\Domain\DuplicateDelegateDetector;
use Teochew\Domain\RegistrationCatalog;
use Throwable;

final class RegistrationRepository extends BaseRepository
{
    /** @return array<string, mixed>|null */
    public function findByToken(string $token): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM convention_registrations WHERE edit_token = :token LIMIT 1');
        $stmt->execute([':token' => trim($token)]);
        $reg = $stmt->fetch();
        if (!is_array($reg)) {
            return null;
        }
        $reg['delegates'] = $this->findDelegatesByRegistrationId((int)$reg['id']);
        $reg['receipts'] = $this->findReceiptsByRegistrationId((int)$reg['id']);
        $reg['receipt_ocr_total_rm'] = $this->sumReceiptOcr($reg['receipts']);
        $reg['pending_payment_rm'] = $this->computePendingRm($reg, (float)$reg['receipt_ocr_total_rm']);
        $reg['overpaid_rm'] = $this->computeOverpaidRm($reg, (float)$reg['receipt_ocr_total_rm']);
        return $reg;
    }

    public function findRegistrationIdByDelegateId(int $delegateId): ?int
    {
        $stmt = $this->pdo->prepare('SELECT registration_id FROM convention_delegates WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $delegateId]);
        $val = $stmt->fetchColumn();
        return $val !== false ? (int)$val : null;
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM convention_registrations WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $reg = $stmt->fetch();
        if (!is_array($reg)) {
            return null;
        }
        $reg['delegates'] = $this->findDelegatesByRegistrationId((int)$reg['id']);
        $reg['receipts'] = $this->findReceiptsByRegistrationId((int)$reg['id']);
        $reg['receipt_ocr_total_rm'] = $this->sumReceiptOcr($reg['receipts']);
        $reg['pending_payment_rm'] = $this->computePendingRm($reg, (float)$reg['receipt_ocr_total_rm']);
        $reg['overpaid_rm'] = $this->computeOverpaidRm($reg, (float)$reg['receipt_ocr_total_rm']);
        return $reg;
    }

    /** @param array<string, mixed> $reg */
    private function computePendingRm(array $reg, float $ocrTotal): float
    {
        $status = (string)($reg['status'] ?? '');
        if ($status === 'verified' || $status === 'cancelled') {
            return 0.0;
        }
        $grand = (float)($reg['grand_total_rm'] ?? 0);
        return max(0.0, round($grand - $ocrTotal, 2));
    }

    /** @param array<string, mixed> $reg */
    private function computeOverpaidRm(array $reg, float $ocrTotal): float
    {
        $status = (string)($reg['status'] ?? '');
        if ($status === 'cancelled') {
            return 0.0;
        }
        $grand = (float)($reg['grand_total_rm'] ?? 0);
        return max(0.0, round($ocrTotal - $grand, 2));
    }

    /** @return array<string, mixed>|null */
    public function findReceiptById(int $receiptId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT rc.*, r.edit_token, r.member_id AS reg_member_id, r.contact_email AS reg_contact_email
             FROM registration_receipts rc
             INNER JOIN convention_registrations r ON r.id = rc.registration_id
             WHERE rc.id = :id LIMIT 1'
        );
        $stmt->execute([':id' => $receiptId]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    /** @return list<array<string, mixed>> */
    public function findReceiptsByRegistrationId(int $registrationId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, registration_id, original_name, stored_name, mime_type, file_size, ocr_amount_rm, ocr_raw_text, created_at
             FROM registration_receipts
             WHERE registration_id = :rid
             ORDER BY id ASC'
        );
        $stmt->execute([':rid' => $registrationId]);
        return $stmt->fetchAll();
    }

    /** @param list<array<string, mixed>> $receipts */
    private function sumReceiptOcr(array $receipts): float
    {
        $total = 0.0;
        foreach ($receipts as $r) {
            if ($r['ocr_amount_rm'] !== null && $r['ocr_amount_rm'] !== '') {
                $total += (float)$r['ocr_amount_rm'];
            }
        }
        return round($total, 2);
    }

    /** @param list<array<string, mixed>> $receiptEntries Append-only: never deletes existing receipts */
    public function appendReceipts(int $regId, array $receiptEntries, ?int $memberId = null): void
    {
        if ($receiptEntries === []) {
            return;
        }
        $stmt = $this->pdo->prepare(
            'INSERT INTO registration_receipts
             (registration_id, original_name, stored_name, mime_type, file_size, ocr_amount_rm, ocr_raw_text, uploaded_by_member_id)
             VALUES (:rid, :orig, :stored, :mime, :size, :amt, :raw, :mid)'
        );
        foreach ($receiptEntries as $entry) {
            $stmt->execute([
                ':rid' => $regId,
                ':orig' => (string)$entry['original_name'],
                ':stored' => (string)$entry['stored_name'],
                ':mime' => (string)$entry['mime'],
                ':size' => (int)$entry['size'],
                ':amt' => isset($entry['ocr_amount_rm']) && $entry['ocr_amount_rm'] !== null ? round((float)$entry['ocr_amount_rm'], 2) : null,
                ':raw' => isset($entry['ocr_raw_text']) && $entry['ocr_raw_text'] !== '' ? (string)$entry['ocr_raw_text'] : null,
                ':mid' => $memberId,
            ]);
        }
    }

    /** @return list<array<string, mixed>> Only societies with attending delegates > 0 */
    public function listAttendingSocietiesSummary(): array
    {
        return $this->pdo->query(
            "SELECT affiliate_name,
                    COUNT(*) AS batch_count,
                    SUM(count_total_delegates) AS total_delegates,
                    SUM(count_observers) AS total_observers,
                    SUM(registration_fee_rm) AS total_reg_fee_rm,
                    SUM(grand_total_rm) AS total_grand_rm
             FROM convention_registrations
             WHERE status != 'cancelled' AND count_total_delegates > 0
             GROUP BY affiliate_name
             ORDER BY total_delegates DESC, affiliate_name ASC"
        )->fetchAll();
    }

    /**
     * Full per-affiliate registration breakdown for Admin AI Assistant live SQL RAG.
     *
     * @return list<array<string, mixed>>
     */
    public function adminAffiliateBreakdown(): array
    {
        return $this->pdo->query(
            "SELECT affiliate_name,
                    COUNT(*) AS batch_count,
                    COALESCE(SUM(count_total_delegates), 0) AS total_delegates,
                    COALESCE(SUM(count_central_committee), 0) AS central_committee,
                    COALESCE(SUM(count_youth_committee), 0) AS youth_committee,
                    COALESCE(SUM(count_women_committee), 0) AS women_committee,
                    COALESCE(SUM(count_observers), 0) AS total_observers,
                    COALESCE(SUM(hotel_a1_nights + hotel_a2_nights + hotel_b1_nights + hotel_b2_nights), 0) AS total_hotel_nights,
                    COALESCE(SUM(registration_fee_rm), 0) AS total_reg_fee_rm,
                    COALESCE(SUM(hotel_fee_rm), 0) AS total_hotel_fee_rm,
                    COALESCE(SUM(grand_total_rm), 0) AS total_grand_rm,
                    SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified_batches,
                    SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END) AS pending_payment_batches,
                    SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted_batches
             FROM convention_registrations
             WHERE status != 'cancelled'
             GROUP BY affiliate_name
             ORDER BY total_delegates DESC, affiliate_name ASC"
        )->fetchAll();
    }

    /**
     * Finds official affiliates mentioned in an admin's natural-language question and returns
     * exact active/cancelled registration stats and sample delegate names for each matched affiliate.
     *
     * @return list<array<string, mixed>>
     */
    public function adminMatchAffiliatesInQuestion(string $question): array
    {
        $qLower = mb_strtolower(trim($question));
        if ($qLower === '') {
            return [];
        }

        $affNames = [];
        try {
            $rows = $this->pdo->query('SELECT DISTINCT name_zh, name_en FROM affiliates')->fetchAll();
            foreach ($rows as $r) {
                $zh = trim((string)($r['name_zh'] ?? ''));
                $en = trim((string)($r['name_en'] ?? ''));
                if ($zh !== '') {
                    $affNames[$zh] = $en;
                }
            }
        } catch (Throwable) {
        }
        $regAffs = $this->pdo->query('SELECT DISTINCT affiliate_name FROM convention_registrations')->fetchAll();
        foreach ($regAffs as $r) {
            $zh = trim((string)($r['affiliate_name'] ?? ''));
            if ($zh !== '' && !isset($affNames[$zh])) {
                $affNames[$zh] = '';
            }
        }

        // Score affiliate names against the question (exact match first, then distinctive stem match)
        $exactMatches = [];
        $stemMatches = [];
        $genericSuffixes = ['潮州八邑会馆', '潮州会馆', '潮州公会', '韩江公会', '潮安会馆', '潮阳会馆', '惠来同乡会', '同乡会', '会馆', '公会'];
        foreach ($affNames as $zh => $en) {
            $zhLower = mb_strtolower($zh);
            $enLower = mb_strtolower($en);
            if (str_contains($qLower, $zhLower) || ($enLower !== '' && mb_strlen($enLower) >= 5 && str_contains($qLower, $enLower))) {
                $exactMatches[$zh] = mb_strlen($zhLower);
                continue;
            }
            // Strip common suffixes to catch short references like "柔佛" or "巴生滨海" or "雪隆"
            $stem = $zhLower;
            foreach ($genericSuffixes as $suf) {
                if (str_ends_with($stem, $suf)) {
                    $stem = mb_substr($stem, 0, mb_strlen($stem) - mb_strlen($suf));
                    break;
                }
            }
            $stem = trim($stem);
            if (mb_strlen($stem) >= 2 && str_contains($qLower, $stem)) {
                $stemMatches[$zh] = mb_strlen($stem);
            }
        }

        $matchedNames = $exactMatches !== [] ? array_keys($exactMatches) : array_keys($stemMatches);
        if ($matchedNames === []) {
            return [];
        }
        // Prefer longer/more specific names first, cap at 5
        usort($matchedNames, static fn(string $a, string $b): int => mb_strlen($b) <=> mb_strlen($a));
        $matchedNames = array_slice($matchedNames, 0, 5);

        $out = [];
        $stmtReg = $this->pdo->prepare(
            'SELECT id, reference_no, status, count_total_delegates, count_central_committee,
                    count_youth_committee, count_women_committee, count_observers, grand_total_rm
             FROM convention_registrations
             WHERE affiliate_name = :aff
             ORDER BY id DESC'
        );
        $stmtDel = $this->pdo->prepare(
            "SELECT d.name_zh, d.convention_position, d.hotel_package, r.reference_no, r.status
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE r.affiliate_name = :aff AND r.status != 'cancelled'
             ORDER BY d.id ASC
             LIMIT 12"
        );

        foreach ($matchedNames as $affName) {
            $stmtReg->execute([':aff' => $affName]);
            $regs = $stmtReg->fetchAll();
            $activeBatches = 0;
            $cancelledBatches = 0;
            $delegates = 0;
            $observers = 0;
            $cc = 0;
            $yc = 0;
            $wc = 0;
            $grandRm = 0.0;
            $verifiedBatches = 0;
            $pendingBatches = 0;
            $refs = [];
            foreach ($regs as $r) {
                if ((string)$r['status'] === 'cancelled') {
                    $cancelledBatches++;
                    continue;
                }
                $activeBatches++;
                $delegates += (int)$r['count_total_delegates'];
                $observers += (int)$r['count_observers'];
                $cc += (int)$r['count_central_committee'];
                $yc += (int)$r['count_youth_committee'];
                $wc += (int)$r['count_women_committee'];
                $grandRm += (float)$r['grand_total_rm'];
                if ((string)$r['status'] === 'verified') {
                    $verifiedBatches++;
                } elseif ((string)$r['status'] === 'pending_payment') {
                    $pendingBatches++;
                }
                $refs[] = (string)$r['reference_no'];
            }

            $stmtDel->execute([':aff' => $affName]);
            $sampleDelegates = $stmtDel->fetchAll();

            $out[] = [
                'affiliate_name' => $affName,
                'active_batches' => $activeBatches,
                'cancelled_batches' => $cancelledBatches,
                'total_delegates' => $delegates,
                'central_committee' => $cc,
                'youth_committee' => $yc,
                'women_committee' => $wc,
                'observers' => $observers,
                'grand_total_rm' => round($grandRm, 2),
                'verified_batches' => $verifiedBatches,
                'pending_payment_batches' => $pendingBatches,
                'references' => $refs,
                'sample_delegates' => $sampleDelegates,
            ];
        }
        return $out;
    }

    /**
     * Privacy-safe list of active delegates from the same affiliate/club for roommate selection.
     * Exposes only name, room package, stay dates, and booking role (no IC/phone/email).
     *
     * @return list<array<string, mixed>>
     */
    public function listSameAffiliateRoommates(string $affiliateName): array
    {
        $clean = trim($affiliateName);
        if ($clean === '') {
            return [];
        }
        $stmt = $this->pdo->prepare(
            "SELECT d.name_zh, d.name_en, d.accommodation_type, d.hotel_package,
                    d.checkin_date, d.checkout_date, d.roommate_name, r.reference_no
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE r.status != 'cancelled'
               AND r.affiliate_name = :aff
               AND d.accommodation_type != '住宿自理'
             ORDER BY d.id DESC
             LIMIT 200"
        );
        $stmt->execute([':aff' => $clean]);
        return $stmt->fetchAll();
    }

    /** @return list<array<string, mixed>> */
    public function findDelegatesByRegistrationId(int $registrationId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT * FROM convention_delegates WHERE registration_id = :rid ORDER BY sort_order ASC, id ASC'
        );
        $stmt->execute([':rid' => $registrationId]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$row) {
            $row['activities'] = json_decode((string)$row['activities_json'], true) ?: [];
            $row['meals'] = json_decode((string)$row['meals_json'], true) ?: [];
            $row['face_enrolled'] = !empty($row['face_descriptor_json']);
            unset($row['activities_json'], $row['meals_json'], $row['face_descriptor_json']);
        }
        return $rows;
    }

    /**
     * @param array<string, mixed> $validated
     * @param array<string, mixed>|null $receiptMeta
     * @return array<string, mixed>
     */
    public function createTransactional(array $validated, ?array $receiptMeta, ?int $memberId = null): array
    {
        $this->pdo->beginTransaction();
        try {
            $summary = $validated['summary'];
            $editToken = bin2hex(random_bytes(16));
            $tempRef = 'TC2027-' . strtoupper(bin2hex(random_bytes(4)));

            $stmt = $this->pdo->prepare(
                'INSERT INTO convention_registrations (
                    reference_no, edit_token, member_id, affiliate_id, affiliate_name,
                    contact_name_zh, contact_name_en, contact_phone, contact_email,
                    count_central_committee, count_youth_committee, count_women_committee,
                    count_observers, count_total_delegates, registration_fee_rm,
                    hotel_a1_nights, hotel_a2_nights, hotel_b1_nights, hotel_b2_nights,
                    hotel_fee_rm, grand_total_rm,
                    receipt_original_name, receipt_stored_name, receipt_mime, receipt_size,
                    remarks, status
                 ) VALUES (
                    :ref, :token, :member_id, :aff_id, :aff_name,
                    :c_zh, :c_en, :c_phone, :c_email,
                    :cnt_cc, :cnt_yc, :cnt_wc,
                    :cnt_obs, :cnt_tot, :reg_fee,
                    :a1, :a2, :b1, :b2,
                    :hotel_fee, :grand_total,
                    :r_orig, :r_stored, :r_mime, :r_size,
                    :remarks, :status
                 )'
            );
            $stmt->execute([
                ':ref' => $tempRef,
                ':token' => $editToken,
                ':member_id' => $memberId,
                ':aff_id' => $validated['affiliate_id'],
                ':aff_name' => $validated['affiliate_name'],
                ':c_zh' => $validated['contact_name_zh'],
                ':c_en' => $validated['contact_name_en'],
                ':c_phone' => $validated['contact_phone'],
                ':c_email' => $validated['contact_email'],
                ':cnt_cc' => $summary['count_central_committee'],
                ':cnt_yc' => $summary['count_youth_committee'],
                ':cnt_wc' => $summary['count_women_committee'],
                ':cnt_obs' => $summary['count_observers'],
                ':cnt_tot' => $summary['count_total_delegates'],
                ':reg_fee' => $summary['registration_fee_rm'],
                ':a1' => $summary['hotel_a1_nights'],
                ':a2' => $summary['hotel_a2_nights'],
                ':b1' => $summary['hotel_b1_nights'],
                ':b2' => $summary['hotel_b2_nights'],
                ':hotel_fee' => $summary['hotel_fee_rm'],
                ':grand_total' => $summary['grand_total_rm'],
                ':r_orig' => $receiptMeta['original_name'] ?? null,
                ':r_stored' => $receiptMeta['stored_name'] ?? null,
                ':r_mime' => $receiptMeta['mime'] ?? null,
                ':r_size' => $receiptMeta['size'] ?? null,
                ':remarks' => $validated['remarks'] !== '' ? $validated['remarks'] : null,
                ':status' => ($summary['grand_total_rm'] > 0 && $receiptMeta === null) ? 'pending_payment' : 'submitted',
            ]);

            $regId = (int)$this->pdo->lastInsertId();
            $finalRef = sprintf('TC2027-%04d', $regId);
            $upd = $this->pdo->prepare('UPDATE convention_registrations SET reference_no = :ref WHERE id = :id');
            $upd->execute([':ref' => $finalRef, ':id' => $regId]);

            $this->insertDelegates($regId, $validated['delegates']);

            $this->pdo->commit();
            return $this->findById($regId) ?? [];
        } catch (Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /**
     * @param array<string, mixed> $validated
     * @param array<string, mixed>|null $receiptMeta
     * @return array<string, mixed>
     */
    public function updateTransactional(int $regId, array $validated, ?array $receiptMeta): array
    {
        $this->pdo->beginTransaction();
        try {
            $summary = $validated['summary'];
            $sql = 'UPDATE convention_registrations SET
                affiliate_id = :aff_id, affiliate_name = :aff_name,
                contact_name_zh = :c_zh, contact_name_en = :c_en,
                contact_phone = :c_phone, contact_email = :c_email,
                count_central_committee = :cnt_cc, count_youth_committee = :cnt_yc,
                count_women_committee = :cnt_wc, count_observers = :cnt_obs,
                count_total_delegates = :cnt_tot, registration_fee_rm = :reg_fee,
                hotel_a1_nights = :a1, hotel_a2_nights = :a2,
                hotel_b1_nights = :b1, hotel_b2_nights = :b2,
                hotel_fee_rm = :hotel_fee, grand_total_rm = :grand_total,
                remarks = :remarks';

            $params = [
                ':id' => $regId,
                ':aff_id' => $validated['affiliate_id'],
                ':aff_name' => $validated['affiliate_name'],
                ':c_zh' => $validated['contact_name_zh'],
                ':c_en' => $validated['contact_name_en'],
                ':c_phone' => $validated['contact_phone'],
                ':c_email' => $validated['contact_email'],
                ':cnt_cc' => $summary['count_central_committee'],
                ':cnt_yc' => $summary['count_youth_committee'],
                ':cnt_wc' => $summary['count_women_committee'],
                ':cnt_obs' => $summary['count_observers'],
                ':cnt_tot' => $summary['count_total_delegates'],
                ':reg_fee' => $summary['registration_fee_rm'],
                ':a1' => $summary['hotel_a1_nights'],
                ':a2' => $summary['hotel_a2_nights'],
                ':b1' => $summary['hotel_b1_nights'],
                ':b2' => $summary['hotel_b2_nights'],
                ':hotel_fee' => $summary['hotel_fee_rm'],
                ':grand_total' => $summary['grand_total_rm'],
                ':remarks' => $validated['remarks'] !== '' ? $validated['remarks'] : null,
            ];

            if ($receiptMeta !== null) {
                $sql .= ', receipt_original_name = :r_orig, receipt_stored_name = :r_stored,
                           receipt_mime = :r_mime, receipt_size = :r_size';
                $params[':r_orig'] = $receiptMeta['original_name'];
                $params[':r_stored'] = $receiptMeta['stored_name'];
                $params[':r_mime'] = $receiptMeta['mime'];
                $params[':r_size'] = $receiptMeta['size'];
            }

            $sql .= ' WHERE id = :id';
            $stmt = $this->pdo->prepare($sql);
            $stmt->execute($params);

            $del = $this->pdo->prepare('DELETE FROM convention_delegates WHERE registration_id = :rid');
            $del->execute([':rid' => $regId]);
            $this->insertDelegates($regId, $validated['delegates']);

            $this->pdo->commit();
            return $this->findById($regId) ?? [];
        } catch (Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /** @return list<array<string, mixed>> */
    public function listAll(?string $status = null, ?string $search = null): array
    {
        $sql = 'SELECT * FROM convention_registrations WHERE 1=1';
        $params = [];
        $unpaidOnly = ($status === 'unpaid');
        $overpaidOnly = ($status === 'overpaid');
        if ($status !== null && $status !== '' && $status !== 'all' && !$unpaidOnly && !$overpaidOnly) {
            $sql .= ' AND status = :status';
            $params[':status'] = $status;
        } elseif ($unpaidOnly) {
            $sql .= " AND status != 'cancelled' AND status != 'verified'";
        } elseif ($overpaidOnly) {
            $sql .= " AND status != 'cancelled'";
        }
        if ($search !== null && trim($search) !== '') {
            $sql .= ' AND (affiliate_name LIKE :q OR contact_name_zh LIKE :q OR contact_name_en LIKE :q OR reference_no LIKE :q OR contact_email LIKE :q)';
            $params[':q'] = '%' . trim($search) . '%';
        }
        $sql .= ' ORDER BY created_at DESC, id DESC';
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        $out = [];
        foreach ($rows as $row) {
            $receipts = $this->findReceiptsByRegistrationId((int)$row['id']);
            $ocrTotal = $this->sumReceiptOcr($receipts);
            $pendingRm = $this->computePendingRm($row, $ocrTotal);
            $overpaidRm = $this->computeOverpaidRm($row, $ocrTotal);
            $row['receipts'] = $receipts;
            $row['receipt_ocr_total_rm'] = $ocrTotal;
            $row['pending_payment_rm'] = $pendingRm;
            $row['overpaid_rm'] = $overpaidRm;
            if ($unpaidOnly && $pendingRm <= 0.0 && (string)$row['status'] !== 'pending_payment') {
                continue;
            }
            if ($overpaidOnly && $overpaidRm <= 0.0) {
                continue;
            }
            $out[] = $row;
        }
        return $out;
    }

    /** @return list<array<string, mixed>> */
    public function listAllDelegatesWithReg(): array
    {
        $stmt = $this->pdo->query(
            'SELECT d.*, r.reference_no, r.affiliate_name, r.status AS registration_status
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             ORDER BY r.id DESC, d.sort_order ASC'
        );
        $rows = $stmt->fetchAll();
        foreach ($rows as &$row) {
            $row['activities'] = json_decode((string)$row['activities_json'], true) ?: [];
            $row['meals'] = json_decode((string)$row['meals_json'], true) ?: [];
            $row['face_enrolled'] = !empty($row['face_descriptor_json']);
            unset($row['activities_json'], $row['meals_json'], $row['face_descriptor_json']);
        }
        return $rows;
    }

    public function updateStatus(int $id, string $status, ?string $adminNotes): void
    {
        $allowed = ['submitted', 'verified', 'pending_payment', 'cancelled'];
        if (!in_array($status, $allowed, true)) {
            return;
        }
        $stmt = $this->pdo->prepare(
            'UPDATE convention_registrations SET status = :status, admin_notes = :notes WHERE id = :id'
        );
        $stmt->execute([
            ':id' => $id,
            ':status' => $status,
            ':notes' => $adminNotes,
        ]);
    }

    /** @return array<string, mixed> */
    public function dashboardStats(): array
    {
        $row = $this->pdo->query(
            "SELECT
                COUNT(*) AS total_registrations,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN count_total_delegates ELSE 0 END), 0) AS total_delegates,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN count_observers ELSE 0 END), 0) AS total_observers,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN grand_total_rm ELSE 0 END), 0) AS total_fees_rm,
                COALESCE(SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END), 0) AS verified_count,
                COALESCE(SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END), 0) AS pending_payment_count,
                COALESCE(SUM(CASE WHEN receipt_stored_name IS NOT NULL THEN 1 ELSE 0 END), 0) AS receipt_uploaded_count
             FROM convention_registrations"
        )->fetch();
        $stats = is_array($row) ? $row : [];
        $actRows = $this->pdo->query(
            "SELECT d.activities_json
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE r.status != 'cancelled'"
        )->fetchAll();
        $banquetA = 0;
        $banquetB = 0;
        $forumAi = 0;
        foreach ($actRows as $ar) {
            $acts = json_decode((string)$ar['activities_json'], true);
            if (!is_array($acts)) continue;
            if (($acts['act_12'] ?? '') === '参与') $banquetA++;
            if (($acts['act_18'] ?? '') === '参与') $banquetB++;
            if (($acts['act_16'] ?? '') === '参与') $forumAi++;
        }
        $stats['banquet_a_delegates'] = $banquetA;
        $stats['banquet_b_delegates'] = $banquetB;
        $stats['forum_ai_delegates'] = $forumAi;

        $activeRegs = $this->pdo->query(
            "SELECT id, grand_total_rm, status FROM convention_registrations WHERE status != 'cancelled'"
        )->fetchAll();
        $totalOcrPaid = 0.0;
        $totalPendingRm = 0.0;
        $unpaidBatchCount = 0;
        $totalOverpaidRm = 0.0;
        $overpaidBatchCount = 0;
        foreach ($activeRegs as $ar) {
            $ocr = $this->sumReceiptOcr($this->findReceiptsByRegistrationId((int)$ar['id']));
            $pending = $this->computePendingRm($ar, $ocr);
            $overpaid = $this->computeOverpaidRm($ar, $ocr);
            $totalOcrPaid += $ocr;
            $totalPendingRm += $pending;
            $totalOverpaidRm += $overpaid;
            if ($pending > 0.0 || (string)$ar['status'] === 'pending_payment') {
                $unpaidBatchCount++;
            }
            if ($overpaid > 0.0) {
                $overpaidBatchCount++;
            }
        }
        $stats['total_ocr_paid_rm'] = round($totalOcrPaid, 2);
        $stats['total_pending_payment_rm'] = round($totalPendingRm, 2);
        $stats['unpaid_batch_count'] = $unpaidBatchCount;
        $stats['total_overpaid_rm'] = round($totalOverpaidRm, 2);
        $stats['overpaid_batch_count'] = $overpaidBatchCount;
        return $stats;
    }

    /**
     * Rich analytics breakdown for Admin Dashboard charts:
     * - Per-activity delegate counts across all convention activities
     * - Committee composition (central, youth, women, observers)
     * - Registration status distribution
     * - Hotel package nights breakdown (A1/A2/B1/B2)
     *
     * @param list<array<string, mixed>> $activities
     * @param array<string, array{responses: int, attending_responses: int, headcount: int}> $rsvpStats
     * @return array<string, mixed>
     */
    public function dashboardAnalytics(array $activities, array $rsvpStats): array
    {
        $committeeRow = $this->pdo->query(
            "SELECT
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN count_central_committee ELSE 0 END), 0) AS central_committee,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN count_youth_committee ELSE 0 END), 0) AS youth_committee,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN count_women_committee ELSE 0 END), 0) AS women_committee,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN count_observers ELSE 0 END), 0) AS observers,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN hotel_a1_nights ELSE 0 END), 0) AS hotel_a1_nights,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN hotel_a2_nights ELSE 0 END), 0) AS hotel_a2_nights,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN hotel_b1_nights ELSE 0 END), 0) AS hotel_b1_nights,
                COALESCE(SUM(CASE WHEN status != 'cancelled' THEN hotel_b2_nights ELSE 0 END), 0) AS hotel_b2_nights,
                COALESCE(SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END), 0) AS status_verified,
                COALESCE(SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END), 0) AS status_submitted,
                COALESCE(SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END), 0) AS status_pending_payment,
                COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS status_cancelled
             FROM convention_registrations"
        )->fetch() ?: [];

        $actRows = $this->pdo->query(
            "SELECT d.activities_json
             FROM convention_delegates d
             INNER JOIN convention_registrations r ON r.id = d.registration_id
             WHERE r.status != 'cancelled'"
        )->fetchAll();

        $totalActiveDelegates = count($actRows);
        $countsByCode = [];
        foreach ($actRows as $ar) {
            $acts = json_decode((string)$ar['activities_json'], true);
            if (!is_array($acts)) {
                continue;
            }
            foreach ($acts as $code => $val) {
                if ($val === '参与') {
                    $countsByCode[(string)$code] = ($countsByCode[(string)$code] ?? 0) + 1;
                }
            }
        }

        $rsvpMap = [
            'act_12' => 'banquet_a',
            'act_18' => 'banquet_b',
            'act_16' => 'forum_ai',
        ];

        $activityBreakdown = [];
        foreach ($activities as $act) {
            $code = (string)($act['id'] ?? $act['code'] ?? '');
            if ($code === '') {
                continue;
            }
            $delegateAttending = $countsByCode[$code] ?? 0;
            $rsvpKey = $rsvpMap[$code] ?? null;
            $rsvpHeadcount = $rsvpKey !== null ? (int)($rsvpStats[$rsvpKey]['headcount'] ?? 0) : 0;
            $activityBreakdown[] = [
                'code' => $code,
                'seq' => (int)($act['seq'] ?? 0),
                'label' => (string)($act['label'] ?? $act['label_zh'] ?? $code),
                'is_featured' => !empty($act['is_featured']) || in_array($code, ['act_12', 'act_16', 'act_18'], true),
                'delegate_attending' => $delegateAttending,
                'rsvp_attending' => $rsvpHeadcount,
                'total_attending' => $delegateAttending + $rsvpHeadcount,
                'delegate_rate_pct' => $totalActiveDelegates > 0
                    ? round(($delegateAttending / $totalActiveDelegates) * 100, 1)
                    : 0.0,
            ];
        }

        return [
            'total_active_delegates' => $totalActiveDelegates,
            'committee_breakdown' => [
                'central_committee' => (int)($committeeRow['central_committee'] ?? 0),
                'youth_committee' => (int)($committeeRow['youth_committee'] ?? 0),
                'women_committee' => (int)($committeeRow['women_committee'] ?? 0),
                'observers' => (int)($committeeRow['observers'] ?? 0),
            ],
            'status_breakdown' => [
                'verified' => (int)($committeeRow['status_verified'] ?? 0),
                'submitted' => (int)($committeeRow['status_submitted'] ?? 0),
                'pending_payment' => (int)($committeeRow['status_pending_payment'] ?? 0),
                'cancelled' => (int)($committeeRow['status_cancelled'] ?? 0),
            ],
            'hotel_breakdown' => [
                'A1' => (int)($committeeRow['hotel_a1_nights'] ?? 0),
                'A2' => (int)($committeeRow['hotel_a2_nights'] ?? 0),
                'B1' => (int)($committeeRow['hotel_b1_nights'] ?? 0),
                'B2' => (int)($committeeRow['hotel_b2_nights'] ?? 0),
            ],
            'activity_breakdown' => $activityBreakdown,
        ];
    }

    /**
     * Checks whether a delegate or member is blocked from convention attendance due to unpaid/unverified fees.
     * Registrations may be submitted without payment (status = pending_payment), but cannot check in until paid/verified.
     *
     * @return array{reference_no: string, pending_rm: float, message: string}|null
     */
    public function checkAttendancePaymentBlock(?int $memberId, ?int $delegateId, ?string $memberEmail = null): ?array
    {
        $regs = [];
        if ($delegateId !== null && $delegateId > 0) {
            $stmt = $this->pdo->prepare(
                'SELECT r.* FROM convention_registrations r
                 INNER JOIN convention_delegates d ON d.registration_id = r.id
                 WHERE d.id = :did LIMIT 1'
            );
            $stmt->execute([':did' => $delegateId]);
            $row = $stmt->fetch();
            if (is_array($row)) {
                $regs[] = $row;
            }
        } elseif ($memberId !== null && $memberId > 0) {
            if ($memberEmail !== null && trim($memberEmail) !== '') {
                $stmt = $this->pdo->prepare(
                    "SELECT * FROM convention_registrations
                     WHERE status != 'cancelled' AND (member_id = :mid OR LOWER(contact_email) = LOWER(:email))
                     ORDER BY id DESC"
                );
                $stmt->execute([':mid' => $memberId, ':email' => trim($memberEmail)]);
            } else {
                $stmt = $this->pdo->prepare(
                    "SELECT * FROM convention_registrations
                     WHERE status != 'cancelled' AND member_id = :mid
                     ORDER BY id DESC"
                );
                $stmt->execute([':mid' => $memberId]);
            }
            $regs = $stmt->fetchAll();
        }

        foreach ($regs as $reg) {
            $status = (string)($reg['status'] ?? '');
            $ref = (string)($reg['reference_no'] ?? '');
            if ($status === 'cancelled') {
                return [
                    'reference_no' => $ref,
                    'pending_rm' => 0.0,
                    'message' => sprintf('该代表所属报名批次（%s）已取消，无法办理大会签到。', $ref),
                ];
            }
            if ($status === 'verified') {
                continue;
            }
            $ocr = $this->sumReceiptOcr($this->findReceiptsByRegistrationId((int)$reg['id']));
            $pending = $this->computePendingRm($reg, $ocr);
            if ($status === 'pending_payment' || $pending > 0.0) {
                return [
                    'reference_no' => $ref,
                    'pending_rm' => $pending,
                    'message' => sprintf(
                        '签到已拦截：报名批次 %s 尚欠待付 RM %.2f（未完成付款/核实）。允许先提交报名，但须结清款项并经核实后方可办理大会签到！',
                        $ref,
                        $pending
                    ),
                ];
            }
        }
        return null;
    }

    /** @return list<array<string, mixed>> */
    public function listByMember(int $memberId, ?string $memberEmail = null): array
    {
        if ($memberEmail !== null && trim($memberEmail) !== '') {
            $stmt = $this->pdo->prepare(
                'SELECT * FROM convention_registrations
                 WHERE member_id = :mid OR LOWER(contact_email) = LOWER(:email)
                 ORDER BY created_at DESC, id DESC'
            );
            $stmt->execute([':mid' => $memberId, ':email' => trim($memberEmail)]);
        } else {
            $stmt = $this->pdo->prepare(
                'SELECT * FROM convention_registrations WHERE member_id = :mid ORDER BY created_at DESC, id DESC'
            );
            $stmt->execute([':mid' => $memberId]);
        }
        $rows = $stmt->fetchAll();
        foreach ($rows as &$reg) {
            $reg['delegates'] = $this->findDelegatesByRegistrationId((int)$reg['id']);
            $reg['receipts'] = $this->findReceiptsByRegistrationId((int)$reg['id']);
            $ocrTotal = $this->sumReceiptOcr($reg['receipts']);
            $reg['receipt_ocr_total_rm'] = $ocrTotal;
            $reg['pending_payment_rm'] = $this->computePendingRm($reg, $ocrTotal);
            $reg['overpaid_rm'] = $this->computeOverpaidRm($reg, $ocrTotal);
        }
        return $rows;
    }

    /** @return list<array<string, mixed>> */
    public function listActiveDelegatesForDedup(?int $excludeRegId = null): array
    {
        $sql = "SELECT d.id, d.registration_id, d.ic_number, d.normalized_ic, d.name_zh, d.name_en, d.phone,
                       r.reference_no, r.affiliate_name
                FROM convention_delegates d
                INNER JOIN convention_registrations r ON r.id = d.registration_id
                WHERE r.status != 'cancelled'";
        $params = [];
        if ($excludeRegId !== null && $excludeRegId > 0) {
            $sql .= ' AND r.id != :exclude_id';
            $params[':exclude_id'] = $excludeRegId;
        }
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    /** @param list<array<string, mixed>> $delegates */
    private function insertDelegates(int $regId, array $delegates): void
    {
        $pkgMap = [];
        try {
            foreach ($this->pdo->query('SELECT id, code, rate_rm FROM hotel_packages')->fetchAll() as $r) {
                $pkgMap[(string)$r['code']] = ['id' => (int)$r['id'], 'rate' => (float)$r['rate_rm']];
            }
        } catch (Throwable) {
        }
        $posMap = [];
        try {
            foreach ($this->pdo->query('SELECT id, name_zh FROM convention_positions')->fetchAll() as $r) {
                $posMap[(string)$r['name_zh']] = (int)$r['id'];
            }
        } catch (Throwable) {
        }
        $accMap = [];
        try {
            foreach ($this->pdo->query('SELECT id, name_zh FROM accommodation_types')->fetchAll() as $r) {
                $accMap[(string)$r['name_zh']] = (int)$r['id'];
            }
        } catch (Throwable) {
        }
        $actMap = [];
        try {
            foreach ($this->pdo->query('SELECT id, code FROM convention_activities')->fetchAll() as $r) {
                $actMap[(string)$r['code']] = (int)$r['id'];
            }
        } catch (Throwable) {
        }
        $mealMap = [];
        try {
            foreach ($this->pdo->query('SELECT id, code FROM meal_categories')->fetchAll() as $r) {
                $mealMap[(string)$r['code']] = (int)$r['id'];
            }
        } catch (Throwable) {
        }

        $stmt = $this->pdo->prepare(
            'INSERT INTO convention_delegates (
                registration_id, sort_order, name_zh, name_en, gender, id_type, ic_number, normalized_ic, phone, email,
                affiliate_position, convention_position, position_id, accommodation_type, accommodation_type_id,
                hotel_package, roommate_name, hotel_package_id, hotel_rate_snapshot_rm,
                checkin_date, checkout_date, nights,
                arrival_flight, arrival_date, arrival_time,
                departure_flight, departure_date, departure_time,
                activities_json, meals_json, face_descriptor_json
             ) VALUES (
                :rid, :sort, :name_zh, :name_en, :gender, :id_type, :ic, :norm_ic, :phone, :email,
                :aff_pos, :conv_pos, :pos_id, :acc_type, :acc_id,
                :hotel_pkg, :roommate_name, :hotel_pkg_id, :hotel_rate,
                :checkin, :checkout, :nights,
                :arr_fl, :arr_dt, :arr_tm,
                :dep_fl, :dep_dt, :dep_tm,
                :act_json, :meal_json, :face_json
             )'
        );
        $insAct = $this->pdo->prepare(
            'INSERT INTO delegate_activities (delegate_id, activity_id, participating) VALUES (:did, :aid, 1)'
        );
        $insMeal = $this->pdo->prepare(
            'INSERT INTO delegate_meals (delegate_id, meal_category_id, selected_option) VALUES (:did, :mcid, :opt)'
        );

        foreach ($delegates as $d) {
            $pkgCode = RegistrationCatalog::resolveHotelCode(isset($d['hotel_package']) ? (string)$d['hotel_package'] : null);
            $pkgId = $pkgCode !== null && isset($pkgMap[$pkgCode]) ? $pkgMap[$pkgCode]['id'] : null;
            $pkgRate = $pkgCode !== null && isset($pkgMap[$pkgCode]) ? $pkgMap[$pkgCode]['rate'] : 0.0;
            $posId = $posMap[(string)$d['convention_position']] ?? null;
            $accId = $accMap[(string)$d['accommodation_type']] ?? null;

            $stmt->execute([
                ':rid' => $regId,
                ':sort' => $d['sort_order'],
                ':name_zh' => $d['name_zh'],
                ':name_en' => $d['name_en'],
                ':gender' => $d['gender'],
                ':id_type' => $d['id_type'] ?? 'ic',
                ':ic' => $d['ic_number'],
                ':norm_ic' => DuplicateDelegateDetector::normalizeId((string)$d['ic_number']),
                ':phone' => $d['phone'],
                ':email' => !empty($d['email']) ? strtolower(trim((string)$d['email'])) : null,
                ':aff_pos' => $d['affiliate_position'],
                ':conv_pos' => $d['convention_position'],
                ':pos_id' => $posId,
                ':acc_type' => $d['accommodation_type'],
                ':acc_id' => $accId,
                ':hotel_pkg' => $d['hotel_package'],
                ':roommate_name' => !empty($d['roommate_name']) ? trim((string)$d['roommate_name']) : null,
                ':hotel_pkg_id' => $pkgId,
                ':hotel_rate' => $pkgRate,
                ':checkin' => $d['checkin_date'],
                ':checkout' => $d['checkout_date'],
                ':nights' => $d['nights'],
                ':arr_fl' => $d['arrival_flight'] !== '' ? $d['arrival_flight'] : null,
                ':arr_dt' => $d['arrival_date'] !== '' ? $d['arrival_date'] : null,
                ':arr_tm' => $d['arrival_time'] !== '' ? $d['arrival_time'] : null,
                ':dep_fl' => $d['departure_flight'] !== '' ? $d['departure_flight'] : null,
                ':dep_dt' => $d['departure_date'] !== '' ? $d['departure_date'] : null,
                ':dep_tm' => $d['departure_time'] !== '' ? $d['departure_time'] : null,
                ':act_json' => json_encode($d['activities'], JSON_UNESCAPED_UNICODE),
                ':meal_json' => json_encode($d['meals'], JSON_UNESCAPED_UNICODE),
                ':face_json' => !empty($d['face_descriptor']) ? json_encode($d['face_descriptor']) : null,
            ]);
            $delegateId = (int)$this->pdo->lastInsertId();

            if (is_array($d['activities'])) {
                foreach ($d['activities'] as $actCode => $val) {
                    if ($val === '参与' && isset($actMap[$actCode])) {
                        $insAct->execute([':did' => $delegateId, ':aid' => $actMap[$actCode]]);
                    }
                }
            }
            if (is_array($d['meals'])) {
                foreach ($d['meals'] as $mealCode => $opt) {
                    if (is_string($opt) && $opt !== '' && isset($mealMap[$mealCode])) {
                        $insMeal->execute([':did' => $delegateId, ':mcid' => $mealMap[$mealCode], ':opt' => $opt]);
                    }
                }
            }
        }
    }
}
