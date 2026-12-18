<?php
declare(strict_types=1);

namespace Teochew\Controllers;

use InvalidArgumentException;
use RuntimeException;
use Teochew\Auth\MemberSessionAuth;
use Teochew\Auth\SessionAuth;
use Teochew\Config\AppConfig;
use Teochew\Http\CsrfGuard;
use Teochew\Http\Request;
use Teochew\Http\Response;
use Teochew\Repositories\AdminUserRepository;
use Teochew\Repositories\PortalRepository;
use Teochew\Repositories\RegistrationRepository;
use Teochew\Services\FaceRecognitionService;
use Teochew\Services\OAuthService;
use Teochew\Services\RagChatService;

final class PortalController
{
    public function __construct(
        private readonly AppConfig $config,
        private readonly MemberSessionAuth $memberAuth,
        private readonly SessionAuth $adminAuth,
        private readonly CsrfGuard $csrfGuard,
        private readonly PortalRepository $portalRepo,
        private readonly AdminUserRepository $adminRepo,
        private readonly FaceRecognitionService $faceService,
        private readonly RagChatService $ragService,
        private readonly OAuthService $oauthService,
        private readonly RegistrationRepository $regRepo
    ) {
    }

    private function requireCsrf(Request $request): void
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面后重试', 403);
        }
    }

    /** @param array<string, mixed> $member
     *  @return array{member: array<string, mixed>, matched_delegations: list<array<string, mixed>>, face_descriptor_json: ?string} */
    private function syncMatchedDelegationForMember(array $member): array
    {
        $matchRes = $this->portalRepo->findMatchedBulkDelegations(
            (string)$member['email'],
            (string)($member['phone'] ?? ''),
            (int)$member['id']
        );
        $matchedDelegations = $matchRes['delegations'];
        $didUpdate = false;
        if (empty($member['onboarding_completed']) && $matchedDelegations !== []) {
            $firstMatch = $matchedDelegations[0];
            $autoAff = trim((string)($firstMatch['affiliate_name'] ?? ''));
            $autoPhone = trim((string)($member['phone'] ?? '')) !== ''
                ? trim((string)$member['phone'])
                : trim((string)($firstMatch['delegate_phone'] ?? ''));
            if ($autoAff !== '') {
                $this->portalRepo->updateMemberOnboarding((int)$member['id'], $autoAff, $autoPhone);
                $didUpdate = true;
            }
        }
        // When matched to a specific individual delegate record, sync their official registered name
        if (count($matchedDelegations) === 1) {
            $del = $matchedDelegations[0];
            $regNameZh = trim((string)($del['name_zh'] ?? ''));
            $regNameEn = trim((string)($del['name_en'] ?? ''));
            $targetDisplay = $regNameZh !== '' ? $regNameZh : $regNameEn;
            if ($targetDisplay !== '' && $targetDisplay !== trim((string)($member['display_name'] ?? ''))) {
                $this->portalRepo->syncMemberRegisteredName((int)$member['id'], $regNameZh, $regNameEn);
                $didUpdate = true;
            }
        }
        if ($didUpdate) {
            $refreshed = $this->memberAuth->currentMember();
            if ($refreshed !== null) {
                $member = $refreshed;
            }
        }
        return [
            'member' => $member,
            'matched_delegations' => $matchedDelegations,
            'face_descriptor_json' => $matchRes['face_descriptor_json'],
        ];
    }

    public function memberMe(): never
    {
        $member = $this->memberAuth->currentMember();
        $faceEnrolled = false;
        $attendance = [];
        $matchedDelegations = [];
        if ($member !== null) {
            $faceRow = $this->portalRepo->findFaceEnrollment((int)$member['id']);
            $faceEnrolled = $faceRow !== null;
            $attendance = $this->portalRepo->listAttendanceLogs((int)$member['id']);
            $synced = $this->syncMatchedDelegationForMember($member);
            $member = $synced['member'];
            $matchedDelegations = $synced['matched_delegations'];
            if (!$faceEnrolled && $synced['face_descriptor_json'] !== null) {
                $faceEnrolled = true;
            }
        }
        Response::json([
            'ok' => true,
            'authenticated' => $member !== null,
            'member' => $member,
            'face_enrolled' => $faceEnrolled,
            'attendance_logs' => $attendance,
            'matched_delegations' => $matchedDelegations,
            'csrf_token' => $this->csrfGuard->token(),
        ]);
    }

    public function updateMemberProfile(Request $request): never
    {
        $this->requireCsrf($request);
        $member = $this->memberAuth->currentMember();
        if ($member === null) {
            Response::error('请先登录会员账号', 401);
        }
        $affiliate = trim((string)$request->input('affiliate_name', ''));
        $phone = trim((string)$request->input('phone', (string)($member['phone'] ?? '')));
        if ($affiliate === '') {
            Response::error('请选择或填写您所属的会馆名称', 422);
        }
        $this->portalRepo->updateMemberOnboarding((int)$member['id'], $affiliate, $phone);
        $updated = $this->memberAuth->currentMember();
        $matchRes = $this->portalRepo->findMatchedBulkDelegations(
            (string)($updated['email'] ?? ''),
            (string)($updated['phone'] ?? '')
        );
        Response::json([
            'ok' => true,
            'member' => $updated,
            'matched_delegations' => $matchRes['delegations'],
            'csrf_token' => $this->csrfGuard->token(),
        ]);
    }

    public function memberRegister(Request $request): never
    {
        $this->requireCsrf($request);
        $email = strtolower(trim((string)$request->input('email', '')));
        $name = trim((string)$request->input('display_name', ''));
        $nameEn = trim((string)$request->input('name_en', ''));
        $phone = trim((string)$request->input('phone', ''));
        $affiliate = trim((string)$request->input('affiliate_name', ''));
        $password = (string)$request->input('password', '');

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('请填写有效的电邮地址', 422);
        }
        if ($name === '') {
            Response::error('请填写中文姓名', 422);
        }
        if (strlen($password) < 8) {
            Response::error('密码长度须至少 8 位字符', 422);
        }
        if ($this->portalRepo->findMemberByEmail($email) !== null) {
            Response::error('该电邮已注册会员账号，请直接登录', 409);
        }

        $applyAsRep = !empty($request->input('apply_as_rep', false));
        $repNotes = trim((string)$request->input('rep_notes', ''));
        if ($applyAsRep && $affiliate === '') {
            Response::error('申请属会负责人时请选择所属会馆名称', 422);
        }
        if (!$applyAsRep) {
            $matchCheck = $this->portalRepo->findMatchedBulkDelegations($email, $phone);
            if ($matchCheck['delegations'] === []) {
                Response::error(
                    '此电邮或手机号尚未在属会大会报名名单中，暂不可注册普通代表账号。请先联系所属会馆负责人为您填报，或勾选「申请成为属会报名负责人」提交管理员审核。',
                    403
                );
            }
        }

        $id = $this->portalRepo->createMember([
            'email' => $email,
            'display_name' => $name,
            'name_en' => $nameEn,
            'phone' => $phone,
            'affiliate_name' => $affiliate,
            'password' => $password,
        ]);
        if ($applyAsRep && $affiliate !== '') {
            $this->portalRepo->submitRepresentativeRequest($id, $affiliate, $repNotes);
        }
        $member = $this->memberAuth->loginById($id);
        if ($member !== null) {
            $synced = $this->syncMatchedDelegationForMember($member);
            $member = $synced['member'];
        }
        Response::json([
            'ok' => true,
            'member' => $member,
            'csrf_token' => $this->csrfGuard->token(),
        ], 201);
    }

    public function memberLogin(Request $request): never
    {
        $this->requireCsrf($request);
        $email = trim((string)$request->input('email', ''));
        $password = (string)$request->input('password', '');
        if ($email === '' || $password === '') {
            Response::error('请输入电邮与密码', 422);
        }
        $member = $this->memberAuth->attemptLogin($email, $password);
        if ($member === null) {
            Response::error('会员电邮或密码不正确', 401);
        }
        $synced = $this->syncMatchedDelegationForMember($member);
        $member = $synced['member'];
        Response::json([
            'ok' => true,
            'member' => $member,
            'face_enrolled' => ($this->portalRepo->findFaceEnrollment((int)$member['id']) !== null) || ($synced['face_descriptor_json'] !== null),
            'attendance_logs' => $this->portalRepo->listAttendanceLogs((int)$member['id']),
            'matched_delegations' => $synced['matched_delegations'],
            'csrf_token' => $this->csrfGuard->token(),
        ]);
    }

    public function memberLogout(Request $request): never
    {
        $this->requireCsrf($request);
        $member = $this->memberAuth->currentMember();
        if ($member !== null) {
            $this->portalRepo->clearActorChatHistory('member', (int)$member['id']);
        }
        unset($_SESSION['guest_chat_ns']);
        $this->memberAuth->logout();
        Response::json(['ok' => true]);
    }

    public function oauthProviders(): never
    {
        Response::json([
            'ok' => true,
            'google' => [
                'enabled' => $this->oauthService->isConfigured('google'),
                'callback_url' => $this->oauthService->callbackUrl('google'),
            ],
            'facebook' => [
                'enabled' => $this->oauthService->isConfigured('facebook'),
                'callback_url' => $this->oauthService->callbackUrl('facebook'),
            ],
        ]);
    }

    public function oauthStart(string $provider): never
    {
        if (!in_array($provider, ['google', 'facebook'], true)) {
            Response::error('Unsupported OAuth provider', 404);
        }
        if (!$this->oauthService->isConfigured($provider)) {
            $envHint = $provider === 'google'
                ? 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET'
                : 'FACEBOOK_APP_ID / FACEBOOK_APP_SECRET';
            Response::error("尚未在系统设置或 .env 配置 {$envHint}，暂无法跳转第三方登录。", 503);
        }

        // Canonicalize host (e.g. localhost -> 127.0.0.1) BEFORE writing session state so callback shares cookie
        $base = rtrim($this->config->get('APP_URL', 'http://127.0.0.1:3240'), '/');
        $parsedBase = parse_url($base);
        $expectedHost = ($parsedBase['host'] ?? '') . (isset($parsedBase['port']) ? ':' . $parsedBase['port'] : '');
        $currentHost = strtolower(trim((string)($_SERVER['HTTP_HOST'] ?? '')));
        if ($expectedHost !== '' && $currentHost !== '' && strtolower($expectedHost) !== $currentHost) {
            header("Location: {$base}/api/member/oauth/{$provider}", true, 302);
            exit;
        }

        $this->memberAuth->startSession();
        $state = bin2hex(random_bytes(16));
        $_SESSION['_teochew_oauth_state_' . $provider] = $state;
        $url = $this->oauthService->authorizationUrl($provider, $state);
        header('Location: ' . $url, true, 302);
        exit;
    }

    public function oauthCallback(string $provider, Request $request): never
    {
        if (!in_array($provider, ['google', 'facebook'], true)) {
            Response::error('Unsupported OAuth provider', 404);
        }
        if (trim((string)$request->query('error', '')) !== '') {
            header('Location: /login?oauth_error=cancelled', true, 302);
            exit;
        }
        $this->memberAuth->startSession();
        $expectedState = (string)($_SESSION['_teochew_oauth_state_' . $provider] ?? '');
        unset($_SESSION['_teochew_oauth_state_' . $provider]);
        $state = trim((string)$request->query('state', ''));
        $code = trim((string)$request->query('code', ''));

        if ($expectedState === '' || !hash_equals($expectedState, $state) || $code === '') {
            header('Location: /login?oauth_error=invalid_state', true, 302);
            exit;
        }

        try {
            $profile = $this->oauthService->exchangeCodeForProfile($provider, $code);
            // Check if verified email belongs to an Admin / Superadmin / Attendance Officer first
            $staffAccount = $this->adminRepo->findByEmail($profile['email']);
            if ($staffAccount !== null && (int)$staffAccount['is_active'] === 1) {
                $this->memberAuth->logout();
                $loggedStaff = $this->adminAuth->loginById((int)$staffAccount['id']);
                $dest = ($loggedStaff !== null && $loggedStaff['role'] === 'attendance_officer')
                    ? '/attendance'
                    : '/admin';
                header('Location: ' . $dest, true, 302);
                exit;
            }

            $this->adminAuth->logout();
            $memberId = $this->portalRepo->findOrCreateOAuthMember(
                $profile['provider'],
                $profile['provider_id'],
                $profile['email'],
                $profile['name']
            );
            $this->memberAuth->loginById($memberId);
            header('Location: /portal', true, 302);
            exit;
        } catch (\Throwable $e) {
            error_log('[Teochew2027 OAuth] ' . $e->getMessage());
            header('Location: /login?oauth_error=exchange_failed', true, 302);
            exit;
        }
    }

    public function listBooths(Request $request): never
    {
        $cat = $request->query('category');
        Response::json([
            'ok' => true,
            'booths' => $this->portalRepo->listBooths(is_string($cat) ? $cat : null),
        ]);
    }

    public function uploadImageRecommendation(Request $request): never
    {
        $this->requireCsrf($request);
        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();
        if ($member === null && $admin === null) {
            Response::error('请先登录会员或管理员账号后再上传图片进行 ONNX 推荐', 401);
        }

        $file = $request->file('image');
        if ($file === null || (int)($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            Response::error('请上传有效的图片文件（JPG/PNG/WebP）', 422);
        }

        $size = (int)($file['size'] ?? 0);
        if ($size <= 0 || $size > 8 * 1024 * 1024) {
            Response::error('图片大小须在 8MB 以内', 422);
        }

        $tmp = (string)($file['tmp_name'] ?? '');
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string)$finfo->file($tmp);
        $extMap = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
        if (!isset($extMap[$mime])) {
            Response::error('仅支持 JPG、PNG 或 WebP 图片格式', 422);
        }

        $galleryDir = $this->config->uploadDir() . DIRECTORY_SEPARATOR . 'gallery';
        if (!is_dir($galleryDir) && !mkdir($galleryDir, 0750, true) && !is_dir($galleryDir)) {
            throw new RuntimeException('无法创建图库存储目录');
        }
        $storedName = 'img_' . date('Ymd_His') . '_' . bin2hex(random_bytes(6)) . '.' . $extMap[$mime];
        $dest = $galleryDir . DIRECTORY_SEPARATOR . $storedName;
        $ok = is_uploaded_file($tmp) ? move_uploaded_file($tmp, $dest) : copy($tmp, $dest);
        if (!$ok) {
            Response::error('保存上传图片失败', 500);
        }

        $body = $request->body();
        $scores = is_array($body['scores'] ?? null) ? $body['scores'] : [];
        $topCategory = trim((string)($body['top_category'] ?? 'tea_heritage'));
        $allowedCats = ['tea_heritage', 'culinary', 'tech_ai', 'business_trade', 'arts_opera', 'tourism_walk'];
        if (!in_array($topCategory, $allowedCats, true)) {
            $topCategory = 'tea_heritage';
        }
        $confidence = max(0.0, min(1.0, (float)($body['confidence'] ?? 0.5)));

        // Pick top-2 categories from ONNX score map to recommend matching booths
        arsort($scores);
        $topCats = array_values(array_filter(
            array_slice(array_keys($scores), 0, 2),
            static fn(string $c): bool => in_array($c, $allowedCats, true)
        ));
        if ($topCats === []) {
            $topCats = [$topCategory];
        }
        $recommendedBooths = $this->portalRepo->listBoothsByCategories($topCats);

        $id = $this->portalRepo->saveImageRecommendation([
            'member_id' => $member !== null ? (int)$member['id'] : null,
            'admin_id' => $admin !== null ? (int)$admin['id'] : null,
            'original_filename' => basename((string)($file['name'] ?? $storedName)),
            'stored_filename' => $storedName,
            'mime_type' => $mime,
            'top_category' => $topCategory,
            'confidence' => round($confidence, 4),
            'scores' => $scores,
            'recommended_booths' => $recommendedBooths,
        ]);

        Response::json([
            'ok' => true,
            'id' => $id,
            'top_category' => $topCategory,
            'confidence' => round($confidence, 4),
            'scores' => $scores,
            'recommended_booths' => $recommendedBooths,
        ], 201);
    }

    public function listImageRecommendations(): never
    {
        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();
        if ($member === null && $admin === null) {
            Response::error('请先登录', 401);
        }
        $items = $admin !== null
            ? $this->portalRepo->listImageRecommendations(null, 20)
            : $this->portalRepo->listImageRecommendations((int)$member['id'], 12);
        Response::json(['ok' => true, 'items' => $items]);
    }

    public function enrollFace(Request $request): never
    {
        $this->requireCsrf($request);
        $member = $this->memberAuth->currentMember();
        if ($member === null) {
            Response::error('请先登录会员账号后再录入人脸特征', 401);
        }
        $rawDesc = $request->input('descriptor', []);
        if (!is_array($rawDesc)) {
            Response::error('人脸特征数据格式无效', 422);
        }
        $faceCount = $request->input('face_count', 1);
        if (is_numeric($faceCount) && (int)$faceCount !== 1) {
            Response::error('人脸录入仅允许包含 1 张清晰单人正面人脸，请重新拍摄或上传', 422);
        }
        try {
            $normalized = $this->faceService->normalizeDescriptor($rawDesc);
        } catch (InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422);
        }

        // Server-side self-verification check when uploaded portrait is paired with live camera capture
        $rawLive = $request->input('live_descriptor');
        $rawUploaded = $request->input('uploaded_descriptor');
        if (is_array($rawLive) && is_array($rawUploaded)) {
            try {
                $liveNorm = $this->faceService->normalizeDescriptor($rawLive);
                $upNorm = $this->faceService->normalizeDescriptor($rawUploaded);
            } catch (InvalidArgumentException $e) {
                Response::error($e->getMessage(), 422);
            }
            $selfSim = $this->faceService->cosineSimilarity($liveNorm, $upNorm);
            if ($selfSim < 0.91) {
                Response::error(
                    sprintf('本人活体核验未通过（相似度 %.1f%%，需达到 91%%）：上传照片与实时镜头人像不一致', $selfSim * 100),
                    422
                );
            }
        }

        // Cross-identity anti-spoofing guard: block enrolling a face already belonging to another member
        $myId = (int)$member['id'];
        $dupThreshold = $this->faceService->matchThresholdForDim(count($normalized), 'checkin');
        foreach ($this->portalRepo->listAllFaceEnrollments() as $existing) {
            if ((int)$existing['member_id'] === $myId) {
                continue;
            }
            $otherVec = json_decode((string)$existing['descriptor_json'], true);
            if (!is_array($otherVec) || count($otherVec) !== count($normalized)) {
                continue;
            }
            $sim = $this->faceService->cosineSimilarity($normalized, $otherVec);
            if ($sim >= $dupThreshold) {
                Response::error('人脸核验拦截：该人像与系统内已录入的其他会员高度重合，禁止冒用他人照片录入', 409);
            }
        }

        $this->portalRepo->upsertFaceEnrollment($myId, $normalized);
        Response::json([
            'ok' => true,
            'message' => '人脸特征录入成功，可用于各场次人脸识别签到',
            'member_code' => $member['member_code'],
        ]);
    }

    public function faceCheckIn(Request $request): never
    {
        $this->requireCsrf($request);
        $admin = $this->adminAuth->currentUser();
        if (
            $admin === null ||
            !in_array($admin['role'], ['superadmin', 'admin', 'attendance_officer'], true)
        ) {
            Response::error('人脸识别签到仅限“签到专员 (Attendance Officer)”或管理员操作', 403);
        }

        $sessionName = trim((string)$request->input('session_name', '8月16日 11:30 A.M. 联合开幕典礼'));
        if ($sessionName === '') {
            $sessionName = '8月16日 11:30 A.M. 联合开幕典礼';
        }
        $rawDesc = $request->input('descriptor', []);
        if (!is_array($rawDesc)) {
            Response::error('人脸特征数据格式无效', 422);
        }
        try {
            $liveVec = $this->faceService->normalizeDescriptor($rawDesc);
        } catch (InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422);
        }

        // Match against ALL enrolled members AND delegates who submitted facial photos at registration
        $candidates = [];
        foreach ($this->portalRepo->listAllFaceEnrollments() as $m) {
            $candidates[] = [
                'member_id' => (int)$m['member_id'],
                'delegate_id' => null,
                'descriptor_json' => (string)$m['descriptor_json'],
                'code' => (string)$m['member_code'],
                'name' => (string)$m['display_name'],
                'affiliate' => (string)($m['affiliate_name'] ?? ''),
            ];
        }
        foreach ($this->portalRepo->listAllDelegateFaceEnrollments() as $d) {
            $candidates[] = [
                'member_id' => null,
                'delegate_id' => (int)$d['delegate_id'],
                'descriptor_json' => (string)$d['descriptor_json'],
                'code' => (string)$d['member_code'],
                'name' => (string)$d['display_name'],
                'affiliate' => (string)($d['affiliate_name'] ?? ''),
            ];
        }

        if ($candidates === []) {
            Response::error('系统暂无已录入人脸特征的会员或代表，请先让代表在报名表或个人中心录入人脸', 422);
        }

        $matchRes = $this->faceService->matchBestCandidate($liveVec, $candidates);
        $bestMatch = $matchRes['best'];
        $bestScore = $matchRes['best_score'];
        $threshold = $matchRes['threshold'];

        if (!$matchRes['matched'] || $bestMatch === null) {
            if ($matchRes['reason'] === 'ambiguous_match') {
                Response::error(
                    sprintf(
                        '人脸识别存在近似匹配冲突（最高 %.1f%% / 次高 %.1f%%），请摘除反光眼镜、调整光线并正对镜头重试，或使用二维码签到',
                        $bestScore * 100,
                        $matchRes['second_score'] * 100
                    ),
                    401
                );
            }
            Response::error(
                sprintf('人脸核验未通过（最高相似度 %.1f%%，需达到 %.0f%%），请调整光线正对镜头重试', max(0, $bestScore) * 100, $threshold * 100),
                401
            );
        }

        // Enforce payment gate: unpaid/pending_payment registrations cannot attend
        $memberEmail = null;
        if ($bestMatch['member_id'] !== null) {
            $mRow = $this->portalRepo->findMemberById((int)$bestMatch['member_id']);
            $memberEmail = is_array($mRow) ? (string)($mRow['email'] ?? '') : null;
        }
        $paymentBlock = $this->regRepo->checkAttendancePaymentBlock(
            $bestMatch['member_id'],
            $bestMatch['delegate_id'],
            $memberEmail
        );
        if ($paymentBlock !== null) {
            Response::error($paymentBlock['message'], 403);
        }

        $log = $this->portalRepo->recordAttendanceUnified(
            $bestMatch['member_id'],
            $bestMatch['delegate_id'],
            $bestMatch['name'],
            $bestMatch['code'],
            $bestMatch['affiliate'],
            $sessionName,
            'face_recognition',
            $bestScore
        );
        Response::json([
            'ok' => true,
            'message' => sprintf(
                '人脸识别签到成功：%s（%s · 相似度 %.1f%%）',
                $bestMatch['name'],
                $bestMatch['code'],
                $bestScore * 100
            ),
            'similarity' => $bestScore,
            'matched_person' => [
                'name' => $bestMatch['name'],
                'code' => $bestMatch['code'],
                'affiliate' => $bestMatch['affiliate'],
            ],
            'attendance' => $log,
        ]);
    }

    public function listAttendance(): never
    {
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        if ($admin !== null) {
            Response::json(['ok' => true, 'logs' => $this->portalRepo->listAttendanceLogs(null)]);
        }
        if ($member !== null) {
            Response::json(['ok' => true, 'logs' => $this->portalRepo->listAttendanceLogs((int)$member['id'])]);
        }
        Response::error('请先登录', 401);
    }

    public function kioskSummary(): never
    {
        $admin = $this->adminAuth->currentUser();
        if ($admin === null || !in_array($admin['role'], ['superadmin', 'admin', 'attendance_officer'], true)) {
            Response::error('仅限签到专员或管理员访问', 403);
        }
        Response::json(['ok' => true] + $this->portalRepo->kioskSummary());
    }

    public function officerEnrollFace(Request $request): never
    {
        $this->requireCsrf($request);
        $admin = $this->adminAuth->currentUser();
        if ($admin === null || !in_array($admin['role'], ['superadmin', 'admin', 'attendance_officer'], true)) {
            Response::error('仅限签到专员或管理员执行现场补录', 403);
        }
        $targetType = trim((string)$request->input('target_type', 'member'));
        $targetId = (int)$request->input('target_id', 0);
        $rawDesc = $request->input('descriptor', []);
        if ($targetId <= 0 || !is_array($rawDesc)) {
            Response::error('请选择要录入人脸的会员或代表', 422);
        }
        try {
            $normalized = $this->faceService->normalizeDescriptor($rawDesc);
        } catch (InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422);
        }
        if ($targetType === 'delegate') {
            $this->portalRepo->upsertDelegateFaceEnrollment($targetId, $normalized);
        } else {
            $this->portalRepo->upsertFaceEnrollment($targetId, $normalized);
        }
        Response::json([
            'ok' => true,
            'message' => '现场人脸特征补录成功，现可立即刷脸签到',
            'summary' => $this->portalRepo->kioskSummary(),
        ]);
    }

    public function qrCheckIn(Request $request): never
    {
        $this->requireCsrf($request);
        $admin = $this->adminAuth->currentUser();
        if ($admin === null || !in_array($admin['role'], ['superadmin', 'admin', 'attendance_officer'], true)) {
            Response::error('仅限签到专员或管理员操作扫码签到', 403);
        }
        $code = trim((string)$request->input('qr_payload', ''));
        $sessionName = trim((string)$request->input('session_name', '8月16日 11:30 A.M. 联合开幕典礼'));
        $member = $this->portalRepo->findMemberByCodeOrToken($code);
        if ($member === null) {
            Response::error('未找到匹配的会员编号或二维码凭证', 404);
        }
        $paymentBlock = $this->regRepo->checkAttendancePaymentBlock(
            (int)$member['id'],
            null,
            (string)($member['email'] ?? '')
        );
        if ($paymentBlock !== null) {
            Response::error($paymentBlock['message'], 403);
        }
        $log = $this->portalRepo->recordAttendanceUnified(
            (int)$member['id'],
            null,
            (string)$member['display_name'],
            (string)$member['member_code'],
            (string)($member['affiliate_name'] ?? ''),
            $sessionName,
            'qr_scan',
            null
        );
        Response::json([
            'ok' => true,
            'message' => sprintf('二维码核验签到成功：%s（%s）', $member['display_name'], $member['member_code']),
            'matched_person' => [
                'name' => (string)$member['display_name'],
                'code' => (string)$member['member_code'],
                'affiliate' => (string)($member['affiliate_name'] ?? ''),
            ],
            'attendance' => $log,
        ]);
    }

    private function guestChatPrefix(): string
    {
        if (empty($_SESSION['guest_chat_ns']) || !is_string($_SESSION['guest_chat_ns'])) {
            $_SESSION['guest_chat_ns'] = 'g_' . bin2hex(random_bytes(6)) . '_';
        }
        return $_SESSION['guest_chat_ns'];
    }

    public function chatHistory(Request $request): never
    {
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        $role = $admin !== null ? (string)$admin['role'] : ($member !== null ? 'member' : 'guest');
        $actorId = $admin !== null ? (int)$admin['id'] : ($member !== null ? (int)$member['id'] : null);
        $guestPrefix = $role === 'guest' ? $this->guestChatPrefix() : null;
        $sessionId = trim((string)($request->query('session_id', '')));
        $scopedSid = $sessionId !== ''
            ? ($guestPrefix !== null && !str_starts_with($sessionId, $guestPrefix) ? $guestPrefix . $sessionId : $sessionId)
            : null;
        Response::json([
            'ok' => true,
            'role' => $role,
            'session_id' => $scopedSid ?? 'default',
            'messages' => $this->portalRepo->listChatHistory($role, $actorId, 40, $scopedSid, $guestPrefix),
        ]);
    }

    public function chatSessions(): never
    {
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        $role = $admin !== null ? (string)$admin['role'] : ($member !== null ? 'member' : 'guest');
        $actorId = $admin !== null ? (int)$admin['id'] : ($member !== null ? (int)$member['id'] : null);
        $guestPrefix = $role === 'guest' ? $this->guestChatPrefix() : null;
        Response::json([
            'ok' => true,
            'role' => $role,
            'sessions' => $this->portalRepo->listChatSessions($role, $actorId, 30, $guestPrefix),
        ]);
    }

    public function deleteChatSession(Request $request): never
    {
        $this->requireCsrf($request);
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        $role = $admin !== null ? (string)$admin['role'] : ($member !== null ? 'member' : 'guest');
        $actorId = $admin !== null ? (int)$admin['id'] : ($member !== null ? (int)$member['id'] : null);
        $guestPrefix = $role === 'guest' ? $this->guestChatPrefix() : null;
        $sessionId = trim((string)$request->input('session_id', ''));
        if ($sessionId === '') {
            Response::error('缺少对话会话编号', 422);
        }
        $deleted = $this->portalRepo->deleteChatSession($role, $actorId, $sessionId, $guestPrefix);
        Response::json(['ok' => true, 'deleted' => $deleted]);
    }

    public function clearChatHistory(Request $request): never
    {
        $this->requireCsrf($request);
        $admin = $this->adminAuth->currentUser();
        $member = $this->memberAuth->currentMember();
        $role = $admin !== null ? (string)$admin['role'] : ($member !== null ? 'member' : 'guest');
        $actorId = $admin !== null ? (int)$admin['id'] : ($member !== null ? (int)$member['id'] : null);
        $guestPrefix = $role === 'guest' ? $this->guestChatPrefix() : null;
        $deleted = $this->portalRepo->clearActorChatHistory($role, $actorId, $guestPrefix);
        unset($_SESSION['guest_chat_ns']);
        Response::json(['ok' => true, 'deleted' => $deleted]);
    }

    public function chatAsk(Request $request): never
    {
        $this->requireCsrf($request);
        $question = trim((string)$request->input('question', ''));
        $lang = trim((string)$request->input('lang', 'zh')) === 'en' ? 'en' : 'zh';
        $rawSessionId = trim((string)$request->input('session_id', 'default'));
        if ($rawSessionId === '') {
            $rawSessionId = 'default';
        }
        if ($question === '') {
            Response::error('请输入您想咨询的问题', 422);
        }
        if (mb_strlen($question) > 600) {
            Response::error('问题长度请控制在 600 字以内', 422);
        }

        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();
        $sessionId = ($member === null && $admin === null)
            ? (str_starts_with($rawSessionId, $this->guestChatPrefix()) ? $rawSessionId : $this->guestChatPrefix() . $rawSessionId)
            : $rawSessionId;
        $result = $this->ragService->answer($question, $lang, $member, $admin, $sessionId);
        Response::json(['ok' => true, 'session_id' => $sessionId] + $result);
    }

    public function boothChatAsk(Request $request): never
    {
        $this->requireCsrf($request);
        $question = trim((string)$request->input('question', ''));
        $lang = trim((string)$request->input('lang', 'zh')) === 'en' ? 'en' : 'zh';
        $boothIdRaw = $request->input('booth_id');
        $boothId = is_numeric($boothIdRaw) && (int)$boothIdRaw > 0 ? (int)$boothIdRaw : null;

        if ($question === '') {
            Response::error('请输入您想咨询的展位问题', 422);
        }
        if (mb_strlen($question) > 600) {
            Response::error('问题长度请控制在 600 字以内', 422);
        }

        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();
        $result = $this->ragService->answerBooth($question, $lang, $boothId, $member, $admin);
        Response::json(['ok' => true] + $result);
    }

    public function eventChatAsk(Request $request): never
    {
        $this->requireCsrf($request);
        $question = trim((string)$request->input('question', ''));
        $lang = trim((string)$request->input('lang', 'zh')) === 'en' ? 'en' : 'zh';
        $eventId = trim((string)$request->input('event_id', ''));
        $eventTitle = trim((string)$request->input('event_title', ''));

        if ($question === '') {
            Response::error('请输入您想咨询的活动问题', 422);
        }
        if (mb_strlen($question) > 600) {
            Response::error('问题长度请控制在 600 字以内', 422);
        }

        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();
        $result = $this->ragService->answerEvent($question, $lang, $eventId, $eventTitle, $member, $admin);
        Response::json(['ok' => true] + $result);
    }

    public function voiceTranscribe(Request $request): never
    {
        $this->requireCsrf($request);
        $audioBase64 = trim((string)$request->input('audio_base64', ''));
        $mimeType = trim((string)$request->input('mime_type', 'audio/webm'));
        $locale = trim((string)$request->input('locale', 'auto'));

        if ($audioBase64 === '') {
            Response::error('缺少语音音频数据', 422);
        }
        if (strlen($audioBase64) > 5 * 1024 * 1024) {
            Response::error('语音录制过长，请控制在 15 秒以内', 422);
        }

        $res = $this->ragService->transcribeAudio($audioBase64, $mimeType, $locale);
        if (!$res['ok']) {
            Response::error($res['error'] ?? '语音识别服务暂不可用', 503);
        }
        Response::json($res);
    }

    /** @return list<float>|null */
    private function resolveMemberFaceVector(array $member): ?array
    {
        $faceRow = $this->portalRepo->findFaceEnrollment((int)$member['id']);
        if ($faceRow !== null) {
            $decoded = json_decode((string)$faceRow['descriptor_json'], true);
            if (is_array($decoded)) {
                try {
                    return $this->faceService->normalizeDescriptor($decoded);
                } catch (InvalidArgumentException) {
                    // fallback to bulk delegation descriptor
                }
            }
        }
        $matchRes = $this->portalRepo->findMatchedBulkDelegations(
            (string)$member['email'],
            (string)($member['phone'] ?? ''),
            (int)$member['id']
        );
        if ($matchRes['face_descriptor_json'] !== null) {
            $decoded = json_decode($matchRes['face_descriptor_json'], true);
            if (is_array($decoded)) {
                try {
                    return $this->faceService->normalizeDescriptor($decoded);
                } catch (InvalidArgumentException) {
                    return null;
                }
            }
        }
        return null;
    }

    /**
     * @param list<array<string, mixed>> $allFaces
     * @return array<int, list<array{x: float, y: float, width: float, height: float}>>
     */
    private function groupFaceBoxesByPhoto(array $allFaces): array
    {
        $byPhoto = [];
        foreach ($allFaces as $f) {
            $pid = (int)$f['photo_id'];
            $raw = json_decode((string)($f['box_json'] ?? ''), true);
            if (!is_array($raw)) {
                continue;
            }
            $w = (float)($raw['width'] ?? $raw['w'] ?? 0);
            $h = (float)($raw['height'] ?? $raw['h'] ?? 0);
            if ($w <= 0 || $h <= 0) {
                continue;
            }
            $byPhoto[$pid][] = [
                'x' => (float)($raw['x'] ?? 0),
                'y' => (float)($raw['y'] ?? 0),
                'width' => $w,
                'height' => $h,
            ];
        }
        return $byPhoto;
    }

    /**
     * @param list<float> $queryVec
     * @return array{photos: list<array<string, mixed>>, matched_count: int, total_count: int, threshold: float}
     */
    private function rankPhotosByFaceVector(array $queryVec): array
    {
        $photos = $this->portalRepo->listEventPhotos(500);
        $allFaces = $this->portalRepo->listAllEventPhotoFaces();
        $boxesByPhoto = $this->groupFaceBoxesByPhoto($allFaces);

        $queryDim = count($queryVec);
        $galleryVecs128 = [];
        if ($queryDim === 128) {
            foreach ($allFaces as $f) {
                $v = json_decode((string)$f['descriptor_json'], true);
                if (is_array($v) && count($v) === 128) {
                    $galleryVecs128[] = array_map(static fn($x): float => (float)$x, $v);
                }
            }
        }
        $galleryMean128 = $queryDim === 128 ? $this->faceService->computeMeanVector($galleryVecs128) : null;

        $bestByPhoto = [];
        $bestCenteredByPhoto = [];
        $bestBoxByPhoto = [];
        foreach ($allFaces as $f) {
            $pid = (int)$f['photo_id'];
            $vec = json_decode((string)$f['descriptor_json'], true);
            if (!is_array($vec) || count($vec) !== $queryDim) {
                continue;
            }
            $vecF = array_map(static fn($x): float => (float)$x, $vec);
            $sim = $this->faceService->cosineSimilarity($queryVec, $vecF);
            $cen = $galleryMean128 !== null
                ? $this->faceService->centeredCosineSimilarity($queryVec, $vecF, $galleryMean128)
                : $sim;
            $isBetter = $galleryMean128 !== null
                ? (!isset($bestCenteredByPhoto[$pid]) || $cen > $bestCenteredByPhoto[$pid])
                : (!isset($bestByPhoto[$pid]) || $sim > $bestByPhoto[$pid]);
            if ($isBetter) {
                $bestByPhoto[$pid] = $sim;
                $bestCenteredByPhoto[$pid] = $cen;
                $rawBox = json_decode((string)($f['box_json'] ?? ''), true);
                if (is_array($rawBox)) {
                    $bw = (float)($rawBox['width'] ?? $rawBox['w'] ?? 0);
                    $bh = (float)($rawBox['height'] ?? $rawBox['h'] ?? 0);
                    if ($bw > 0 && $bh > 0) {
                        $bestBoxByPhoto[$pid] = [
                            'x' => (float)($rawBox['x'] ?? 0),
                            'y' => (float)($rawBox['y'] ?? 0),
                            'width' => $bw,
                            'height' => $bh,
                        ];
                    }
                }
            }
        }

        $matchThreshold = $this->faceService->matchThresholdForDim($queryDim, 'gallery');
        $ranked = [];
        $matchedCount = 0;
        foreach ($photos as $p) {
            $pid = (int)$p['id'];
            $sim = $bestByPhoto[$pid] ?? 0.0;
            $cen = $bestCenteredByPhoto[$pid] ?? 0.0;
            $isMatch = $sim >= $matchThreshold
                && ($galleryMean128 === null || $cen >= FaceRecognitionService::FACENET_CENTERED_GALLERY_THRESHOLD);
            if ($isMatch) {
                $matchedCount++;
            }
            $p['url'] = '/api/event-photos/' . $pid . '/file';
            $p['similarity'] = round(max(0.0, $sim), 4);
            $p['matched'] = $isMatch;
            $p['matched_box'] = $isMatch ? ($bestBoxByPhoto[$pid] ?? null) : null;
            $p['face_boxes'] = $boxesByPhoto[$pid] ?? [];
            $ranked[] = $p;
        }

        usort($ranked, static function (array $a, array $b) use ($galleryMean128, $bestCenteredByPhoto): int {
            if ((bool)$a['matched'] !== (bool)$b['matched']) {
                return $a['matched'] ? -1 : 1;
            }
            if ($galleryMean128 !== null) {
                $ca = $bestCenteredByPhoto[(int)$a['id']] ?? -2.0;
                $cb = $bestCenteredByPhoto[(int)$b['id']] ?? -2.0;
                $cmpCen = $cb <=> $ca;
                if ($cmpCen !== 0) {
                    return $cmpCen;
                }
            }
            $cmp = ($b['similarity'] <=> $a['similarity']);
            if ($cmp !== 0) {
                return $cmp;
            }
            return ((int)$b['id']) <=> ((int)$a['id']);
        });

        return [
            'photos' => $ranked,
            'matched_count' => $matchedCount,
            'total_count' => count($ranked),
            'threshold' => $matchThreshold,
        ];
    }

    public function listEventPhotos(Request $request): never
    {
        $mineOnly = (string)$request->query('mine', '0') === '1';
        $sortByMyFace = (string)$request->query('sort_by_my_face', '0') === '1';

        if ($sortByMyFace) {
            $member = $this->memberAuth->currentMember();
            $myVec = $member !== null ? $this->resolveMemberFaceVector($member) : null;
            if ($myVec !== null) {
                $res = $this->rankPhotosByFaceVector($myVec);
                Response::json([
                    'ok' => true,
                    'photos' => $res['photos'],
                    'sorted_by_enrolled_face' => true,
                    'matched_count' => $res['matched_count'],
                    'total_count' => $res['total_count'],
                    'threshold' => $res['threshold'],
                ]);
            }
        }

        $photos = $this->portalRepo->listEventPhotos(120);

        if (!$mineOnly) {
            $boxesByPhoto = $this->groupFaceBoxesByPhoto($this->portalRepo->listAllEventPhotoFaces());
            foreach ($photos as &$p) {
                $pid = (int)$p['id'];
                $p['url'] = '/api/event-photos/' . $pid . '/file';
                $p['face_boxes'] = $boxesByPhoto[$pid] ?? [];
            }
            Response::json([
                'ok' => true,
                'photos' => $photos,
                'filtered_by_face' => false,
                'sorted_by_enrolled_face' => false,
            ]);
        }

        $member = $this->memberAuth->currentMember();
        if ($member === null) {
            Response::error('请先登录会员账号以使用人脸筛选大会照片', 401);
        }

        $myVec = $this->resolveMemberFaceVector($member);
        if ($myVec === null) {
            Response::error('请先在个人中心录入本人人脸特征，方可按人脸筛选大会照片', 422);
        }

        $res = $this->rankPhotosByFaceVector($myVec);
        $filtered = array_values(array_filter($res['photos'], static fn(array $p): bool => (bool)($p['matched'] ?? false)));

        Response::json([
            'ok' => true,
            'photos' => $filtered,
            'filtered_by_face' => true,
            'threshold' => $res['threshold'],
        ]);
    }

    /**
     * Sorts ALL gallery photos by face similarity to an uploaded delegate selfie,
     * placing photos containing the delegate right at the top.
     */
    public function searchEventPhotosByFace(Request $request): never
    {
        $this->requireCsrf($request);
        $rawDesc = $request->input('descriptor', []);
        if (!is_array($rawDesc)) {
            Response::error('请上传清晰正面人像自拍', 422);
        }
        try {
            $queryVec = $this->faceService->normalizeDescriptor($rawDesc);
        } catch (InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422);
        }

        $res = $this->rankPhotosByFaceVector($queryVec);
        Response::json([
            'ok' => true,
            'photos' => $res['photos'],
            'matched_count' => $res['matched_count'],
            'total_count' => $res['total_count'],
            'threshold' => $res['threshold'],
        ]);
    }

    public function listEventPhotoClusters(): never
    {
        $allFaces = $this->portalRepo->listAllEventPhotoFaces();
        $known = [];
        foreach ($this->portalRepo->listAllFaceEnrollments() as $m) {
            $vec = json_decode((string)($m['descriptor_json'] ?? ''), true);
            if (is_array($vec) && in_array(count($vec), FaceRecognitionService::ALLOWED_DIMS, true)) {
                $known[] = [
                    'name' => (string)$m['display_name'],
                    'affiliate' => (string)($m['affiliate_name'] ?? ''),
                    'vector' => array_map(static fn($x): float => (float)$x, $vec),
                ];
            }
        }
        foreach ($this->portalRepo->listAllDelegateFaceEnrollments() as $d) {
            $vec = json_decode((string)($d['descriptor_json'] ?? ''), true);
            if (is_array($vec) && in_array(count($vec), FaceRecognitionService::ALLOWED_DIMS, true)) {
                $known[] = [
                    'name' => (string)$d['display_name'],
                    'affiliate' => (string)($d['affiliate_name'] ?? ''),
                    'vector' => array_map(static fn($x): float => (float)$x, $vec),
                ];
            }
        }

        $clusters = $this->faceService->clusterFaces($allFaces, $known);
        Response::json([
            'ok' => true,
            'clusters' => $clusters,
            'total_faces' => count($allFaces),
            'total_clusters' => count($clusters),
        ]);
    }

    public function uploadEventPhoto(Request $request): never
    {
        $this->requireCsrf($request);
        $member = $this->memberAuth->currentMember();
        $admin = $this->adminAuth->currentUser();

        $file = $request->file('photo');
        if ($file === null || (int)($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            Response::error('请上传有效的图片文件（JPG/PNG/WebP）', 422);
        }
        $size = (int)($file['size'] ?? 0);
        if ($size <= 0 || $size > 10 * 1024 * 1024) {
            Response::error('照片大小须在 10MB 以内', 422);
        }
        $tmp = (string)($file['tmp_name'] ?? '');
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string)$finfo->file($tmp);
        $extMap = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
        if (!isset($extMap[$mime])) {
            Response::error('仅支持 JPG、PNG 或 WebP 图片格式', 422);
        }

        $dir = $this->config->uploadDir() . DIRECTORY_SEPARATOR . 'event_photos';
        if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
            throw new RuntimeException('无法创建大会图库目录');
        }
        $storedName = 'ev_' . date('Ymd_His') . '_' . bin2hex(random_bytes(6)) . '.' . $extMap[$mime];
        $dest = $dir . DIRECTORY_SEPARATOR . $storedName;
        $ok = is_uploaded_file($tmp) ? move_uploaded_file($tmp, $dest) : copy($tmp, $dest);
        if (!$ok) {
            Response::error('保存照片失败', 500);
        }

        $body = $request->body();
        $caption = mb_substr(trim((string)($body['caption'] ?? '')), 0, 240);
        $rawFaces = is_array($body['faces'] ?? null) ? $body['faces'] : [];
        $cleanFaces = [];
        foreach ($rawFaces as $f) {
            if (!is_array($f) || !is_array($f['descriptor'] ?? null)) {
                continue;
            }
            try {
                $norm = $this->faceService->normalizeDescriptor($f['descriptor']);
                $cleanFaces[] = [
                    'box' => is_array($f['box'] ?? null) ? $f['box'] : null,
                    'descriptor' => $norm,
                ];
            } catch (InvalidArgumentException) {
                continue;
            }
        }

        $uploaderName = $member !== null
            ? (string)$member['display_name']
            : ($admin !== null ? (string)($admin['display_name'] ?? 'Admin') : '大会访客');

        $photoId = $this->portalRepo->createEventPhoto([
            'uploader_member_id' => $member !== null ? (int)$member['id'] : null,
            'uploader_admin_id' => $admin !== null ? (int)$admin['id'] : null,
            'uploader_name' => $uploaderName,
            'caption' => $caption,
            'original_filename' => basename((string)($file['name'] ?? $storedName)),
            'stored_filename' => $storedName,
            'mime_type' => $mime,
        ], $cleanFaces);

        Response::json([
            'ok' => true,
            'photo' => [
                'id' => $photoId,
                'uploader_name' => $uploaderName,
                'caption' => $caption,
                'face_count' => count($cleanFaces),
                'url' => '/api/event-photos/' . $photoId . '/file',
            ],
        ], 201);
    }

    public function deleteEventPhoto(int $id, Request $request): never
    {
        $this->requireCsrf($request);
        $admin = $this->adminAuth->currentUser();
        if ($admin === null || !in_array((string)($admin['role'] ?? ''), ['superadmin', 'admin'], true)) {
            Response::error('仅管理员有权删除大会图库照片', 403);
        }

        $deleted = $this->portalRepo->deleteEventPhoto($id);
        if ($deleted === null) {
            Response::error('找不到该大会照片', 404);
        }

        $safeName = basename((string)($deleted['stored_filename'] ?? ''));
        if ($safeName !== '') {
            $path = $this->config->uploadDir() . DIRECTORY_SEPARATOR . 'event_photos' . DIRECTORY_SEPARATOR . $safeName;
            if (is_file($path)) {
                @unlink($path);
            }
        }

        Response::json([
            'ok' => true,
            'deleted_id' => $id,
            'message' => '已删除该大会照片及相关人脸索引',
        ]);
    }

    public function requestRepresentative(Request $request): never
    {
        $this->requireCsrf($request);
        $member = $this->memberAuth->currentMember();
        if ($member === null) {
            Response::error('请先登录代表账号', 401);
        }
        $body = $request->body();
        $affName = trim((string)($body['affiliate_name'] ?? ''));
        $notes = trim((string)($body['notes'] ?? ''));
        if ($affName === '') {
            Response::error('请选择或填写所属会馆名称', 422);
        }
        if ((string)($member['rep_status'] ?? 'none') === 'approved') {
            Response::json([
                'ok' => true,
                'message' => '您已是已批准的属会批量报名负责人',
                'member' => $this->memberAuth->currentMember(),
            ]);
        }
        $this->portalRepo->submitRepresentativeRequest((int)$member['id'], $affName, $notes);
        Response::json([
            'ok' => true,
            'message' => '属会报名负责人申请已提交，请等待管理员审核通过后即可开启批量报名权限。',
            'member' => $this->memberAuth->currentMember(),
        ]);
    }

    public function serveEventPhoto(int $id): never
    {
        $photo = $this->portalRepo->findEventPhotoById($id);
        if ($photo === null) {
            Response::error('找不到该大会照片', 404);
        }
        $safeName = basename((string)$photo['stored_filename']);
        $path = $this->config->uploadDir() . DIRECTORY_SEPARATOR . 'event_photos' . DIRECTORY_SEPARATOR . $safeName;
        if (!is_file($path)) {
            Response::error('照片文件不存在', 404);
        }
        header('Content-Type: ' . (string)$photo['mime_type']);
        header('Cache-Control: public, max-age=86400');
        readfile($path);
        exit;
    }
}
