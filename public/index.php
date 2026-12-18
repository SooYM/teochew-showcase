<?php
declare(strict_types=1);

if (PHP_SAPI === 'cli-server') {
    $reqPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
    if (is_string($reqPath) && $reqPath !== '/' && !str_starts_with($reqPath, '/api/') && $reqPath !== '/register.php') {
        $staticFile = __DIR__ . $reqPath;
        if (is_file($staticFile)) {
            return false;
        }
    }
}

use Teochew\Auth\MemberSessionAuth;
use Teochew\Auth\SessionAuth;
use Teochew\Config\AppConfig;
use Teochew\Controllers\AdminController;
use Teochew\Controllers\AuthController;
use Teochew\Controllers\PortalController;
use Teochew\Controllers\PublicController;
use Teochew\Database\Connection;
use Teochew\Domain\ConventionFormValidator;
use Teochew\Domain\DuplicateDelegateDetector;
use Teochew\Domain\EventRsvpValidator;
use Teochew\Domain\RegistrationCatalog;
use Teochew\Domain\RegistrationFeeCalculator;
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
use Teochew\Services\FaceRecognitionService;
use Teochew\Services\FileStorageService;
use Teochew\Services\OAuthService;
use Teochew\Services\RagChatService;

$rootDir = dirname(__DIR__);
require_once $rootDir . '/backend/autoload.php';

$request = Request::fromGlobals();
$path = $request->path();

// Serve SPA HTML for non-API requests
if (!str_starts_with($path, '/api/')) {
    $appHtml = __DIR__ . '/app.html';
    if (!is_file($appHtml)) {
        http_response_code(503);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'Frontend build not found. Run npm run build in frontend/.';
        exit;
    }
    header('Content-Type: text/html; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    readfile($appHtml);
    exit;
}

// Health check endpoint (no DB write)
if ($path === '/api/health' && $request->method() === 'GET') {
    try {
        $config = new AppConfig($rootDir);
        $conn = new Connection($config);
        $conn->pdo()->query('SELECT 1');
        Response::json(['ok' => true, 'status' => 'healthy', 'timestamp' => date(DATE_ATOM)]);
    } catch (\Throwable $e) {
        Response::error('Database unavailable: ' . $e->getMessage(), 503);
    }
}

try {
    $config = new AppConfig($rootDir);
    $connection = new Connection($config);
    $pdo = $connection->pdo();

    $csrfGuard = new CsrfGuard();
    $adminRepo = new AdminUserRepository($pdo);
    $affiliateRepo = new AffiliateRepository($pdo);
    $settingsRepo = new SettingsRepository($pdo);
    $regRepo = new RegistrationRepository($pdo);
    $rsvpRepo = new EventRsvpRepository($pdo);
    $portalRepo = new PortalRepository($pdo);
    $catalogRepo = new CatalogRepository($pdo);
    try {
        RegistrationCatalog::hydrate($catalogRepo->loadHydrationBundle());
    } catch (\Throwable) {
        // Fallback to built-in catalog defaults before first migration
    }

    $auth = new SessionAuth($adminRepo);
    $memberAuth = new MemberSessionAuth($portalRepo);
    $calculator = new RegistrationFeeCalculator();
    $conventionValidator = new ConventionFormValidator($calculator);
    $eventRsvpValidator = new EventRsvpValidator();
    $storageService = new FileStorageService($config);
    $csvService = new CsvExportService();
    $faceService = new FaceRecognitionService();
    $ragService = new RagChatService($portalRepo, $regRepo, $settingsRepo);
    $oauthService = new OAuthService($config, $settingsRepo);

    $portalCtrl = new PortalController(
        $config,
        $memberAuth,
        $auth,
        $csrfGuard,
        $portalRepo,
        $adminRepo,
        $faceService,
        $ragService,
        $oauthService,
        $regRepo
    );

    $publicCtrl = new PublicController(
        $affiliateRepo,
        $settingsRepo,
        $regRepo,
        $rsvpRepo,
        $conventionValidator,
        $eventRsvpValidator,
        $storageService,
        $csrfGuard,
        $memberAuth,
        $auth,
        new DuplicateDelegateDetector()
    );
    $authCtrl = new AuthController($auth, $memberAuth, $adminRepo, $csrfGuard);
    $adminCtrl = new AdminController(
        $auth,
        $csrfGuard,
        $regRepo,
        $rsvpRepo,
        $affiliateRepo,
        $settingsRepo,
        $adminRepo,
        $portalRepo,
        $storageService,
        $csvService,
        $catalogRepo
    );

    $method = $request->method();

    // Public endpoints
    if ($method === 'GET' && $path === '/api/public/bootstrap') {
        $publicCtrl->bootstrap();
    }
    if ($method === 'GET' && $path === '/api/public/affiliates/roommates') {
        $publicCtrl->listAffiliateRoommates($request);
    }
    if ($method === 'GET' && $path === '/api/public/registration') {
        $publicCtrl->lookupToken($request);
    }
    if ($method === 'POST' && $path === '/api/public/registration') {
        $publicCtrl->submitConvention($request);
    }
    if ($method === 'POST' && $path === '/api/public/event-rsvp') {
        $publicCtrl->submitEventRsvp($request);
    }
    if ($method === 'POST' && $path === '/api/public/event-rsvp-batch') {
        $publicCtrl->submitEventRsvpBatch($request);
    }
    if ($method === 'POST' && $path === '/api/translate') {
        $publicCtrl->translate($request);
    }

    // Member Auth, Booths, ONNX Image Recommendations, Facial Attendance, Role-Based RAG Chat
    if ($method === 'GET' && $path === '/api/member/me') {
        $portalCtrl->memberMe();
    }
    if ($method === 'POST' && $path === '/api/member/profile') {
        $portalCtrl->updateMemberProfile($request);
    }
    if ($method === 'GET' && $path === '/api/member/registrations') {
        $publicCtrl->listMyRegistrations();
    }
    if ($method === 'GET' && $path === '/api/event-photos') {
        $portalCtrl->listEventPhotos($request);
    }
    if ($method === 'GET' && $path === '/api/event-photos/clusters') {
        $portalCtrl->listEventPhotoClusters();
    }
    if ($method === 'POST' && $path === '/api/event-photos/search-by-face') {
        $portalCtrl->searchEventPhotosByFace($request);
    }
    if ($method === 'POST' && $path === '/api/event-photos') {
        $portalCtrl->uploadEventPhoto($request);
    }
    if ($method === 'DELETE' && preg_match('#^/api/event-photos/(\d+)$#', $path, $m)) {
        $portalCtrl->deleteEventPhoto((int)$m[1], $request);
    }
    if ($method === 'GET' && preg_match('#^/api/event-photos/(\d+)/file$#', $path, $m)) {
        $portalCtrl->serveEventPhoto((int)$m[1]);
    }
    if ($method === 'POST' && $path === '/api/member/register') {
        $portalCtrl->memberRegister($request);
    }
    if ($method === 'POST' && $path === '/api/member/login') {
        $portalCtrl->memberLogin($request);
    }
    if ($method === 'POST' && $path === '/api/member/logout') {
        $portalCtrl->memberLogout($request);
    }
    if ($method === 'GET' && $path === '/api/member/oauth/providers') {
        $portalCtrl->oauthProviders();
    }
    if ($method === 'GET' && preg_match('#^/api/member/oauth/(google|facebook)$#', $path, $m)) {
        $portalCtrl->oauthStart($m[1]);
    }
    if ($method === 'GET' && preg_match('#^/api/member/oauth/(google|facebook)/callback$#', $path, $m)) {
        $portalCtrl->oauthCallback($m[1], $request);
    }
    if ($method === 'GET' && $path === '/api/booths') {
        $portalCtrl->listBooths($request);
    }
    if ($method === 'GET' && preg_match('#^/api/media/booths/(\d+)/video$#', $path, $m)) {
        $stored = $portalRepo->findBoothVideo((int)$m[1]);
        $fullPath = $stored !== null ? $storageService->resolveMediaPath($stored) : null;
        if ($fullPath === null) {
            Response::error('Video not found', 404);
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        header('Content-Type: ' . ((string)$finfo->file($fullPath) ?: 'video/mp4'));
        header('Content-Length: ' . (string)filesize($fullPath));
        header('Accept-Ranges: bytes');
        header('Cache-Control: public, max-age=3600');
        readfile($fullPath);
        exit;
    }
    if ($method === 'GET' && preg_match('#^/api/media/booths/(\d+)$#', $path, $m)) {
        $stored = $portalRepo->findBoothImage((int)$m[1]);
        $fullPath = $stored !== null ? $storageService->resolveMediaPath($stored) : null;
        if ($fullPath === null) {
            Response::error('Image not found', 404);
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        header('Content-Type: ' . ((string)$finfo->file($fullPath) ?: 'image/jpeg'));
        header('Cache-Control: public, max-age=3600');
        readfile($fullPath);
        exit;
    }
    if ($method === 'GET' && preg_match('#^/api/media/activities/([a-zA-Z0-9_]+)$#', $path, $m)) {
        $stored = $catalogRepo->findActivityImage($m[1]);
        $fullPath = $stored !== null ? $storageService->resolveMediaPath($stored) : null;
        if ($fullPath === null) {
            Response::error('Image not found', 404);
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        header('Content-Type: ' . ((string)$finfo->file($fullPath) ?: 'image/jpeg'));
        header('Cache-Control: public, max-age=3600');
        readfile($fullPath);
        exit;
    }
    if ($method === 'POST' && $path === '/api/booths/chat') {
        $portalCtrl->boothChatAsk($request);
    }
    if ($method === 'POST' && $path === '/api/events/chat') {
        $portalCtrl->eventChatAsk($request);
    }
    if ($method === 'POST' && $path === '/api/gallery/recommend') {
        $portalCtrl->uploadImageRecommendation($request);
    }
    if ($method === 'GET' && $path === '/api/gallery/recommendations') {
        $portalCtrl->listImageRecommendations();
    }
    if ($method === 'POST' && $path === '/api/attendance/enroll-face') {
        $portalCtrl->enrollFace($request);
    }
    if ($method === 'POST' && $path === '/api/attendance/face-checkin') {
        $portalCtrl->faceCheckIn($request);
    }
    if ($method === 'GET' && $path === '/api/attendance/logs') {
        $portalCtrl->listAttendance();
    }
    if ($method === 'GET' && $path === '/api/attendance/kiosk-summary') {
        $portalCtrl->kioskSummary();
    }
    if ($method === 'POST' && $path === '/api/attendance/officer-enroll') {
        $portalCtrl->officerEnrollFace($request);
    }
    if ($method === 'POST' && $path === '/api/attendance/qr-checkin') {
        $portalCtrl->qrCheckIn($request);
    }
    if ($method === 'GET' && $path === '/api/chat/sessions') {
        $portalCtrl->chatSessions();
    }
    if ($method === 'GET' && $path === '/api/chat/history') {
        $portalCtrl->chatHistory($request);
    }
    if ($method === 'POST' && $path === '/api/chat/sessions/delete') {
        $portalCtrl->deleteChatSession($request);
    }
    if ($method === 'POST' && $path === '/api/chat/clear') {
        $portalCtrl->clearChatHistory($request);
    }
    if ($method === 'POST' && $path === '/api/chat/ask') {
        $portalCtrl->chatAsk($request);
    }
    if ($method === 'POST' && $path === '/api/voice/transcribe') {
        $portalCtrl->voiceTranscribe($request);
    }

    // Auth endpoints
    if ($method === 'GET' && $path === '/api/auth/me') {
        $authCtrl->me();
    }
    if ($method === 'POST' && $path === '/api/auth/login') {
        $authCtrl->login($request);
    }
    if ($method === 'POST' && $path === '/api/auth/unified-login') {
        $authCtrl->unifiedLogin($request);
    }
    if ($method === 'POST' && $path === '/api/auth/logout') {
        $authCtrl->logout($request);
    }
    if ($method === 'POST' && $path === '/api/auth/onboarding-complete') {
        $authCtrl->completeOnboarding($request);
    }
    if ($method === 'POST' && $path === '/api/auth/change-password') {
        $authCtrl->changePassword($request);
    }

    // Admin endpoints
    if ($method === 'GET' && $path === '/api/admin/dashboard') {
        $adminCtrl->dashboard();
    }
    if ($method === 'GET' && $path === '/api/admin/registrations') {
        $adminCtrl->listRegistrations($request);
    }
    if ($method === 'GET' && preg_match('#^/api/admin/registrations/(\d+)$#', $path, $m)) {
        $adminCtrl->getRegistration((int)$m[1]);
    }
    if (($method === 'PATCH' || $method === 'POST') && preg_match('#^/api/admin/registrations/(\d+)/status$#', $path, $m)) {
        $adminCtrl->updateRegistrationStatus((int)$m[1], $request);
    }
    if ($method === 'GET' && preg_match('#^/api/public/receipts/(\d+)$#', $path, $m)) {
        $publicCtrl->serveMemberReceiptFile((int)$m[1], $request);
    }
    if ($method === 'GET' && preg_match('#^/api/admin/receipts/(\d+)$#', $path, $m)) {
        $adminCtrl->serveReceiptFile((int)$m[1]);
    }
    if ($method === 'GET' && preg_match('#^/api/admin/registrations/(\d+)/receipt$#', $path, $m)) {
        $adminCtrl->downloadReceipt((int)$m[1]);
    }
    if ($method === 'GET' && $path === '/api/admin/delegates') {
        $adminCtrl->listDelegates();
    }
    if ($method === 'GET' && $path === '/api/admin/event-rsvps') {
        $adminCtrl->listEventRsvps($request);
    }
    if ($method === 'GET' && $path === '/api/admin/affiliates') {
        $adminCtrl->listAffiliates();
    }
    if ($method === 'POST' && $path === '/api/admin/affiliates') {
        $adminCtrl->createAffiliate($request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/affiliates/(\d+)$#', $path, $m)) {
        $adminCtrl->updateAffiliate((int)$m[1], $request);
    }
    if ($method === 'POST' && $path === '/api/admin/site-copy') {
        $adminCtrl->saveSiteCopy($request);
    }
    if ($method === 'GET' && $path === '/api/showcase/ai-config') {
        $adminCtrl->getShowcaseAiConfig();
    }
    if ($method === 'POST' && $path === '/api/showcase/ai-config') {
        $adminCtrl->saveShowcaseAiConfig($request);
    }
    if ($method === 'GET' && $path === '/api/admin/settings') {
        $adminCtrl->getSettings();
    }
    if ($method === 'POST' && $path === '/api/admin/settings') {
        $adminCtrl->saveSettings($request);
    }
    if ($method === 'POST' && $path === '/api/admin/users') {
        $adminCtrl->createAdminUser($request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/users/(\d+)$#', $path, $m)) {
        $adminCtrl->updateAdminUser((int)$m[1], $request);
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/users/(\d+)$#', $path, $m)) {
        $adminCtrl->deleteAdminUser((int)$m[1], $request);
    }
    if ($method === 'GET' && preg_match('#^/api/member/my-delegation/(\d+)$#', $path, $m)) {
        $publicCtrl->getMyDelegation((int)$m[1]);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/member/my-delegation/(\d+)$#', $path, $m)) {
        $publicCtrl->updateMyDelegation((int)$m[1], $request);
    }
    if ($method === 'POST' && $path === '/api/member/representative-request') {
        $portalCtrl->requestRepresentative($request);
    }
    if ($method === 'GET' && $path === '/api/admin/members') {
        $adminCtrl->listMembers();
    }
    if ($method === 'POST' && $path === '/api/admin/members') {
        $adminCtrl->createMember($request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/members/(\d+)$#', $path, $m)) {
        $adminCtrl->updateMember((int)$m[1], $request);
    }
    if ($method === 'POST' && preg_match('#^/api/admin/members/(\d+)/representative-status$#', $path, $m)) {
        $adminCtrl->reviewRepresentative((int)$m[1], $request);
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/members/(\d+)$#', $path, $m)) {
        $adminCtrl->deleteMember((int)$m[1], $request);
    }
    if ($method === 'GET' && $path === '/api/admin/booths') {
        $adminCtrl->listBooths();
    }
    if ($method === 'POST' && $path === '/api/admin/booths') {
        $adminCtrl->createBooth($request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/booths/(\d+)$#', $path, $m)) {
        $adminCtrl->updateBooth((int)$m[1], $request);
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/booths/(\d+)$#', $path, $m)) {
        $adminCtrl->deleteBooth((int)$m[1], $request);
    }
    if ($method === 'POST' && preg_match('#^/api/admin/booths/(\d+)/image$#', $path, $m)) {
        $adminCtrl->uploadBoothImage((int)$m[1], $request);
    }
    if ($method === 'POST' && preg_match('#^/api/admin/booths/(\d+)/video$#', $path, $m)) {
        $adminCtrl->uploadBoothVideo((int)$m[1], $request);
    }
    if ($method === 'POST' && $path === '/api/admin/activities') {
        $adminCtrl->createActivity($request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/activities/([a-zA-Z0-9_]+)$#', $path, $m)) {
        $adminCtrl->updateActivity($m[1], $request);
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/activities/([a-zA-Z0-9_]+)$#', $path, $m)) {
        $adminCtrl->deleteActivity($m[1], $request);
    }
    if ($method === 'POST' && preg_match('#^/api/admin/activities/([a-zA-Z0-9_]+)/image$#', $path, $m)) {
        $adminCtrl->uploadActivityImage($m[1], $request);
    }
    if ($method === 'GET' && $path === '/api/admin/rag') {
        $adminCtrl->listRagDocs();
    }
    if ($method === 'POST' && $path === '/api/admin/rag') {
        $adminCtrl->createRagDoc($request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/rag/(\d+)$#', $path, $m)) {
        $adminCtrl->updateRagDoc((int)$m[1], $request);
    }
    if ($method === 'DELETE' && preg_match('#^/api/admin/rag/(\d+)$#', $path, $m)) {
        $adminCtrl->deleteRagDoc((int)$m[1], $request);
    }
    if ($method === 'GET' && $path === '/api/admin/export') {
        $adminCtrl->exportCsv($request);
    }
    if ($method === 'GET' && $path === '/api/admin/catalog') {
        $adminCtrl->getCatalog();
    }
    if ($method === 'POST' && $path === '/api/admin/catalog/hotel-packages') {
        $adminCtrl->createHotelPackage($request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/catalog/hotel-packages/(\d+)$#', $path, $m)) {
        $adminCtrl->updateHotelPackage((int)$m[1], $request);
    }
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/admin/catalog/positions/(\d+)$#', $path, $m)) {
        $adminCtrl->updatePosition((int)$m[1], $request);
    }

    Response::error('API endpoint not found', 404);
} catch (\Throwable $e) {
    error_log('[Teochew2027] ' . $e->getMessage());
    Response::error('服务器处理请求时发生错误，请稍后重试', 500);
}
