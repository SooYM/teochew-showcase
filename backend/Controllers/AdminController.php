<?php
declare(strict_types=1);

namespace Teochew\Controllers;

use Teochew\Auth\SessionAuth;
use Teochew\Http\CsrfGuard;
use Teochew\Http\Request;
use Teochew\Http\Response;
use Teochew\Repositories\AdminUserRepository;
use Teochew\Repositories\AffiliateRepository;
use Teochew\Repositories\CatalogRepository;
use Teochew\Repositories\EventRsvpRepository;
use Teochew\Repositories\PortalRepository;
use Teochew\Repositories\RegistrationRepository;
use Teochew\Repositories\SettingsRepository;
use Teochew\Services\CsvExportService;
use Teochew\Services\FileStorageService;

final class AdminController
{
    public function __construct(
        private readonly SessionAuth $auth,
        private readonly CsrfGuard $csrfGuard,
        private readonly RegistrationRepository $regRepo,
        private readonly EventRsvpRepository $rsvpRepo,
        private readonly AffiliateRepository $affiliateRepo,
        private readonly SettingsRepository $settingsRepo,
        private readonly AdminUserRepository $adminRepo,
        private readonly PortalRepository $portalRepo,
        private readonly FileStorageService $storageService,
        private readonly CsvExportService $csvService,
        private readonly CatalogRepository $catalogRepo
    ) {
    }

    /** @return array<string, mixed> */
    private function requireAdmin(bool $superadminOnly = false): array
    {
        $user = $this->auth->currentUser();
        if ($user === null) {
            Response::error('请先登录管理员账号', 401);
        }
        if ($user['role'] === 'attendance_officer') {
            Response::error('签到专员仅可访问人脸签到站，无权访问管理后台', 403);
        }
        if ($superadminOnly && $user['role'] !== 'superadmin') {
            Response::error('此操作仅限超级管理员执行', 403);
        }
        return $user;
    }

    private function requireCsrf(Request $request): void
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面后重试', 403);
        }
    }

    public function dashboard(): never
    {
        $this->requireAdmin();
        $eventStats = $this->rsvpRepo->statsByEvent();
        $activities = $this->catalogRepo->listActivities(true);
        Response::json([
            'ok' => true,
            'convention_stats' => $this->regRepo->dashboardStats(),
            'event_stats' => $eventStats,
            'attending_societies' => $this->regRepo->listAttendingSocietiesSummary(),
            'analytics' => $this->regRepo->dashboardAnalytics($activities, $eventStats),
        ]);
    }

    public function listRegistrations(Request $request): never
    {
        $this->requireAdmin();
        $status = $request->query('status');
        $search = $request->query('q');
        Response::json([
            'ok' => true,
            'registrations' => $this->regRepo->listAll(
                is_string($status) ? $status : null,
                is_string($search) ? $search : null
            ),
        ]);
    }

    public function getRegistration(int $id): never
    {
        $this->requireAdmin();
        $reg = $this->regRepo->findById($id);
        if ($reg === null) {
            Response::error('找不到该报名记录', 404);
        }
        Response::json(['ok' => true, 'registration' => $reg]);
    }

    public function updateRegistrationStatus(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $status = trim((string)$request->input('status', 'submitted'));
        $notes = $request->input('admin_notes');
        $this->regRepo->updateStatus($id, $status, is_string($notes) ? trim($notes) : null);
        $updated = $this->regRepo->findById($id);
        Response::json(['ok' => true, 'registration' => $updated]);
    }

    public function downloadReceipt(int $id): never
    {
        $this->requireAdmin();
        $reg = $this->regRepo->findById($id);
        if ($reg === null || empty($reg['receipt_stored_name'])) {
            Response::error('该报名记录未上传汇款单据', 404);
        }
        $path = $this->storageService->resolvePath((string)$reg['receipt_stored_name']);
        if ($path === null) {
            Response::error('汇款单据文件不存在', 404);
        }
        Response::fileDownload(
            $path,
            (string)($reg['receipt_original_name'] ?: $reg['receipt_stored_name']),
            (string)($reg['receipt_mime'] ?: 'application/octet-stream')
        );
    }

    public function serveReceiptFile(int $receiptId): never
    {
        $this->requireAdmin();
        $rc = $this->regRepo->findReceiptById($receiptId);
        if ($rc === null || empty($rc['stored_name'])) {
            Response::error('找不到该汇款单据', 404);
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

    public function listDelegates(): never
    {
        $this->requireAdmin();
        Response::json([
            'ok' => true,
            'delegates' => $this->regRepo->listAllDelegatesWithReg(),
        ]);
    }

    public function listEventRsvps(Request $request): never
    {
        $this->requireAdmin();
        $code = $request->query('event_code');
        Response::json([
            'ok' => true,
            'rsvps' => $this->rsvpRepo->listAll(is_string($code) ? $code : null),
        ]);
    }

    public function listAffiliates(): never
    {
        $this->requireAdmin();
        Response::json([
            'ok' => true,
            'affiliates' => $this->affiliateRepo->listActive(),
        ]);
    }

    public function createAffiliate(Request $request): never
    {
        $this->requireAdmin(true);
        $this->requireCsrf($request);
        $nameZh = trim((string)$request->input('name_zh', ''));
        if ($nameZh === '') {
            Response::error('请填写属会中文名称', 422);
        }
        $id = $this->affiliateRepo->create($request->body());
        Response::json(['ok' => true, 'affiliate' => $this->affiliateRepo->findById($id)], 201);
    }

    public function updateAffiliate(int $id, Request $request): never
    {
        $this->requireAdmin(true);
        $this->requireCsrf($request);
        $nameZh = trim((string)$request->input('name_zh', ''));
        if ($nameZh === '') {
            Response::error('请填写属会中文名称', 422);
        }
        $this->affiliateRepo->update($id, $request->body());
        Response::json(['ok' => true, 'affiliate' => $this->affiliateRepo->findById($id)]);
    }

    public function getSettings(): never
    {
        $user = $this->requireAdmin();
        $settings = $this->settingsRepo->all();
        if ($user['role'] !== 'superadmin') {
            unset(
                $settings['llm_api_key'],
                $settings['google_client_secret'],
                $settings['facebook_app_secret']
            );
        }
        Response::json([
            'ok' => true,
            'settings' => $settings,
            'admins' => $this->adminRepo->listAll(),
        ]);
    }

    public function saveSettings(Request $request): never
    {
        $user = $this->requireAdmin(true);
        $this->requireCsrf($request);
        $pairs = $request->input('settings', []);
        if (!is_array($pairs)) {
            Response::error('设置格式无效', 422);
        }
        $clean = [];
        foreach ($pairs as $k => $v) {
            if (is_string($k) && (is_string($v) || is_numeric($v))) {
                $clean[$k] = trim((string)$v);
            }
        }
        $this->settingsRepo->saveMany($clean, (int)$user['id']);
        Response::json(['ok' => true, 'settings' => $this->settingsRepo->all()]);
    }

    /**
     * Allows admin & superadmin to update public webpage copy live (Inline Edit Mode).
     * Strictly scoped to cms_* keys and safe public display keys — never touches API keys or secrets.
     */
    public function saveSiteCopy(Request $request): never
    {
        $user = $this->auth->currentUser();
        $this->requireCsrf($request);
        $key = trim((string)$request->input('key', ''));
        $value = trim((string)$request->input('value', ''));
        $allowedDirect = [
            'convention_title',
            'convention_dates',
            'convention_venue',
            'registration_closed_message',
            'secretariat_email',
            'secretariat_phone',
        ];
        $isAllowed = in_array($key, $allowedDirect, true)
            || (str_starts_with($key, 'cms_') && preg_match('/^cms_[a-z0-9_]{2,60}$/', $key) === 1);
        if (!$isAllowed) {
            Response::error('不允许修改该配置键名', 422);
        }
        if (mb_strlen($value) > 4000) {
            Response::error('文案长度不能超过 4000 字符', 422);
        }
        $this->settingsRepo->saveMany([$key => $value], $user !== null ? (int)$user['id'] : null);
        $all = $this->settingsRepo->all();
        unset($all['llm_api_key'], $all['google_client_secret'], $all['facebook_app_secret']);
        Response::json(['ok' => true, 'key' => $key, 'value' => $value, 'settings' => $all]);
    }

    public function getShowcaseAiConfig(): never
    {
        $all = $this->settingsRepo->all();
        $provider = strtolower(trim((string)($all['llm_provider'] ?? 'local')));
        if (!in_array($provider, ['local', 'gemini', 'openai'], true)) {
            $provider = 'local';
        }
        $key = trim((string)($all['llm_api_key'] ?? ''));
        $masked = $key !== '' ? str_repeat('*', max(4, min(12, strlen($key) - 4))) . substr($key, -4) : '';
        Response::json([
            'ok' => true,
            'llm_provider' => $provider,
            'llm_model' => trim((string)($all['llm_model'] ?? '')),
            'has_api_key' => $key !== '',
            'masked_key' => $masked,
        ]);
    }

    public function saveShowcaseAiConfig(Request $request): never
    {
        $this->requireCsrf($request);
        $provider = strtolower(trim((string)$request->input('llm_provider', 'local')));
        if (!in_array($provider, ['local', 'gemini', 'openai'], true)) {
            Response::error('不支持的 AI 提供商（仅支持 local / gemini / openai）', 422);
        }
        $model = mb_substr(trim((string)$request->input('llm_model', '')), 0, 120);
        $apiKey = trim((string)$request->input('llm_api_key', ''));
        $clearKey = (bool)$request->input('clear_api_key', false);

        $updates = [
            'llm_provider' => $provider,
            'llm_model' => $model,
        ];
        if ($clearKey) {
            $updates['llm_api_key'] = '';
        } elseif ($apiKey !== '') {
            $updates['llm_api_key'] = mb_substr($apiKey, 0, 300);
        }

        $user = $this->auth->currentUser();
        $this->settingsRepo->saveMany($updates, $user !== null ? (int)$user['id'] : null);

        $all = $this->settingsRepo->all();
        $savedKey = trim((string)($all['llm_api_key'] ?? ''));
        $masked = $savedKey !== '' ? str_repeat('*', max(4, min(12, strlen($savedKey) - 4))) . substr($savedKey, -4) : '';
        Response::json([
            'ok' => true,
            'llm_provider' => $provider,
            'llm_model' => $model,
            'has_api_key' => $savedKey !== '',
            'masked_key' => $masked,
        ]);
    }

    public function createAdminUser(Request $request): never
    {
        $this->requireAdmin(true);
        $this->requireCsrf($request);
        $email = strtolower(trim((string)$request->input('email', '')));
        $name = trim((string)$request->input('display_name', ''));
        $password = (string)$request->input('password', '');
        $role = trim((string)$request->input('role', 'admin'));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $name === '' || strlen($password) < 10) {
            Response::error('请填写有效电邮、姓名及至少 10 位密码', 422);
        }
        if ($this->adminRepo->findByEmail($email) !== null) {
            Response::error('该电邮账号已存在', 409);
        }
        $this->adminRepo->create($email, $name, $password, $role);
        Response::json(['ok' => true, 'admins' => $this->adminRepo->listAll()], 201);
    }

    public function updateAdminUser(int $id, Request $request): never
    {
        $this->requireAdmin(true);
        $this->requireCsrf($request);
        $email = strtolower(trim((string)$request->input('email', '')));
        $name = trim((string)$request->input('display_name', ''));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $name === '') {
            Response::error('请填写有效电邮与姓名', 422);
        }
        $this->adminRepo->update($id, $request->body());
        Response::json(['ok' => true, 'admins' => $this->adminRepo->listAll()]);
    }

    public function deleteAdminUser(int $id, Request $request): never
    {
        $current = $this->requireAdmin(true);
        $this->requireCsrf($request);
        if ((int)$current['id'] === $id) {
            Response::error('不能删除当前正在登录的管理员账号', 422);
        }
        $this->adminRepo->delete($id);
        Response::json(['ok' => true, 'admins' => $this->adminRepo->listAll()]);
    }

    // --- Member Profile CRUD ---
    public function listMembers(): never
    {
        $this->requireAdmin();
        Response::json(['ok' => true, 'members' => $this->portalRepo->listAllMembers()]);
    }

    public function createMember(Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $email = strtolower(trim((string)$request->input('email', '')));
        $name = trim((string)$request->input('display_name', ''));
        $password = (string)$request->input('password', '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $name === '' || strlen($password) < 8) {
            Response::error('请填写有效电邮、中文姓名及至少 8 位密码', 422);
        }
        if ($this->portalRepo->findMemberByEmail($email) !== null) {
            Response::error('该会员电邮已存在', 409);
        }
        $this->portalRepo->createMember([
            'email' => $email,
            'display_name' => $name,
            'name_en' => trim((string)$request->input('name_en', '')),
            'phone' => trim((string)$request->input('phone', '')),
            'affiliate_name' => trim((string)$request->input('affiliate_name', '')),
            'password' => $password,
        ]);
        Response::json(['ok' => true, 'members' => $this->portalRepo->listAllMembers()], 201);
    }

    public function updateMember(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $email = strtolower(trim((string)$request->input('email', '')));
        $name = trim((string)$request->input('display_name', ''));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $name === '') {
            Response::error('请填写有效电邮与姓名', 422);
        }
        $this->portalRepo->updateMember($id, $request->body());
        Response::json(['ok' => true, 'members' => $this->portalRepo->listAllMembers()]);
    }

    public function deleteMember(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $this->portalRepo->deleteMember($id);
        Response::json(['ok' => true, 'members' => $this->portalRepo->listAllMembers()]);
    }

    public function reviewRepresentative(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $body = $request->body();
        $status = trim((string)($body['rep_status'] ?? ''));
        try {
            $this->portalRepo->reviewRepresentativeRequest($id, $status);
        } catch (\InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422);
        }
        Response::json(['ok' => true, 'members' => $this->portalRepo->listAllMembers()]);
    }

    // --- Booths CRUD ---
    public function listBooths(): never
    {
        $this->requireAdmin();
        Response::json(['ok' => true, 'booths' => $this->portalRepo->listAllBoothsAdmin()]);
    }

    public function createBooth(Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        if (trim((string)$request->input('name_zh', '')) === '') {
            Response::error('请填写展位中文名称', 422);
        }
        $this->portalRepo->createBooth($request->body());
        Response::json(['ok' => true, 'booths' => $this->portalRepo->listAllBoothsAdmin()], 201);
    }

    public function updateBooth(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        if (trim((string)$request->input('name_zh', '')) === '') {
            Response::error('请填写展位中文名称', 422);
        }
        $this->portalRepo->updateBooth($id, $request->body());
        Response::json(['ok' => true, 'booths' => $this->portalRepo->listAllBoothsAdmin()]);
    }

    public function deleteBooth(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $this->portalRepo->deleteBooth($id);
        Response::json(['ok' => true, 'booths' => $this->portalRepo->listAllBoothsAdmin()]);
    }

    // --- RAG Knowledge Base CRUD & File Upload ---
    public function listRagDocs(): never
    {
        $this->requireAdmin();
        Response::json(['ok' => true, 'docs' => $this->portalRepo->listAllRagDocuments()]);
    }

    public function createRagDoc(Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $file = $request->file('rag_file');
        $body = $request->body();

        if ($file !== null && (int)($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
            $tmp = (string)($file['tmp_name'] ?? '');
            $size = (int)($file['size'] ?? 0);
            if ($size <= 0 || $size > 2 * 1024 * 1024) {
                Response::error('RAG 知识文档大小须在 2MB 以内', 422);
            }
            $origName = basename((string)($file['name'] ?? 'rag_doc.txt'));
            $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
            if (!in_array($ext, ['txt', 'md', 'json', 'csv'], true)) {
                Response::error('仅支持上传 TXT、MD、JSON 或 CSV 知识库文档', 422);
            }
            $content = trim((string)file_get_contents($tmp));
            if ($content === '') {
                Response::error('上传文件内容为空', 422);
            }
            if (trim((string)($body['title_zh'] ?? '')) === '') {
                $body['title_zh'] = pathinfo($origName, PATHINFO_FILENAME);
            }
            $body['content_zh'] = $content;
            if (trim((string)($body['content_en'] ?? '')) === '') {
                $body['content_en'] = $content;
            }
        }

        if (trim((string)($body['title_zh'] ?? '')) === '' || trim((string)($body['content_zh'] ?? '')) === '') {
            Response::error('请填写知识库标题与内容（或上传 TXT/MD/JSON 文件）', 422);
        }
        $this->portalRepo->createRagDocument($body);
        Response::json(['ok' => true, 'docs' => $this->portalRepo->listAllRagDocuments()], 201);
    }

    public function updateRagDoc(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        if (trim((string)$request->input('title_zh', '')) === '' || trim((string)$request->input('content_zh', '')) === '') {
            Response::error('请填写知识库标题与内容', 422);
        }
        $this->portalRepo->updateRagDocument($id, $request->body());
        Response::json(['ok' => true, 'docs' => $this->portalRepo->listAllRagDocuments()]);
    }

    public function deleteRagDoc(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        $this->portalRepo->deleteRagDocument($id);
        Response::json(['ok' => true, 'docs' => $this->portalRepo->listAllRagDocuments()]);
    }

    public function exportCsv(Request $request): never
    {
        $this->requireAdmin();
        $type = (string)$request->query('type', 'registrations');
        if ($type === 'delegates') {
            $csv = $this->csvService->exportDelegates($this->regRepo->listAllDelegatesWithReg());
            Response::csv('teochew_2027_delegates_' . date('Ymd') . '.csv', $csv);
        }
        if ($type === 'rsvps') {
            $code = $request->query('event_code');
            $csv = $this->csvService->exportEventRsvps($this->rsvpRepo->listAll(is_string($code) ? $code : null));
            Response::csv('teochew_2027_event_rsvps_' . date('Ymd') . '.csv', $csv);
        }
        $csv = $this->csvService->exportRegistrations($this->regRepo->listAll());
        Response::csv('teochew_2027_registrations_' . date('Ymd') . '.csv', $csv);
    }

    public function getCatalog(): never
    {
        $this->requireAdmin();
        Response::json([
            'ok' => true,
            'hotel_packages' => $this->catalogRepo->listHotelPackages(false),
            'positions' => $this->catalogRepo->listPositions(false),
            'accommodation_types' => $this->catalogRepo->listAccommodationTypes(false),
            'activities' => $this->catalogRepo->listActivities(false),
        ]);
    }

    public function uploadBoothImage(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        try {
            $saved = $this->storageService->storeImage($request->file('image'), 'booth');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), 422);
        }
        $this->portalRepo->setBoothImage($id, $saved['stored_name']);
        Response::json(['ok' => true, 'booths' => $this->portalRepo->listAllBoothsAdmin()]);
    }

    public function uploadBoothVideo(int $id, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        try {
            $saved = $this->storageService->storeVideo($request->file('video'), 'boothvid');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), 422);
        }
        $this->portalRepo->setBoothVideo($id, $saved['stored_name']);
        Response::json(['ok' => true, 'booths' => $this->portalRepo->listAllBoothsAdmin()]);
    }

    public function uploadActivityImage(string $code, Request $request): never
    {
        $this->requireAdmin();
        $this->requireCsrf($request);
        try {
            $saved = $this->storageService->storeImage($request->file('image'), 'event');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), 422);
        }
        $this->catalogRepo->setActivityImage($code, $saved['stored_name']);
        Response::json(['ok' => true, 'activities' => $this->catalogRepo->listActivities(true)]);
    }

    private function syncConventionDatesFromActivities(?int $actorId = null): void
    {
        $range = $this->catalogRepo->computeConventionDateRange();
        if ($range !== null) {
            $this->settingsRepo->saveMany([
                'convention_dates' => $range['zh'],
                'convention_dates_en' => $range['en'],
            ], $actorId);
        }
    }

    public function createActivity(Request $request): never
    {
        $admin = $this->auth->currentUser();
        $this->requireCsrf($request);
        $body = $request->body();
        try {
            $code = $this->catalogRepo->createActivity($body);
        } catch (\InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422);
        }
        $this->syncConventionDatesFromActivities($admin !== null ? (int)$admin['id'] : null);
        Response::json(['ok' => true, 'code' => $code, 'activities' => $this->catalogRepo->listActivities(true)], 201);
    }

    public function updateActivity(string $code, Request $request): never
    {
        $admin = $this->auth->currentUser();
        $this->requireCsrf($request);
        $body = $request->body();
        try {
            $this->catalogRepo->updateActivity($code, $body);
        } catch (\InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422);
        }
        $this->syncConventionDatesFromActivities($admin !== null ? (int)$admin['id'] : null);
        Response::json(['ok' => true, 'activities' => $this->catalogRepo->listActivities(true)]);
    }

    public function deleteActivity(string $code, Request $request): never
    {
        $admin = $this->auth->currentUser();
        $this->requireCsrf($request);
        $this->catalogRepo->deleteActivity($code);
        $this->syncConventionDatesFromActivities($admin !== null ? (int)$admin['id'] : null);
        Response::json(['ok' => true, 'activities' => $this->catalogRepo->listActivities(true)]);
    }

    public function createHotelPackage(Request $request): never
    {
        $this->requireAdmin(true);
        $this->requireCsrf($request);
        $body = $request->body();
        $code = trim((string)($body['code'] ?? ''));
        $hotel = trim((string)($body['hotel_name'] ?? ''));
        $room = trim((string)($body['room_type'] ?? ''));
        if ($code === '' || $hotel === '' || $room === '') {
            Response::error('请填写配套代码、酒店名称与房型', 422);
        }
        $this->catalogRepo->createHotelPackage($body);
        Response::json(['ok' => true, 'hotel_packages' => $this->catalogRepo->listHotelPackages(false)], 201);
    }

    public function updateHotelPackage(int $id, Request $request): never
    {
        $this->requireAdmin(true);
        $this->requireCsrf($request);
        $this->catalogRepo->updateHotelPackage($id, $request->body());
        Response::json(['ok' => true, 'hotel_packages' => $this->catalogRepo->listHotelPackages(false)]);
    }

    public function updatePosition(int $id, Request $request): never
    {
        $this->requireAdmin(true);
        $this->requireCsrf($request);
        $this->catalogRepo->updatePosition($id, $request->body());
        Response::json(['ok' => true, 'positions' => $this->catalogRepo->listPositions(false)]);
    }
}
