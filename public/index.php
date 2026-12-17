<?php
declare(strict_types=1);

if (PHP_SAPI === 'cli-server') {
    $uriPath = parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);
    $staticFile = __DIR__ . (is_string($uriPath) ? $uriPath : '/');
    if ($uriPath !== '/' && is_file($staticFile)) {
        return false;
    }
}

require_once dirname(__DIR__) . '/backend/autoload.php';

use TeochewShowcase\Auth\SessionAuth;
use TeochewShowcase\Config\AppConfig;
use TeochewShowcase\Controllers\AuthController;
use TeochewShowcase\Controllers\BoothController;
use TeochewShowcase\Controllers\EventController;
use TeochewShowcase\Controllers\GalleryController;
use TeochewShowcase\Database\Connection;
use TeochewShowcase\Http\Request;
use TeochewShowcase\Http\Response;
use TeochewShowcase\Repositories\AdminUserRepository;
use TeochewShowcase\Repositories\BoothRepository;
use TeochewShowcase\Repositories\EventRepository;
use TeochewShowcase\Repositories\GalleryRepository;
use TeochewShowcase\Services\FaceRecognitionService;
use TeochewShowcase\Services\FileStorageService;

$rootDir = dirname(__DIR__);
$request = new Request();

// Serve SPA shell for non-API routes
if (!str_starts_with($request->path, '/api')) {
    $appHtml = __DIR__ . '/app.html';
    if (is_file($appHtml)) {
        header('Content-Type: text/html; charset=utf-8');
        readfile($appHtml);
        exit;
    }
    http_response_code(503);
    echo 'Frontend build missing. Run npm run build in frontend/.';
    exit;
}

try {
    $config = new AppConfig($rootDir);
    $conn = new Connection($config);
    $pdo = $conn->pdo();
    $auth = new SessionAuth();

    $method = $request->method;
    $path = $request->path;

    // Health check
    if ($method === 'GET' && $path === '/api/health') {
        $pdo->query('SELECT 1');
        Response::json([
            'ok' => true,
            'status' => 'healthy',
            'app' => 'teochew-showcase',
            'modules' => ['booths', 'events', 'gallery'],
        ]);
    }

    // Auth / Session
    $authCtrl = new AuthController($auth, new AdminUserRepository($pdo));
    if ($method === 'GET' && $path === '/api/session') {
        $authCtrl->session();
    }
    if ($method === 'POST' && $path === '/api/admin/login') {
        $authCtrl->login($request);
    }
    if ($method === 'POST' && $path === '/api/admin/logout') {
        $authCtrl->logout($request);
    }

    // Module 1: Virtual Exhibition & Showcasing Booth
    $boothCtrl = new BoothController(new BoothRepository($pdo), $auth);
    if ($method === 'GET' && $path === '/api/booths') {
        $boothCtrl->index($request);
    }
    if ($method === 'POST' && $path === '/api/booths') {
        $boothCtrl->create($request);
    }
    if ($method === 'PUT' && preg_match('#^/api/booths/(\d+)$#', $path, $m)) {
        $boothCtrl->update($request, (int)$m[1]);
    }
    if ($method === 'DELETE' && preg_match('#^/api/booths/(\d+)$#', $path, $m)) {
        $boothCtrl->delete($request, (int)$m[1]);
    }

    // Module 2: Event Introduction & Information
    $eventCtrl = new EventController(new EventRepository($pdo), $auth);
    if ($method === 'GET' && $path === '/api/events') {
        $eventCtrl->index($request);
    }
    if ($method === 'POST' && $path === '/api/events') {
        $eventCtrl->create($request);
    }
    if ($method === 'PUT' && preg_match('#^/api/events/(\d+)$#', $path, $m)) {
        $eventCtrl->update($request, (int)$m[1]);
    }
    if ($method === 'DELETE' && preg_match('#^/api/events/(\d+)$#', $path, $m)) {
        $eventCtrl->delete($request, (int)$m[1]);
    }

    // Module 3: Photo Gallery & Facial Clustering
    $galleryCtrl = new GalleryController(
        new GalleryRepository($pdo),
        new FaceRecognitionService(),
        new FileStorageService($config),
        $auth
    );
    if ($method === 'GET' && $path === '/api/gallery/photos') {
        $galleryCtrl->index($request);
    }
    if ($method === 'POST' && $path === '/api/gallery/photos') {
        $galleryCtrl->upload($request);
    }
    if ($method === 'POST' && $path === '/api/gallery/search-by-face') {
        $galleryCtrl->searchByFace($request);
    }
    if ($method === 'GET' && preg_match('#^/api/gallery/photos/(\d+)/file$#', $path, $m)) {
        $galleryCtrl->servePhotoFile((int)$m[1]);
    }
    if ($method === 'DELETE' && preg_match('#^/api/gallery/photos/(\d+)$#', $path, $m)) {
        $galleryCtrl->deletePhoto($request, (int)$m[1]);
    }
    if ($method === 'PATCH' && preg_match('#^/api/gallery/clusters/(\d+)$#', $path, $m)) {
        $galleryCtrl->renameCluster($request, (int)$m[1]);
    }

    Response::error('Endpoint not found.', 404, 'not_found');
} catch (\Throwable $e) {
    error_log('[TeochewShowcase] ' . $e->getMessage());
    Response::error('Internal server error.', 500, 'server_error');
}
