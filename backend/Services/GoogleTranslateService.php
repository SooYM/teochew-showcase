<?php
declare(strict_types=1);

namespace Teochew\Services;

final class GoogleTranslateService
{
    private const MAX_BATCH_SIZE = 30;
    private const MAX_TEXT_LENGTH = 1500;
    private string $cacheFile;
    /** @var array<string, array{translated:string,detected_source:string}>|null */
    private ?array $cache = null;

    public function __construct(?string $cacheDir = null)
    {
        $baseDir = $cacheDir ?? (dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'cache');
        if (!is_dir($baseDir)) {
            @mkdir($baseDir, 0775, true);
        }
        $this->cacheFile = rtrim($baseDir, '/\\') . DIRECTORY_SEPARATOR . 'google_translate_cache.json';
    }

    /**
     * @param array<int, string> $texts
     * @return array<string, array{translated:string,provider:string,detected_source:string}>
     */
    public function translateBatch(array $texts, string $targetLang = 'en'): array
    {
        $target = $this->normalizeTargetLang($targetLang);
        $this->loadCache();

        $results = [];
        $dirty = false;
        $processed = 0;

        foreach ($texts as $raw) {
            if ($processed >= self::MAX_BATCH_SIZE) {
                break;
            }
            $text = trim((string)$raw);
            if ($text === '' || isset($results[$text])) {
                continue;
            }
            $processed++;

            if (mb_strlen($text, 'UTF-8') > self::MAX_TEXT_LENGTH) {
                $text = mb_substr($text, 0, self::MAX_TEXT_LENGTH, 'UTF-8');
            }

            $key = hash('sha256', $target . '|' . $text);
            if (isset($this->cache[$key])) {
                $entry = $this->cache[$key];
                $results[$text] = [
                    'translated' => $entry['translated'],
                    'provider' => 'google',
                    'detected_source' => $entry['detected_source'],
                ];
                continue;
            }

            $fetched = $this->fetchFromGoogle($text, $target);
            if ($fetched !== null) {
                $this->cache[$key] = $fetched;
                $dirty = true;
                $results[$text] = [
                    'translated' => $fetched['translated'],
                    'provider' => 'google',
                    'detected_source' => $fetched['detected_source'],
                ];
            } else {
                $results[$text] = [
                    'translated' => $text,
                    'provider' => 'original',
                    'detected_source' => 'unknown',
                ];
            }
        }

        if ($dirty) {
            $this->saveCache();
        }

        return $results;
    }

    private function normalizeTargetLang(string $lang): string
    {
        $clean = strtolower(trim($lang));
        return match ($clean) {
            'zh', 'zh-cn', 'zh_cn', 'zh-hans' => 'zh-CN',
            'zh-tw', 'zh_tw', 'zh-hant' => 'zh-TW',
            default => 'en',
        };
    }

    /**
     * @return array{translated:string,detected_source:string}|null
     */
    private function fetchFromGoogle(string $text, string $target): ?array
    {
        if (!function_exists('curl_init')) {
            return null;
        }

        $url = 'https://translate.googleapis.com/translate_a/single'
            . '?client=gtx&sl=auto&tl=' . rawurlencode($target)
            . '&dt=t&q=' . rawurlencode($text);

        $ch = curl_init($url);
        if ($ch === false) {
            return null;
        }

        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; TeochewConventionPortal/1.0)',
        ];
        if (defined('CURLSSLOPT_NATIVE_CA')) {
            $opts[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
        }
        curl_setopt_array($ch, $opts);

        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);

        if (!is_string($body) || $status !== 200) {
            return null;
        }

        $decoded = json_decode($body, true);
        if (!is_array($decoded) || !isset($decoded[0]) || !is_array($decoded[0])) {
            return null;
        }

        $translated = '';
        foreach ($decoded[0] as $segment) {
            if (is_array($segment) && isset($segment[0]) && is_string($segment[0])) {
                $translated .= $segment[0];
            }
        }
        $translated = trim($translated);
        if ($translated === '') {
            return null;
        }

        $detected = isset($decoded[2]) && is_string($decoded[2]) ? $decoded[2] : 'auto';
        return [
            'translated' => $translated,
            'detected_source' => $detected,
        ];
    }

    private function loadCache(): void
    {
        if ($this->cache !== null) {
            return;
        }
        $this->cache = [];
        if (!is_file($this->cacheFile)) {
            return;
        }
        $raw = @file_get_contents($this->cacheFile);
        if (!is_string($raw) || $raw === '') {
            return;
        }
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            $this->cache = $decoded;
        }
    }

    private function saveCache(): void
    {
        if ($this->cache === null) {
            return;
        }
        // Keep cache bounded at 2000 entries
        if (count($this->cache) > 2000) {
            $this->cache = array_slice($this->cache, -2000, null, true);
        }
        @file_put_contents(
            $this->cacheFile,
            json_encode($this->cache, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            LOCK_EX
        );
    }
}
