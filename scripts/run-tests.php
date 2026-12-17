<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/backend/autoload.php';

use TeochewShowcase\Config\AppConfig;
use TeochewShowcase\Database\Connection;
use TeochewShowcase\Database\SchemaMigrator;
use TeochewShowcase\Database\ShowcaseSeeder;
use TeochewShowcase\Repositories\BoothRepository;
use TeochewShowcase\Repositories\EventRepository;
use TeochewShowcase\Repositories\GalleryRepository;
use TeochewShowcase\Services\FaceRecognitionService;

$passed = 0;
$failed = 0;

function assertTrue(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "[PASS] {$label}\n";
    } else {
        $failed++;
        echo "[FAIL] {$label}\n";
    }
}

$face = new FaceRecognitionService();

// 1. Unit tests for FaceRecognitionService
$v1 = array_fill(0, 128, 0.0);
$v1[0] = 3.0;
$v1[1] = 4.0;
$n1 = $face->normalizeDescriptor($v1);
assertTrue(abs($n1[0] - 0.6) < 1e-4 && abs($n1[1] - 0.8) < 1e-4, 'Face descriptor L2 normalization');
assertTrue(abs($face->cosineSimilarity($n1, $n1) - 1.0) < 1e-4, 'Self cosine similarity == 1.0');

$v2 = array_fill(0, 128, 0.0);
$v2[2] = 1.0;
$n2 = $face->normalizeDescriptor($v2);
assertTrue(abs($face->cosineSimilarity($n1, $n2)) < 1e-4, 'Orthogonal vectors similarity == 0.0');

$clusters = [
    ['id' => 10, 'centroid' => $n1, 'vector_dim' => 128, 'face_count' => 1],
];
assertTrue($face->findMatchingClusterId($n1, $clusters) === 10, 'Cluster matching assigns same-person vector');
assertTrue($face->findMatchingClusterId($n2, $clusters) === null, 'Cluster matching rejects unrelated vector');

// 2. Integration test on disposable test database
$root = dirname(__DIR__);
$config = new AppConfig($root);
$conn = new Connection($config);
$serverPdo = $conn->serverPdo();
$testDb = 'teochew_showcase_test_' . bin2hex(random_bytes(3));

try {
    $serverPdo->exec("CREATE DATABASE `{$testDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $testPdo = new PDO(
        sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $config->dbHost(), $config->dbPort(), $testDb),
        $config->dbUser(),
        $config->dbPass(),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
    );

    (new SchemaMigrator($testPdo, $root . '/database/schema.sql'))->migrate();
    (new ShowcaseSeeder($testPdo, $config))->seedAll();

    $boothRepo = new BoothRepository($testPdo);
    $booths = $boothRepo->listBooths();
    assertTrue(count($booths) === 8, '3NF Booths seeded with 8 booths');
    assertTrue(count($boothRepo->listBooths('tech_ai')) === 1, 'Booth category filter returns tech_ai booth');

    $eventRepo = new EventRepository($testPdo);
    $events = $eventRepo->listEvents();
    assertTrue(count($events) === 8, '3NF Events seeded with 8 schedule items');
    assertTrue(count($eventRepo->listEvents('day_3')) === 3, 'Event day filter returns 3 Day-3 items');

    $galleryRepo = new GalleryRepository($testPdo);
    $p1 = $galleryRepo->createPhotoWithFaces([
        'title' => 'Test Photo 1',
        'uploader_name' => 'QA',
        'stored_name' => 'qa_1.jpg',
        'original_name' => 'qa_1.jpg',
        'mime_type' => 'image/jpeg',
        'file_size' => 1024,
        'image_width' => 800,
        'image_height' => 600,
    ], [
        ['box' => ['x' => 0.1, 'y' => 0.1, 'width' => 0.2, 'height' => 0.2], 'descriptor' => $n1, 'score' => 0.95],
    ], $face);

    $p2 = $galleryRepo->createPhotoWithFaces([
        'title' => 'Test Photo 2',
        'uploader_name' => 'QA',
        'stored_name' => 'qa_2.jpg',
        'original_name' => 'qa_2.jpg',
        'mime_type' => 'image/jpeg',
        'file_size' => 1024,
        'image_width' => 800,
        'image_height' => 600,
    ], [
        ['box' => ['x' => 0.2, 'y' => 0.2, 'width' => 0.2, 'height' => 0.2], 'descriptor' => $n1, 'score' => 0.94],
        ['box' => ['x' => 0.6, 'y' => 0.2, 'width' => 0.2, 'height' => 0.2], 'descriptor' => $n2, 'score' => 0.92],
    ], $face);

    $clustersOut = $galleryRepo->listClusters();
    assertTrue(count($clustersOut) === 2, 'Facial clustering groups 3 faces into 2 distinct person clusters');
    assertTrue((int)$clustersOut[0]['face_count'] === 2, 'Repeated person cluster has face_count == 2');

    $ranked = $galleryRepo->listPhotos('latest', 0, $n2, $face);
    assertTrue($ranked[0]['id'] === $p2 && $ranked[0]['is_face_match'] === true, 'Selfie search ranks matching photo first');
    assertTrue($ranked[1]['id'] === $p1 && $ranked[1]['is_face_match'] === false, 'Selfie search marks non-matching photo false');

    $deletedName = $galleryRepo->deletePhoto($p2);
    assertTrue($deletedName === 'qa_2.jpg', 'Photo deletion returns stored_name and prunes orphan cluster');
    assertTrue(count($galleryRepo->listClusters()) === 1, 'Orphan face cluster cleaned up after photo delete');
} finally {
    $serverPdo->exec("DROP DATABASE IF EXISTS `{$testDb}`");
}

echo "\nSummary: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
