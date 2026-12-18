<?php
declare(strict_types=1);

namespace Teochew\Http;

final class Response
{
    /** @param array<string, mixed> $data */
    public static function json(array $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    /** @param array<string, string> $errors */
    public static function error(string $message, int $status = 400, array $errors = []): never
    {
        $payload = ['ok' => false, 'message' => $message];
        if ($errors !== []) {
            $payload['errors'] = $errors;
        }
        self::json($payload, $status);
    }

    public static function csv(string $filename, string $csvContent): never
    {
        http_response_code(200);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . rawurlencode($filename) . '"');
        header('X-Content-Type-Options: nosniff');
        echo "\xEF\xBB\xBF" . $csvContent;
        exit;
    }

    public static function fileDownload(string $fullPath, string $downloadName, string $mime): never
    {
        if (!is_file($fullPath)) {
            self::error('File not found', 404);
        }
        http_response_code(200);
        header('Content-Type: ' . $mime);
        header('Content-Disposition: inline; filename="' . rawurlencode($downloadName) . '"');
        header('Content-Length: ' . (string)filesize($fullPath));
        header('X-Content-Type-Options: nosniff');
        readfile($fullPath);
        exit;
    }
}
