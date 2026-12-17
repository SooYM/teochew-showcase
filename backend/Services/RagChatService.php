<?php
declare(strict_types=1);

namespace TeochewShowcase\Services;

use PDO;
use TeochewShowcase\Repositories\BoothRepository;
use TeochewShowcase\Repositories\EventRepository;
use TeochewShowcase\Repositories\GalleryRepository;

final class RagChatService
{
    private const OFFENSIVE_PATTERNS = [
        '操你', '草泥马', '他妈的', '傻逼', '滚蛋', '去死', '畜生', '屌你', '扑街',
        'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'pukimak', 'kimak', 'lancau', 'cheebye',
    ];

    public function __construct(
        private readonly PDO $pdo,
        private readonly BoothRepository $booths,
        private readonly EventRepository $events,
        private readonly GalleryRepository $gallery
    ) {
    }

    /** @return array{answer:string,sources:list<string>,blocked:bool} */
    public function answer(string $question, string $lang, string $sessionId): array
    {
        $cleanQ = trim($question);
        $qLower = mb_strtolower($cleanQ);
        $isEn = $lang === 'en';

        foreach (self::OFFENSIVE_PATTERNS as $bad) {
            if (str_contains($qLower, $bad)) {
                $refusal = $isEn
                    ? 'Please keep the conversation respectful. Offensive language is blocked.'
                    : '请文明用语。系统已拦截不当词汇，请重新提出与展位、活动或图库相关的问题。';
                $this->save($sessionId, $isEn ? 'en' : 'zh', '[Blocked]', $refusal, ['Content Safety Guard']);
                return ['answer' => $refusal, 'sources' => ['Content Safety Guard'], 'blocked' => true];
            }
        }

        $parts = [];
        $sources = [];

        $wantsBooth = $this->matchesAny($qLower, ['展位', '摊位', '展区', '茶', '美食', 'ai', '潮剧', '商贸', 'booth', 'exhibition', 'tea', 'food', 'culinary', 'opera', 'zone', 'a01', 'a02', 'b01', 'b02', 'c01', 'c02', 'd01', 'd02']);
        $wantsEvent = $this->matchesAny($qLower, ['活动', '日程', '时间', '地点', '酒店', '晚宴', '讲堂', '半日游', '几号', 'event', 'schedule', 'date', 'venue', 'banquet', 'forum', 'tour', 'sunway', 'day', 'timeline']);
        $wantsGallery = $this->matchesAny($qLower, ['图库', '照片', '合照', '拍照', '上传', '人脸', '自拍', '聚类', '找照', 'gallery', 'photo', 'selfie', 'face', 'cluster', 'camera', 'upload']);

        if ($wantsBooth || (!$wantsEvent && !$wantsGallery)) {
            $allBooths = $this->booths->listBooths();
            $matched = array_values(array_filter($allBooths, static function (array $b) use ($qLower): bool {
                $hay = mb_strtolower($b['booth_code'] . ' ' . $b['name_zh'] . ' ' . $b['name_en'] . ' ' . $b['description_zh'] . ' ' . $b['description_en'] . ' ' . $b['category_name_zh'] . ' ' . $b['category_name_en']);
                foreach (preg_split('/[\s,，。？?]+/u', $qLower, -1, PREG_SPLIT_NO_EMPTY) ?: [] as $tok) {
                    if (mb_strlen($tok) >= 2 && str_contains($hay, $tok)) {
                        return true;
                    }
                }
                return false;
            }));
            $pick = $matched !== [] ? array_slice($matched, 0, 4) : array_slice($allBooths, 0, 4);
            $lines = array_map(static fn(array $b): string => $isEn
                ? sprintf('• [%s] %s (%s): %s', $b['booth_code'], $b['name_en'], $b['zone_name_en'], $b['highlights_en'] ?: $b['description_en'])
                : sprintf('・【%s】%s（%s）：%s', $b['booth_code'], $b['name_zh'], $b['zone_name_zh'], $b['highlights_zh'] ?: $b['description_zh']),
                $pick
            );
            $parts[] = ($isEn
                ? sprintf("Virtual Exhibition Booths (%d active):\n", count($allBooths))
                : sprintf("虚拟展位导览（共 %d 个展位）：\n", count($allBooths))) . implode("\n", $lines);
            $sources[] = $isEn ? 'Virtual Exhibition Directory' : '虚拟展位目录';
        }

        if ($wantsEvent) {
            $meta = $this->events->getMeta();
            $allEvents = $this->events->listEvents();
            $featured = array_values(array_filter($allEvents, static fn(array $e): bool => (int)$e['is_featured'] === 1));
            $pick = $featured !== [] ? $featured : array_slice($allEvents, 0, 4);
            $lines = array_map(static fn(array $e): string => $isEn
                ? sprintf('• %s %s — %s (%s)', $e['event_date'], $e['start_time'], $e['title_en'], $e['venue_name_en'])
                : sprintf('・%s %s — %s（%s）', $e['event_date'], $e['start_time'], $e['title_zh'], $e['venue_name_zh']),
                $pick
            );
            $dates = $meta['convention_dates'][$isEn ? 'en' : 'zh'] ?? '15–17 August 2027';
            $venue = $meta['convention_venue'][$isEn ? 'en' : 'zh'] ?? 'Sunway Resort Hotel';
            $parts[] = ($isEn
                ? "Event Overview ({$dates} · {$venue}):\n"
                : "大会活动资讯（{$dates} · {$venue}）：\n") . implode("\n", $lines);
            $sources[] = $isEn ? 'Event Programme & Venues' : '大会活动日程与会场';
        }

        if ($wantsGallery) {
            $photos = $this->gallery->listPhotos('latest');
            $clusters = $this->gallery->listClusters();
            $parts[] = $isEn
                ? sprintf(
                    'Smart Photo Gallery currently holds %d photo(s) across %d auto-clustered person group(s). Open the Gallery tab to upload or capture photos from your camera, click any person cluster pill to filter and highlight their face, or use "Selfie Face Sort" to rank your matching photos first.',
                    count($photos),
                    count($clusters)
                )
                : sprintf(
                    '智能照片图库目前收录 %d 张照片、自动识别 %d 个人物聚类。您可进入「智能图库」直接上传或现场拍照，点击人物聚类标签筛选并框选本人位置，或使用「自拍找我的合照」按人脸相似度一键置顶。',
                    count($photos),
                    count($clusters)
                );
            $sources[] = $isEn ? 'Smart Photo Gallery & Face Clusters' : '智能图库与人脸聚类';
        }

        $answer = implode("\n\n", $parts);
        $this->save($sessionId, $isEn ? 'en' : 'zh', $cleanQ, $answer, $sources);

        return ['answer' => $answer, 'sources' => $sources, 'blocked' => false];
    }

    /** @return list<array<string, mixed>> */
    public function history(string $sessionId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, question, answer, sources_json, created_at FROM chat_messages WHERE session_id = ? ORDER BY id ASC LIMIT 40'
        );
        $stmt->execute([$sessionId]);
        $rows = $stmt->fetchAll();
        return array_map(static fn(array $r): array => [
            'id' => (int)$r['id'],
            'question' => (string)$r['question'],
            'answer' => (string)$r['answer'],
            'sources' => json_decode((string)$r['sources_json'], true) ?: [],
            'created_at' => (string)$r['created_at'],
        ], $rows);
    }

    /** @param list<string> $sources */
    private function save(string $sessionId, string $lang, string $q, string $a, array $sources): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO chat_messages (session_id, lang, question, answer, sources_json) VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->execute([$sessionId, $lang, $q, $a, json_encode($sources, JSON_UNESCAPED_UNICODE)]);
    }

    /** @param list<string> $needles */
    private function matchesAny(string $haystack, array $needles): bool
    {
        foreach ($needles as $n) {
            if (str_contains($haystack, $n)) {
                return true;
            }
        }
        return false;
    }
}
