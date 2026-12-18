<?php
declare(strict_types=1);

namespace Teochew\Services;

use RuntimeException;
use Teochew\Config\AppConfig;

final class FileStorageService
{
    private const ALLOWED_MIMES = [
        'application/pdf' => 'pdf',
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    public function __construct(private readonly AppConfig $config)
    {
    }

    /**
     * @param array<string, mixed>|null $file
     * @return array{original_name: string, stored_name: string, mime: string, size: int}|null
     */
    public function storeReceipt(?array $file): ?array
    {
        if ($file === null || ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            return null;
        }

        $err = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($err !== UPLOAD_ERR_OK) {
            throw new RuntimeException('汇款单据上传失败，请重试（错误代码：' . $err . '）');
        }

        $maxBytes = $this->config->getInt('UPLOAD_MAX_BYTES', 10485760);
        $size = (int)($file['size'] ?? 0);
        if ($size <= 0 || $size > $maxBytes) {
            throw new RuntimeException('汇款单据文件大小须在 10MB 以内');
        }

        $tmpPath = (string)($file['tmp_name'] ?? '');
        if ($tmpPath === '' || !is_file($tmpPath)) {
            throw new RuntimeException('上传临时文件无效');
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string)$finfo->file($tmpPath);
        if (!isset(self::ALLOWED_MIMES[$mime])) {
            throw new RuntimeException('仅支持上传 PDF、JPG、PNG 或 WebP 格式的汇款单据');
        }

        $ext = self::ALLOWED_MIMES[$mime];
        $uploadDir = $this->config->uploadDir();
        if (!is_dir($uploadDir) && !mkdir($uploadDir, 0750, true) && !is_dir($uploadDir)) {
            throw new RuntimeException('无法创建单据存储目录');
        }

        $storedName = 'receipt_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
        $destPath = $uploadDir . DIRECTORY_SEPARATOR . $storedName;

        $moved = is_uploaded_file($tmpPath)
            ? move_uploaded_file($tmpPath, $destPath)
            : copy($tmpPath, $destPath);

        if (!$moved) {
            throw new RuntimeException('保存汇款单据失败');
        }

        $origName = basename((string)($file['name'] ?? ('receipt.' . $ext)));
        if (mb_strlen($origName) > 200) {
            $origName = mb_substr($origName, 0, 200);
        }

        return [
            'original_name' => $origName,
            'stored_name' => $storedName,
            'mime' => $mime,
            'size' => $size,
        ];
    }

    public function resolvePath(string $storedName): ?string
    {
        $safe = basename($storedName);
        if ($safe === '' || !preg_match('/^receipt_[a-zA-Z0-9_]+\.(pdf|jpg|png|webp)$/', $safe)) {
            return null;
        }
        $full = $this->config->uploadDir() . DIRECTORY_SEPARATOR . $safe;
        return is_file($full) ? $full : null;
    }

    /**
     * @param array<string, mixed>|null $file
     * @return array{original_name: string, stored_name: string, mime: string, size: int}
     */
    public function storeImage(?array $file, string $prefix = 'booth'): array
    {
        if ($file === null || ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            throw new RuntimeException('请选择要上传的图片文件');
        }
        $err = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($err !== UPLOAD_ERR_OK) {
            throw new RuntimeException('图片上传失败（错误代码：' . $err . '）');
        }
        $maxBytes = $this->config->getInt('UPLOAD_MAX_BYTES', 10485760);
        $size = (int)($file['size'] ?? 0);
        if ($size <= 0 || $size > $maxBytes) {
            throw new RuntimeException('图片大小须在 10MB 以内');
        }
        $tmpPath = (string)($file['tmp_name'] ?? '');
        if ($tmpPath === '' || !is_file($tmpPath)) {
            throw new RuntimeException('上传临时文件无效');
        }
        $imageMimes = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
        ];
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string)$finfo->file($tmpPath);
        if (!isset($imageMimes[$mime])) {
            throw new RuntimeException('仅支持 JPG、PNG 或 WebP 格式图片');
        }
        $ext = $imageMimes[$mime];
        $safePrefix = preg_replace('/[^a-z]/', '', strtolower($prefix)) ?: 'media';
        $uploadDir = $this->config->uploadDir();
        if (!is_dir($uploadDir) && !mkdir($uploadDir, 0750, true) && !is_dir($uploadDir)) {
            throw new RuntimeException('无法创建图片存储目录');
        }
        $storedName = $safePrefix . '_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
        $destPath = $uploadDir . DIRECTORY_SEPARATOR . $storedName;
        $moved = is_uploaded_file($tmpPath)
            ? move_uploaded_file($tmpPath, $destPath)
            : copy($tmpPath, $destPath);
        if (!$moved) {
            throw new RuntimeException('保存图片失败');
        }
        return [
            'original_name' => basename((string)($file['name'] ?? ($safePrefix . '.' . $ext))),
            'stored_name' => $storedName,
            'mime' => $mime,
            'size' => $size,
        ];
    }

    /**
     * @param array<string, mixed>|null $file
     * @return array{original_name: string, stored_name: string, mime: string, size: int}
     */
    public function storeVideo(?array $file, string $prefix = 'boothvid'): array
    {
        if ($file === null || ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            throw new RuntimeException('请选择要上传的视频文件');
        }
        $err = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($err !== UPLOAD_ERR_OK) {
            throw new RuntimeException('视频上传失败（错误代码：' . $err . '）');
        }
        $maxBytes = 31457280; // 30MB
        $size = (int)($file['size'] ?? 0);
        if ($size <= 0 || $size > $maxBytes) {
            throw new RuntimeException('视频大小须在 30MB 以内（或请改用 YouTube/Vimeo 视频链接）');
        }
        $tmpPath = (string)($file['tmp_name'] ?? '');
        if ($tmpPath === '' || !is_file($tmpPath)) {
            throw new RuntimeException('上传临时文件无效');
        }
        $videoMimes = [
            'video/mp4' => 'mp4',
            'video/webm' => 'webm',
        ];
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string)$finfo->file($tmpPath);
        if (!isset($videoMimes[$mime])) {
            throw new RuntimeException('仅支持 MP4 或 WebM 格式视频');
        }
        $ext = $videoMimes[$mime];
        $safePrefix = preg_replace('/[^a-z]/', '', strtolower($prefix)) ?: 'boothvid';
        $uploadDir = $this->config->uploadDir();
        if (!is_dir($uploadDir) && !mkdir($uploadDir, 0750, true) && !is_dir($uploadDir)) {
            throw new RuntimeException('无法创建视频存储目录');
        }
        $storedName = $safePrefix . '_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
        $destPath = $uploadDir . DIRECTORY_SEPARATOR . $storedName;
        $moved = is_uploaded_file($tmpPath)
            ? move_uploaded_file($tmpPath, $destPath)
            : copy($tmpPath, $destPath);
        if (!$moved) {
            throw new RuntimeException('保存视频失败');
        }
        return [
            'original_name' => basename((string)($file['name'] ?? ($safePrefix . '.' . $ext))),
            'stored_name' => $storedName,
            'mime' => $mime,
            'size' => $size,
        ];
    }

    public function resolveMediaPath(string $storedName): ?string
    {
        $safe = basename($storedName);
        if ($safe === '' || !preg_match('/^(booth|boothvid|event|media)_[a-zA-Z0-9_]+\.(jpg|png|webp|mp4|webm)$/', $safe)) {
            return null;
        }
        $full = $this->config->uploadDir() . DIRECTORY_SEPARATOR . $safe;
        return is_file($full) ? $full : null;
    }
}
