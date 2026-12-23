<?php
declare(strict_types=1);

namespace Teochew\Controllers;

use RuntimeException;
use Teochew\Auth\MemberSessionAuth;
use Teochew\Auth\SessionAuth;
use Teochew\Domain\ConventionFormValidator;
use Teochew\Domain\DuplicateDelegateDetector;
use Teochew\Domain\EventRsvpValidator;
use Teochew\Domain\RegistrationCatalog;
use Teochew\Http\CsrfGuard;
use Teochew\Http\Request;
use Teochew\Http\Response;
use Teochew\Repositories\AffiliateRepository;
use Teochew\Repositories\EventRsvpRepository;
use Teochew\Repositories\RegistrationRepository;
use Teochew\Repositories\SettingsRepository;
use Teochew\Services\FileStorageService;
use Teochew\Services\GoogleTranslateService;

final class PublicController
{
    public function __construct(
        private readonly AffiliateRepository $affiliateRepo,
        private readonly SettingsRepository $settingsRepo,
        private readonly RegistrationRepository $regRepo,
        private readonly EventRsvpRepository $rsvpRepo,
        private readonly ConventionFormValidator $conventionValidator,
        private readonly EventRsvpValidator $eventRsvpValidator,
        private readonly FileStorageService $storageService,
        private readonly CsrfGuard $csrfGuard,
        private readonly MemberSessionAuth $memberAuth,
        private readonly SessionAuth $adminAuth,
        private readonly DuplicateDelegateDetector $dedupDetector
    ) {
    }

    public function bootstrap(): never
    {
        $allSettings = $this->settingsRepo->all();
        // Auto-sync displayed convention_dates from active schedule activities so newly added dates appear immediately
        $activities = RegistrationCatalog::activities();
        $parsedDates = [];
        foreach ($activities as $act) {
            $label = (string)($act['label'] ?? $act['label_zh'] ?? '');
            if (preg_match('/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/u', $label, $m)) {
                $y = !empty($m[1]) ? (int)$m[1] : 2027;
                $mo = (int)$m[2];
                $d = (int)$m[3];
                if ($mo >= 1 && $mo <= 12 && $d >= 1 && $d <= 31) {
                    $parsedDates[sprintf('%04d-%02d-%02d', $y, $mo, $d)] = ['y' => $y, 'm' => $mo, 'd' => $d];
                }
            }
        }
        if ($parsedDates !== []) {
            ksort($parsedDates);
            $first = reset($parsedDates);
            $last = end($parsedDates);
            $monthsEn = [1 => 'JAN', 2 => 'FEB', 3 => 'MAR', 4 => 'APR', 5 => 'MAY', 6 => 'JUN', 7 => 'JUL', 8 => 'AUG', 9 => 'SEP', 10 => 'OCT', 11 => 'NOV', 12 => 'DEC'];
            if ($first === $last) {
                $allSettings['convention_dates'] = sprintf('%d年%d月%d日', $first['y'], $first['m'], $first['d']);
                $allSettings['convention_dates_en'] = sprintf('%d %s %d', $first['d'], $monthsEn[$first['m']], $first['y']);
            } elseif ($first['y'] === $last['y'] && $first['m'] === $last['m']) {
                $allSettings['convention_dates'] = sprintf('%d年%d月%d日至%d月%d日', $first['y'], $first['m'], $first['d'], $last['m'], $last['d']);
                $allSettings['convention_dates_en'] = sprintf('%d–%d %s %d', $first['d'], $last['d'], $monthsEn[$first['m']], $first['y']);
            } elseif ($first['y'] === $last['y']) {
                $allSettings['convention_dates'] = sprintf('%d年%d月%d日至%d月%d日', $first['y'], $first['m'], $first['d'], $last['m'], $last['d']);
                $allSettings['convention_dates_en'] = sprintf('%d %s – %d %s %d', $first['d'], $monthsEn[$first['m']], $last['d'], $monthsEn[$last['m']], $first['y']);
            } else {
                $allSettings['convention_dates'] = sprintf('%d年%d月%d日至%d年%d月%d日', $first['y'], $first['m'], $first['d'], $last['y'], $last['m'], $last['d']);
                $allSettings['convention_dates_en'] = sprintf('%d %s %d – %d %s %d', $first['d'], $monthsEn[$first['m']], $first['y'], $last['d'], $monthsEn[$last['m']], $last['y']);
            }
        }
        // Never leak private API keys / OAuth secrets to public bootstrap
        unset(
            $allSettings['llm_api_key'],
            $allSettings['google_client_secret'],
            $allSettings['facebook_app_secret']
        );
        Response::json([
            'ok' => true,
            'csrf_token' => $this->csrfGuard->token(),
            'settings' => $allSettings,
            'affiliates' => $this->affiliateRepo->listActive(),
            'catalog' => [
                'convention_positions' => RegistrationCatalog::conventionPositions(),
                'accommodation_types' => RegistrationCatalog::accommodationTypes(),
                'hotel_packages' => array_values(RegistrationCatalog::hotelPackages()),
                'checkin_dates' => RegistrationCatalog::checkinDates(),
                'checkout_dates' => RegistrationCatalog::checkoutDates(),
                'activities' => RegistrationCatalog::activities(),
                'meals' => RegistrationCatalog::meals(),
                'sub_events' => RegistrationCatalog::subEvents(),
                'observer_fee_rm' => RegistrationCatalog::observerFeeRm(),
            ],
        ]);
    }

    public function listAffiliateRoommates(Request $request): never
    {
        $affiliateName = trim((string)$request->query('affiliate_name', ''));
        if ($affiliateName === '') {
            Response::json(['ok' => true, 'roommates' => []]);
        }
        Response::json([
            'ok' => true,
            'roommates' => $this->regRepo->listSameAffiliateRoommates($affiliateName),
        ]);
    }

    public function lookupToken(Request $request): never
    {
        $token = trim((string)$request->query('r', ''));
        if ($token === '') {
            Response::json(['ok' => true, 'mode' => 'new', 'registration' => null, 'affiliate' => null]);
        }

        $registration = $this->regRepo->findByToken($token);
        if ($registration !== null) {
            $admin = $this->adminAuth->currentUser();
            $member = $this->memberAuth->currentMember();
            if ($admin === null) {
                if ($member === null) {
                    Response::error('请先登录属会负责人账号后查看完整批次资料', 401);
                }
                $ownerId = $registration['member_id'] !== null ? (int)$registration['member_id'] : null;
                $mEmail = strtolower(trim((string)($member['email'] ?? '')));
                $mPhone = DuplicateDelegateDetector::normalizePhone((string)($member['phone'] ?? ''));
                $isOwner = ($ownerId !== null && $ownerId === (int)$member['id'])
                    || ($mEmail !== '' && strtolower(trim((string)($registration['contact_email'] ?? ''))) === $mEmail)
                    || ($mPhone !== '' && DuplicateDelegateDetector::normalizePhone((string)($registration['contact_phone'] ?? '')) === $mPhone);
                if (!$isOwner) {
                    Response::error('为保护其他代表隐私，普通代表仅可在个人中心查看及修改本人资料', 403);
                }
            }
            Response::json([
                'ok' => true,
                'mode' => 'edit',
                'registration' => $registration,
                'affiliate' => null,
            ]);
        }

        $affiliate = $this->affiliateRepo->findByInviteToken($token);
        if ($affiliate !== null) {
            Response::json([
                'ok' => true,
                'mode' => 'invite',
                'registration' => null,
                'affiliate' => $affiliate,
            ]);
        }

        Response::error('无效或已过期的报名链接令牌', 404);
    }

    public function listMyRegistrations(): never
    {
        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();
        if ($member === null && $admin === null) {
            Response::error('请先注册或登录所属会馆账号', 401);
        }
        $rows = $member !== null
            ? $this->regRepo->listByMember((int)$member['id'], isset($member['email']) ? (string)$member['email'] : null)
            : $this->regRepo->listAll();
        Response::json([
            'ok' => true,
            'registrations' => $rows,
        ]);
    }

    /**
     * Privacy-scoped single-delegate lookup for logged-in members.
     * Never exposes other delegates in the same bulk registration batch.
     */
    public function getMyDelegation(int $delegateId): never
    {
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        if ($admin === null && $member === null) {
            Response::error('请先登录代表或管理员账号', 401);
        }
        $isAdmin = $admin !== null && in_array((string)($admin['role'] ?? ''), ['superadmin', 'admin'], true);
        $found = $this->findAuthorizedSingleDelegate($delegateId, $member, $isAdmin);
        Response::json([
            'ok' => true,
            'reference_no' => (string)$found['registration']['reference_no'],
            'affiliate_name' => (string)$found['registration']['affiliate_name'],
            'delegate' => $found['delegate'],
        ]);
    }

    /**
     * Privacy-scoped single-delegate update for logged-in members or admins.
     * Updates ONLY this delegate's row and recalculates batch totals without exposing other delegates.
     */
    public function updateMyDelegation(int $delegateId, Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面后重试', 403);
        }
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        if ($admin === null && $member === null) {
            Response::error('请先登录代表或管理员账号', 401);
        }
        $isAdmin = $admin !== null && in_array((string)($admin['role'] ?? ''), ['superadmin', 'admin'], true);
        $found = $this->findAuthorizedSingleDelegate($delegateId, $member, $isAdmin);
        $reg = $found['registration'];
        $targetIdx = $found['index'];
        $incoming = $request->body();

        $allDelegates = is_array($reg['delegates'] ?? null) ? $reg['delegates'] : [];
        $updatedSingle = array_merge($allDelegates[$targetIdx], $incoming);
        // Preserve delegate email binding so user doesn't accidentally lock themselves out if left blank
        if (trim((string)($updatedSingle['email'] ?? '')) === '' && !empty($allDelegates[$targetIdx]['email'])) {
            $updatedSingle['email'] = (string)$allDelegates[$targetIdx]['email'];
        }
        $allDelegates[$targetIdx] = $updatedSingle;

        $batchPayload = [
            'affiliate_id' => $reg['affiliate_id'],
            'affiliate_name' => (string)$reg['affiliate_name'],
            'contact_name_zh' => (string)$reg['contact_name_zh'],
            'contact_name_en' => (string)$reg['contact_name_en'],
            'contact_phone' => (string)$reg['contact_phone'],
            'contact_email' => (string)$reg['contact_email'],
            'remarks' => (string)($reg['remarks'] ?? ''),
            'delegates' => $allDelegates,
        ];
        $validated = $this->conventionValidator->validate($batchPayload);
        if ($this->conventionValidator->hasErrors()) {
            Response::error('请检查并完善必填资料', 422, $this->conventionValidator->errors());
        }
        $existingDelegates = $this->regRepo->listActiveDelegatesForDedup((int)$reg['id']);
        $dupErrors = $this->dedupDetector->detect($validated['delegates'], $existingDelegates);
        if ($dupErrors !== []) {
            Response::error('检测到重复身份证或手机号码，请核对后再保存', 409, $dupErrors);
        }
        $this->regRepo->updateTransactional((int)$reg['id'], $validated, null);
        $reloaded = $this->regRepo->findById((int)$reg['id']);
        $savedDelegates = is_array($reloaded['delegates'] ?? null) ? $reloaded['delegates'] : [];
        $savedSingle = $savedDelegates[$targetIdx] ?? $validated['delegates'][$targetIdx];
        Response::json([
            'ok' => true,
            'message' => '您的个人报名资料已保存更新',
            'delegate' => $savedSingle,
        ]);
    }

    /**
     * @param array<string, mixed>|null $member
     * @return array{registration: array<string, mixed>, delegate: array<string, mixed>, index: int}
     */
    private function findAuthorizedSingleDelegate(int $delegateId, ?array $member, bool $isAdmin = false): array
    {
        $regId = $this->regRepo->findRegistrationIdByDelegateId($delegateId);
        if ($regId === null) {
            Response::error('找不到对应的代表报名记录', 404);
        }
        $reg = $this->regRepo->findById($regId);
        if ($reg === null || (string)($reg['status'] ?? '') === 'cancelled') {
            Response::error('找不到有效的报名批次', 404);
        }
        $delegates = is_array($reg['delegates'] ?? null) ? $reg['delegates'] : [];
        $foundIdx = null;
        foreach ($delegates as $idx => $d) {
            if ((int)($d['id'] ?? 0) === $delegateId) {
                $foundIdx = $idx;
                break;
            }
        }
        if ($foundIdx === null) {
            Response::error('找不到对应的代表资料', 404);
        }
        $target = $delegates[$foundIdx];
        if (!$isAdmin) {
            $mEmail = strtolower(trim((string)($member['email'] ?? '')));
            $mPhone = DuplicateDelegateDetector::normalizePhone((string)($member['phone'] ?? ''));
            $ownerId = $reg['member_id'] !== null ? (int)$reg['member_id'] : null;

            $authorized = ($mEmail !== '' && strtolower(trim((string)($target['email'] ?? ''))) === $mEmail)
                || ($mPhone !== '' && DuplicateDelegateDetector::normalizePhone((string)($target['phone'] ?? '')) === $mPhone)
                || ($ownerId !== null && $member !== null && $ownerId === (int)$member['id'])
                || ($mEmail !== '' && strtolower(trim((string)($reg['contact_email'] ?? ''))) === $mEmail)
                || ($mPhone !== '' && DuplicateDelegateDetector::normalizePhone((string)($reg['contact_phone'] ?? '')) === $mPhone);

            if (!$authorized) {
                Response::error('无权查看或修改其他代表的个人资料', 403);
            }
        }
        return ['registration' => $reg, 'delegate' => $target, 'index' => $foundIdx];
    }

    public function submitConvention(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面后重试', 403);
        }

        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();
        if ($member === null && $admin === null) {
            Response::error('请先注册或登录所属会馆账号后再提交大会报名', 401);
        }

        $settings = $this->settingsRepo->all();
        if (($settings['registration_open'] ?? '1') !== '1') {
            Response::error('大会报名通道已关闭，如需协助请联系秘书处', 403);
        }

        $body = $request->body();
        $validated = $this->conventionValidator->validate($body);
        if ($this->conventionValidator->hasErrors()) {
            Response::error('请检查并完善必填资料', 422, $this->conventionValidator->errors());
        }

        $editToken = trim((string)($body['edit_token'] ?? ''));
        $existing = null;
        if ($editToken !== '') {
            $existing = $this->regRepo->findByToken($editToken);
            if ($existing === null) {
                Response::error('找不到对应的原报名记录，无法更新', 404);
            }
            if ($admin === null) {
                $ownerId = $existing['member_id'] !== null ? (int)$existing['member_id'] : null;
                $memberEmail = strtolower(trim((string)($member['email'] ?? '')));
                $memberPhone = DuplicateDelegateDetector::normalizePhone((string)($member['phone'] ?? ''));
                $sameEmail = $memberEmail !== '' && strtolower(trim((string)$existing['contact_email'])) === $memberEmail;
                $sameContactPhone = $memberPhone !== '' && DuplicateDelegateDetector::normalizePhone((string)($existing['contact_phone'] ?? '')) === $memberPhone;
                $matchedDelegatePhone = false;
                $matchedDelegateEmail = false;
                if (is_array($existing['delegates'] ?? null)) {
                    foreach ($existing['delegates'] as $d) {
                        if ($memberPhone !== '' && DuplicateDelegateDetector::normalizePhone((string)($d['phone'] ?? '')) === $memberPhone) {
                            $matchedDelegatePhone = true;
                        }
                        if ($memberEmail !== '' && strtolower(trim((string)($d['email'] ?? ''))) === $memberEmail) {
                            $matchedDelegateEmail = true;
                        }
                    }
                }
                $isAuthorizedRep = ($ownerId !== null && $ownerId === (int)$member['id'])
                    || $sameEmail
                    || $sameContactPhone
                    || $matchedDelegatePhone
                    || $matchedDelegateEmail;
                if (!$isAuthorizedRep) {
                    Response::error('无权修改其他属会账号提交的报名批次', 403);
                }
            }
        } elseif ($admin === null && $member !== null) {
            if ((string)($member['rep_status'] ?? 'none') !== 'approved') {
                Response::error('您的属会批量报名负责人资格尚未获管理员批准，请先在代表中心提交申请', 403);
            }
        }

        // Anti-duplicate algorithm: check both within-batch and cross-batch active delegates
        $excludeId = $existing !== null ? (int)$existing['id'] : null;
        $existingDelegates = $this->regRepo->listActiveDelegatesForDedup($excludeId);
        $dupErrors = $this->dedupDetector->detect($validated['delegates'], $existingDelegates);
        if ($dupErrors !== []) {
            Response::error('检测到重复报名代表，系统已拦截以防重复提交', 409, $dupErrors);
        }

        // Handle multiple append-only receipts (receipts[] + legacy single receipt) with OCR metadata
        $rawFiles = [];
        if (isset($_FILES['receipts']) && is_array($_FILES['receipts']['name'] ?? null)) {
            $count = count($_FILES['receipts']['name']);
            for ($i = 0; $i < $count; $i++) {
                $err = (int)($_FILES['receipts']['error'][$i] ?? UPLOAD_ERR_NO_FILE);
                if ($err === UPLOAD_ERR_NO_FILE) {
                    continue;
                }
                $rawFiles[] = [
                    'name' => $_FILES['receipts']['name'][$i] ?? '',
                    'type' => $_FILES['receipts']['type'][$i] ?? '',
                    'tmp_name' => $_FILES['receipts']['tmp_name'][$i] ?? '',
                    'error' => $err,
                    'size' => (int)($_FILES['receipts']['size'][$i] ?? 0),
                ];
            }
        }
        $legacySingle = $request->file('receipt');
        if ($legacySingle !== null && (int)($legacySingle['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            $rawFiles[] = $legacySingle;
        }

        $ocrMetaList = is_array($body['receipt_ocr_meta'] ?? null) ? $body['receipt_ocr_meta'] : [];
        $storedReceipts = [];
        try {
            foreach ($rawFiles as $idx => $fileItem) {
                $meta = $this->storageService->storeReceipt($fileItem);
                if ($meta !== null) {
                    $ocrInfo = is_array($ocrMetaList[$idx] ?? null) ? $ocrMetaList[$idx] : [];
                    $amt = isset($ocrInfo['amount_rm']) && is_numeric($ocrInfo['amount_rm'])
                        ? (float)$ocrInfo['amount_rm']
                        : null;
                    $meta['ocr_amount_rm'] = ($amt !== null && $amt > 0) ? round($amt, 2) : null;
                    $meta['ocr_raw_text'] = trim((string)($ocrInfo['raw_text'] ?? ''));
                    $storedReceipts[] = $meta;
                }
            }
        } catch (RuntimeException $e) {
            Response::error($e->getMessage(), 422, ['receipt' => $e->getMessage()]);
        }

        $latestReceiptMeta = $storedReceipts !== [] ? $storedReceipts[count($storedReceipts) - 1] : null;
        $memberId = $member !== null ? (int)$member['id'] : null;

        if ($existing !== null) {
            $this->regRepo->updateTransactional((int)$existing['id'], $validated, $latestReceiptMeta);
            $this->regRepo->appendReceipts((int)$existing['id'], $storedReceipts, $memberId);
            $saved = $this->regRepo->findById((int)$existing['id']) ?? [];
            Response::json([
                'ok' => true,
                'mode' => 'updated',
                'message' => '报名资料已成功更新',
                'registration' => $saved,
                'edit_url' => '/register.php?r=' . $saved['edit_token'],
            ]);
        }

        $created = $this->regRepo->createTransactional($validated, $latestReceiptMeta, $memberId);
        $this->regRepo->appendReceipts((int)$created['id'], $storedReceipts, $memberId);
        $saved = $this->regRepo->findById((int)$created['id']) ?? $created;
        Response::json([
            'ok' => true,
            'mode' => 'created',
            'message' => '大会报名已成功提交',
            'registration' => $saved,
            'edit_url' => '/register.php?r=' . $saved['edit_token'],
        ], 201);
    }

    public function submitEventRsvp(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面后重试', 403);
        }

        $validated = $this->eventRsvpValidator->validate($request->body());
        if ($this->eventRsvpValidator->hasErrors()) {
            Response::error('请检查并完善必填资料', 422, $this->eventRsvpValidator->errors());
        }

        $saved = $this->rsvpRepo->create($validated);
        Response::json([
            'ok' => true,
            'message' => '活动回执已成功提交',
            'rsvp' => $saved,
        ], 201);
    }

    public function submitEventRsvpBatch(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面后重试', 403);
        }

        $eventCode = trim((string)$request->input('event_code', ''));
        $rawGuests = $request->input('guests', []);
        if (!is_array($rawGuests) || count($rawGuests) === 0) {
            Response::error('请至少填写一位报名嘉宾资料', 422, ['guests' => '请至少填写一位报名嘉宾资料']);
        }
        if (count($rawGuests) > 200) {
            Response::error('单次批量提交最多支持 200 位嘉宾', 422);
        }

        $validatedList = [];
        $allErrors = [];
        foreach ($rawGuests as $idx => $guest) {
            if (!is_array($guest)) {
                $allErrors["guests.{$idx}"] = '嘉宾资料格式无效';
                continue;
            }
            $guest['event_code'] = $eventCode;
            $clean = $this->eventRsvpValidator->validate($guest);
            if ($this->eventRsvpValidator->hasErrors()) {
                $num = $idx + 1;
                foreach ($this->eventRsvpValidator->errors() as $k => $msg) {
                    $allErrors["guests.{$idx}.{$k}"] = "第 {$num} 位：{$msg}";
                }
            } else {
                $validatedList[] = $clean;
            }
        }

        if ($allErrors !== []) {
            Response::error('请检查并完善批量名单中的必填资料', 422, $allErrors);
        }

        $savedList = $this->rsvpRepo->createBatchTransactional($validatedList);
        $totalHeadcount = 0;
        foreach ($savedList as $row) {
            if ((int)$row['attending'] === 1) {
                $totalHeadcount += (int)$row['attendee_count'];
            }
        }

        Response::json([
            'ok' => true,
            'message' => sprintf('已成功批量提交 %d 份活动回执', count($savedList)),
            'rsvps' => $savedList,
            'total_count' => count($savedList),
            'total_attending_headcount' => $totalHeadcount,
        ], 201);
    }

    public function serveMemberReceiptFile(int $receiptId, Request $request): never
    {
        $rc = $this->regRepo->findReceiptById($receiptId);
        if ($rc === null || empty($rc['stored_name'])) {
            Response::error('找不到该汇款单据', 404);
        }
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        $token = trim((string)($request->query('token') ?? ''));

        $allowed = false;
        if ($admin !== null) {
            $allowed = true;
        } elseif ($token !== '' && hash_equals((string)($rc['edit_token'] ?? ''), $token)) {
            $allowed = true;
        } elseif ($member !== null) {
            $regMemberId = $rc['reg_member_id'] !== null ? (int)$rc['reg_member_id'] : null;
            $sameEmail = strtolower(trim((string)($rc['reg_contact_email'] ?? ''))) === strtolower(trim((string)$member['email']));
            if (($regMemberId !== null && $regMemberId === (int)$member['id']) || $sameEmail) {
                $allowed = true;
            }
        }
        if (!$allowed) {
            Response::error('无权预览此汇款单据', 403);
        }

        $path = $this->storageService->resolvePath((string)$rc['stored_name']);
        if ($path === null) {
            Response::error('汇款单据文件不存在', 404);
        }
        Response::fileDownload(
            $path,
            (string)($rc['original_name'] ?: $rc['stored_name']),
            (string)($rc['mime_type'] ?: 'application/octet-stream')
        );
    }

    public function translate(Request $request): never
    {
        $body = $request->json();
        $target = trim((string)($body['target'] ?? 'en'));
        $texts = $body['texts'] ?? [];
        if (!is_array($texts) || $texts === []) {
            $single = trim((string)($body['text'] ?? ''));
            if ($single !== '') {
                $texts = [$single];
            }
        }

        if (!is_array($texts) || $texts === []) {
            Response::json(['ok' => true, 'target' => $target, 'translations' => new \stdClass()]);
        }

        $service = new GoogleTranslateService();
        $translations = $service->translateBatch(array_values($texts), $target);
        Response::json([
            'ok' => true,
            'target' => $target,
            'translations' => $translations,
        ]);
    }
}
