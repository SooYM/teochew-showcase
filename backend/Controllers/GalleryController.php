<?php
declare(strict_types=1);

namespace TeochewShowcase\Controllers;

use InvalidArgumentException;
use TeochewShowcase\Auth\SessionAuth;
use TeochewShowcase\Http\CsrfGuard;
use TeochewShowcase\Http\Request;
use TeochewShowcase\Http\Response;
use TeochewShowcase\Repositories\GalleryRepository;
use TeochewShowcase\Services\FaceRecognitionService;
use TeochewShowcase\Services\FileStorageService;

final class GalleryController
{
    public function __construct(
        private readonly GalleryRepository $gallery,
        private readonly FaceRecognitionService $faceService,
        private readonly FileStorageService $storage,
        private readonly SessionAuth $auth
    ) {
    }

    public function index(Request $request): never
    {
        $sort = $request->queryString('sort', 'latest');
        $clusterId = $request->queryInt('cluster_id', 0);
        Response::json([
            'ok' => true,
            'clusters' => $this->gallery->listClusters(),
            'photos' => $this->gallery->listPhotos($sort, $clusterId),
        ]);
    }

    public function upload(Request $request): never
    {
        if (!CsrfGuard::verify($request)) {
            Response::error('Invalid CSRF token.', 403, 'csrf_invalid');
        }
        if (!isset($_FILES['photo']) || !is_array($_FILES['photo'])) {
            Response::error('Photo file is required.', 422, 'missing_file');
        }

        $title = trim((string)($_POST['title'] ?? ''));
        if ($title === '') {
            $title = 'Convention Moment · ' . date('H:i');
        }
        $caption = trim((string)($_POST['caption'] ?? ''));
        $uploader = trim((string)($_POST['uploader_name'] ?? 'Guest'));
        $eventId = isset($_POST['event_id']) && is_numeric($_POST['event_id']) ? (int)$_POST['event_id'] : null;
        $boothId = isset($_POST['booth_id']) && is_numeric($_POST['booth_id']) ? (int)$_POST['booth_id'] : null;

        $facesRaw = [];
        if (!empty($_POST['faces_json']) && is_string($_POST['faces_json'])) {
            $decoded = json_decode($_POST['faces_json'], true);
            if (is_array($decoded)) {
                $facesRaw = array_slice($decoded, 0, 24);
            }
        }

        $parsedFaces = [];
        foreach ($facesRaw as $f) {
            if (!is_array($f) || !isset($f['box'], $f['descriptor']) || !is_array($f['box']) || !is_array($f['descriptor'])) {
                continue;
            }
            try {
                $normVec = $this->faceService->normalizeDescriptor($f['descriptor']);
                $parsedFaces[] = [
                    'box' => [
                        'x' => max(0.0, min(1.0, (float)($f['box']['x'] ?? 0))),
                        'y' => max(0.0, min(1.0, (float)($f['box']['y'] ?? 0))),
                        'width' => max(0.01, min(1.0, (float)($f['box']['width'] ?? 0.1))),
                        'height' => max(0.01, min(1.0, (float)($f['box']['height'] ?? 0.1))),
                    ],
                    'descriptor' => $normVec,
                    'score' => (float)($f['score'] ?? 0.9),
                ];
            } catch (InvalidArgumentException) {
                continue;
            }
        }

        try {
            $stored = $this->storage->storeImage($_FILES['photo'], 'photos');
            $photoId = $this->gallery->createPhotoWithFaces([
                'title' => $title,
                'caption' => $caption !== '' ? $caption : null,
                'uploader_name' => $uploader !== '' ? $uploader : 'Guest',
                'event_id' => $eventId,
                'booth_id' => $boothId,
                'stored_name' => $stored['stored_name'],
                'original_name' => $stored['original_name'],
                'mime_type' => $stored['mime_type'],
                'file_size' => $stored['file_size'],
                'image_width' => $stored['width'],
                'image_height' => $stored['height'],
            ], $parsedFaces, $this->faceService);

            Response::json([
                'ok' => true,
                'photo_id' => $photoId,
                'face_count' => count($parsedFaces),
                'clusters' => $this->gallery->listClusters(),
            ], 201);
        } catch (InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422, 'validation_error');
        }
    }

    public function searchByFace(Request $request): never
    {
        $body = $request->json();
        $rawDesc = $body['descriptor'] ?? null;
        if (!is_array($rawDesc)) {
            Response::error('Facial descriptor vector is required.', 422, 'validation_error');
        }
        try {
            $vec = $this->faceService->normalizeDescriptor($rawDesc);
        } catch (InvalidArgumentException $e) {
            Response::error($e->getMessage(), 422, 'validation_error');
        }

        $photos = $this->gallery->listPhotos('latest', 0, $vec, $this->faceService);
        $matchedCount = 0;
        foreach ($photos as $p) {
            if (!empty($p['is_face_match'])) {
                $matchedCount++;
            }
        }
        Response::json([
            'ok' => true,
            'matched_count' => $matchedCount,
            'photos' => $photos,
        ]);
    }

    public function renameCluster(Request $request, int $clusterId): never
    {
        if (!$this->auth->isAdmin()) {
            Response::error('Administrator login required.', 403, 'forbidden');
        }
        if (!CsrfGuard::verify($request)) {
            Response::error('Invalid CSRF token.', 403, 'csrf_invalid');
        }
        $body = $request->json();
        $label = trim((string)($body['label'] ?? ''));
        $this->gallery->renameCluster($clusterId, $label);
        Response::json(['ok' => true, 'clusters' => $this->gallery->listClusters()]);
    }

    public function deletePhoto(Request $request, int $photoId): never
    {
        if (!$this->auth->isAdmin()) {
            Response::error('Administrator login required.', 403, 'forbidden');
        }
        if (!CsrfGuard::verify($request)) {
            Response::error('Invalid CSRF token.', 403, 'csrf_invalid');
        }
        $storedName = $this->gallery->deletePhoto($photoId);
        if ($storedName === null) {
            Response::error('Photo not found.', 404, 'not_found');
        }
        $this->storage->deleteFile($storedName, 'photos');
        Response::json(['ok' => true]);
    }

    public function servePhotoFile(int $photoId): never
    {
        $photo = $this->gallery->findPhotoById($photoId);
        if ($photo === null) {
            http_response_code(404);
            exit('Not Found');
        }
        $path = $this->storage->resolveSafePath((string)$photo['stored_name'], 'photos');
        if ($path === null) {
            http_response_code(404);
            exit('Not Found');
        }
        header('Content-Type: ' . (string)$photo['mime_type']);
        header('Content-Length: ' . (string)filesize($path));
        header('Cache-Control: public, max-age=3600');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }
}
