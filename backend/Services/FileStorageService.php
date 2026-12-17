<?php
declare(strict_types=1);

namespace TeochewShowcase\Services;

use InvalidArgumentException;
use RuntimeException;
use TeochewShowcase\Config\AppConfig;

final class FileStorageService
{
    /** @var array<string, string> */
    private const ALLOWED_MIMES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    public function __construct(private readonly AppConfig $config)
    {
    }

    /**
     * @param array<string, mixed> $file
     * @return array{stored_name:string,original_name:string,mime_type:string,file_size:int,width:int,height:int}
     */
    public function storeImage(array $file, string $subdir = 'photos'): array
    {
        $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($error !== UPLOAD_ERR_OK) {
            throw new InvalidArgumentException('Image upload failed (error code ' . $error . ').');
        }
        $tmp = (string)($file['tmp_name'] ?? '');
        if ($tmp === '' || !is_file($tmp)) {
            throw new InvalidArgumentException('Uploaded file not found.');
        }
        $size = (int)($file['size'] ?? filesize($tmp));
        if ($size <= 0 || $size > $this->config->maxUploadBytes()) {
            throw new InvalidArgumentException('Image size must be between 1 byte and 10 MB.');
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string)$finfo->file($tmp);
        if (!isset(self::ALLOWED_MIMES[$mime])) {
            throw new InvalidArgumentException('Only JPG, PNG, and WebP images are supported.');
        }
        $imgInfo = @getimagesize($tmp);
        if (!is_array($imgInfo) || ($imgInfo[0] ?? 0) < 1 || ($imgInfo[1] ?? 0) < 1) {
            throw new InvalidArgumentException('Invalid or corrupted image file.');
        }

        $dir = $this->config->uploadsDir($subdir);
        if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
            throw new RuntimeException('Unable to create upload directory.');
        }
        $ext = self::ALLOWED_MIMES[$mime];
        $storedName = sprintf('%s_%s.%s', date('Ymd_His'), bin2hex(random_bytes(8)), $ext);
        $dest = $dir . DIRECTORY_SEPARATOR . $storedName;

        $moved = is_uploaded_file($tmp) ? move_uploaded_file($tmp, $dest) : rename($tmp, $dest);
        if (!$moved) {
            throw new RuntimeException('Unable to save uploaded image.');
        }

        return [
            'stored_name' => $storedName,
            'original_name' => basename((string)($file['name'] ?? $storedName)),
            'mime_type' => $mime,
            'file_size' => $size,
            'width' => (int)$imgInfo[0],
            'height' => (int)$imgInfo[1],
        ];
    }

    public function resolveSafePath(string $storedName, string $subdir = 'photos'): ?string
    {
        if (!preg_match('/^[A-Za-z0-9_.-]+$/', $storedName)) {
            return null;
        }
        $base = realpath($this->config->uploadsDir($subdir));
        if ($base === false) {
            return null;
        }
        $full = realpath($base . DIRECTORY_SEPARATOR . $storedName);
        if ($full === false || !str_starts_with($full, $base . DIRECTORY_SEPARATOR) || !is_file($full)) {
            return null;
        }
        return $full;
    }

    public function deleteFile(?string $storedName, string $subdir = 'photos'): void
    {
        if ($storedName === null || $storedName === '') {
            return;
        }
        $path = $this->resolveSafePath($storedName, $subdir);
        if ($path !== null) {
            @unlink($path);
        }
    }
}
