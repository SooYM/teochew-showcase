<?php
declare(strict_types=1);

namespace Teochew\Services;

use Teochew\Domain\RegistrationCatalog;
use Teochew\Repositories\PortalRepository;
use Teochew\Repositories\RegistrationRepository;
use Teochew\Repositories\SettingsRepository;

final class RagChatService
{
    /** Multi-language profanity / offensive word guard (ZH, EN, BM, Cantonese/Hokkien) */
    private const OFFENSIVE_PATTERNS = [
        // Chinese / Cantonese / Hokkien
        '操你', '草泥马', '肏', '他妈的', '她妈的', '妈的', '尼玛', '傻逼', '煞笔', '沙雕', '二逼', '装逼', '牛逼',
        '滚蛋', '去死', '死全家', '全家死', '婊子', '妓女', '贱人', '贱货', '畜生', '垃圾人', '人渣', '智障', '脑残',
        '鸡巴', 'jb', '逼养', '屌你', '叼你', '扑街', '仆街', '冚家', '咸家铲', '干你娘', '干你', '靠北', '妈逼',
        // English
        'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch', 'asshole', 'bastard',
        'cunt', 'dickhead', 'pussy', 'slut', 'whore', 'retard', 'retarded', 'nigger', 'faggot', 'kill yourself', 'kys',
        // Malay / local slurs
        'pukimak', 'kimak', 'lancau', 'lanjiao', 'kanina', 'cheebye', 'bangsat', 'celaka', 'sundal', 'babi', 'bodoh',
    ];

    /** Keywords indicating privileged admin-only queries */
    private const ADMIN_ONLY_PATTERNS = [
        '总收入', '总费用', '多少钱', '收了多少', '所有代表', '全部代表', '全部名单', '名单导出',
        '身份证', '手机号', '电话号码', '谁报名', '哪间属会', '未付款', '待审核', '管理员备注', '后台数据', '签到总人数',
        'revenue', 'total fee', 'all delegates', 'delegate list', 'ic number', 'phone number',
        'pending payment', 'admin notes', 'all registrations', 'financial', 'export csv', 'attendance report',
    ];

    public function __construct(
        private readonly PortalRepository $portalRepo,
        private readonly RegistrationRepository $regRepo,
        private readonly SettingsRepository $settingsRepo
    ) {
    }

    /**
     * Executes strict Role-Based Retrieval-Augmented Generation (RBAC-RAG).
     *
     * @param array<string, mixed>|null $member
     * @param array<string, mixed>|null $admin
     * @return array{answer: string, sources: list<string>, blocked_by_rbac: bool, role: string}
     */
    public function answer(string $question, string $lang, ?array $member, ?array $admin, string $sessionId = 'default'): array
    {
        $isAdmin = $admin !== null;
        $role = $isAdmin
            ? (string)($admin['role'] ?? 'admin')
            : ($member !== null ? 'member' : 'guest');
        $actorId = $isAdmin
            ? (int)$admin['id']
            : ($member !== null ? (int)$member['id'] : null);

        $qLower = mb_strtolower(trim($question));
        $isEn = ($lang === 'en');

        // 0. Multi-language Offensive Word / Profanity Guard (blocks before cache or LLM)
        if ($this->containsOffensiveLanguage($qLower)) {
            $refusal = $isEn
                ? 'Please keep the conversation respectful. Offensive or abusive language is blocked by the convention assistant.'
                : '请文明用语。系统已拦截不当或冒犯性词汇，请重新提出与大会相关的问题。';
            $this->portalRepo->saveChatMessage($role, $actorId, '[Blocked Offensive Input]', $refusal, ['Content Safety Guard'], true, $sessionId);
            return [
                'answer' => $refusal,
                'sources' => ['Content Safety Guard'],
                'blocked_by_rbac' => true,
                'role' => $role,
                'cached' => false,
                'cache_hits' => 0,
            ];
        }

        // 1. Server-side RBAC Guard: block normal users / guests from querying admin-only data
        if (!$isAdmin && $this->matchesAdminOnly($qLower)) {
            $refusal = $isEn
                ? "Access Restricted (Role: {$role}): You are only permitted to query public convention details, booth directory, schedules, and your own QR/attendance records. Financial totals, delegate rosters, personal IC/phone data, and admin analytics require an Admin or Superadmin account."
                : "权限受限（当前角色：{$role}）：普通用户仅可查询大会公开议程、酒店与收费标准、展位导览及您本人的二维码与签到状态。总费用统计、全部代表名单、他人身份证/手机号及财务审核数据仅限管理员（Admin / Superadmin）查询。";

            $this->portalRepo->saveChatMessage($role, $actorId, $question, $refusal, ['RBAC Policy Guard'], true, $sessionId);
            return [
                'answer' => $refusal,
                'sources' => ['RBAC Policy Guard'],
                'blocked_by_rbac' => true,
                'role' => $role,
            ];
        }

        // 2. Role-scoped document retrieval
        $visibilities = ['public'];
        if ($member !== null || $isAdmin) {
            $visibilities[] = 'member';
        }
        if ($isAdmin) {
            $visibilities[] = 'admin';
        }

        $docs = $this->portalRepo->listRagDocuments($visibilities);
        $scoredDocs = [];
        foreach ($docs as $doc) {
            $haystack = mb_strtolower(
                $doc['title_zh'] . ' ' . $doc['title_en'] . ' ' . $doc['tags'] . ' ' . $doc['content_zh'] . ' ' . $doc['content_en']
            );
            $score = $this->keywordScore($qLower, $haystack);
            if ($score > 0) {
                $scoredDocs[] = ['doc' => $doc, 'score' => $score];
            }
        }
        usort($scoredDocs, static fn(array $a, array $b): int => $b['score'] <=> $a['score']);
        $topDocs = array_slice($scoredDocs, 0, 3);

        $sources = [];
        $parts = [];

        $isPersonalQuery = false;
        $isAdminLiveQuery = false;
        // 3. Live SQL RAG Context (Admin/Superadmin gets full live metrics + per-affiliate breakdown; Member gets own status)
        if ($isAdmin) {
            $convStats = $this->regRepo->dashboardStats();
            $portalStats = $this->portalRepo->portalSummaryStats();
            $matchedAffiliates = $this->regRepo->adminMatchAffiliatesInQuestion($question);
            $wantsStats = $matchedAffiliates !== [] || $this->matchesAny($qLower, [
                '统计', '数据', '多少', '几人', '几位', '总', '费用', '收入', '人数', '签到', '展位', '分析', '报名', '审核',
                '属会', '会馆', '公会', '名单', '代表', '列席', '付款', '未付', '酒店', '晚宴', '论坛', '批次',
                'stat', 'total', 'how many', 'count', 'fee', 'revenue', 'attendance', 'booth', 'onnx', 'summary', 'report',
                'affiliate', 'association', 'society', 'delegate', 'payment', 'pending', 'verified', 'hotel',
            ]);
            if ($wantsStats || $topDocs === []) {
                $isAdminLiveQuery = true;
                $sources[] = $isEn ? 'Live Convention Statistics (Per-Affiliate)' : '大会实时报名与属会明细';

                // 3a. Specific affiliate(s) mentioned in the admin's question (reports exact count including 0)
                if ($matchedAffiliates !== []) {
                    $affQueryLines = [];
                    foreach ($matchedAffiliates as $ma) {
                        if ($isEn) {
                            $line = sprintf(
                                "- %s: %d active batch(es), %d registered delegate(s) (Central: %d, Youth: %d, Women: %d, Observers: %d), total fees RM %.2f (verified batches: %d, pending payment: %d, cancelled: %d).",
                                $ma['affiliate_name'],
                                $ma['active_batches'],
                                $ma['total_delegates'],
                                $ma['central_committee'],
                                $ma['youth_committee'],
                                $ma['women_committee'],
                                $ma['observers'],
                                $ma['grand_total_rm'],
                                $ma['verified_batches'],
                                $ma['pending_payment_batches'],
                                $ma['cancelled_batches']
                            );
                        } else {
                            $line = sprintf(
                                "・%s：有效报名批次 %d 份，已报名参会代表 %d 位（中委 %d / 青年团 %d / 妇女组 %d / 列席 %d），应收总费用 RM %.2f（已核实 %d 份，待付款 %d 份，已取消 %d 份）。",
                                $ma['affiliate_name'],
                                $ma['active_batches'],
                                $ma['total_delegates'],
                                $ma['central_committee'],
                                $ma['youth_committee'],
                                $ma['women_committee'],
                                $ma['observers'],
                                $ma['grand_total_rm'],
                                $ma['verified_batches'],
                                $ma['pending_payment_batches'],
                                $ma['cancelled_batches']
                            );
                        }
                        if (!empty($ma['sample_delegates'])) {
                            $names = array_map(
                                static fn(array $d): string => (string)$d['name_zh'] . '(' . (string)$d['convention_position'] . ')',
                                array_slice($ma['sample_delegates'], 0, 8)
                            );
                            $line .= ($isEn ? ' Delegates: ' : ' 代表示例：') . implode('、', $names);
                        }
                        $affQueryLines[] = $line;
                    }
                    $parts[] = ($isEn ? "[Specific Affiliate Lookup]\n" : "【指定属会实时查询结果】\n") . implode("\n", $affQueryLines);
                }

                // 3b. Complete per-affiliate registration breakdown for all active affiliates
                $breakdown = $this->regRepo->adminAffiliateBreakdown();
                if ($breakdown !== []) {
                    $bdLines = [];
                    foreach ($breakdown as $b) {
                        $bdLines[] = $isEn
                            ? sprintf(
                                "- %s: %d delegate(s) (%d observers), %d batch(es), RM %.2f (verified: %d, pending payment: %d)",
                                $b['affiliate_name'],
                                (int)$b['total_delegates'],
                                (int)$b['total_observers'],
                                (int)$b['batch_count'],
                                (float)$b['total_grand_rm'],
                                (int)$b['verified_batches'],
                                (int)$b['pending_payment_batches']
                            )
                            : sprintf(
                                "・%s：%d 位代表（含列席 %d 位），%d 批次，应收 RM %.2f（已核实 %d，待付款 %d）",
                                $b['affiliate_name'],
                                (int)$b['total_delegates'],
                                (int)$b['total_observers'],
                                (int)$b['batch_count'],
                                (float)$b['total_grand_rm'],
                                (int)$b['verified_batches'],
                                (int)$b['pending_payment_batches']
                            );
                    }
                    $parts[] = ($isEn
                        ? "[Complete Per-Affiliate Active Breakdown (" . count($breakdown) . " affiliate(s) registered; all other affiliates currently have 0 delegates)]\n"
                        : "【全部已报名属会明细（共 " . count($breakdown) . " 个属会已有有效报名；其余未列出的属会目前有效报名人数均为 0 位）】\n")
                        . implode("\n", $bdLines);
                } else {
                    $parts[] = $isEn
                        ? "[Complete Per-Affiliate Active Breakdown] Currently 0 affiliates have active registrations."
                        : "【全部已报名属会明细】目前尚无任何属会提交有效报名（全部属会均为 0 位）。";
                }

                // 3c. Overall convention totals
                $parts[] = $isEn
                    ? sprintf(
                        "[Overall Live Totals] Active registration batches: %d, total registered delegates: %d (%d observers), total fees RM %.2f (paid OCR RM %.2f, pending payment RM %.2f, verified %d, pending slips %d). Featured events: Welcome Dinner %d, AI Forum %d, Gala Dinner %d. Check-ins: %d, enrolled faces: %d, active virtual booths: %d.",
                        (int)($convStats['total_registrations'] ?? 0),
                        (int)($convStats['total_delegates'] ?? 0),
                        (int)($convStats['total_observers'] ?? 0),
                        (float)($convStats['total_fees_rm'] ?? 0),
                        (float)($convStats['total_ocr_paid_rm'] ?? 0),
                        (float)($convStats['total_pending_payment_rm'] ?? 0),
                        (int)($convStats['verified_count'] ?? 0),
                        (int)($convStats['pending_payment_count'] ?? 0),
                        (int)($convStats['banquet_a_delegates'] ?? 0),
                        (int)($convStats['forum_ai_delegates'] ?? 0),
                        (int)($convStats['banquet_b_delegates'] ?? 0),
                        $portalStats['total_attendance_checkins'],
                        $portalStats['total_face_enrolled'],
                        $portalStats['total_booths']
                    )
                    : sprintf(
                        "【大会总览实时统计】有效属会报名批次：%d 份，已报名参会代表总计：%d 位（含列席代表 %d 位），应收总费用：RM %.2f（已收汇款单 RM %.2f，尚欠待付 RM %.2f，已核实 %d 份，待付款 %d 份）。重点活动：接风宴 %d 位、AI 大讲堂 %d 位、周年晚宴 %d 位。现场服务：已录入人脸 %d 位，累计签到 %d 次，展位 %d 个。",
                        (int)($convStats['total_registrations'] ?? 0),
                        (int)($convStats['total_delegates'] ?? 0),
                        (int)($convStats['total_observers'] ?? 0),
                        (float)($convStats['total_fees_rm'] ?? 0),
                        (float)($convStats['total_ocr_paid_rm'] ?? 0),
                        (float)($convStats['total_pending_payment_rm'] ?? 0),
                        (int)($convStats['verified_count'] ?? 0),
                        (int)($convStats['pending_payment_count'] ?? 0),
                        (int)($convStats['banquet_a_delegates'] ?? 0),
                        (int)($convStats['forum_ai_delegates'] ?? 0),
                        (int)($convStats['banquet_b_delegates'] ?? 0),
                        $portalStats['total_face_enrolled'],
                        $portalStats['total_attendance_checkins'],
                        $portalStats['total_booths']
                    );
            }
        } elseif ($member !== null && $this->matchesAny($qLower, ['我的', '签到', '二维码', 'my', 'qr', 'check-in', 'attendance', 'status'])) {
            $isPersonalQuery = true;
            $myLogs = $this->portalRepo->listAttendanceLogs((int)$member['id']);
            $hasFace = $this->portalRepo->findFaceEnrollment((int)$member['id']) !== null;
            $sources[] = $isEn ? 'Your Personal Member Profile' : '您的个人会员档案';
            $parts[] = $isEn
                ? sprintf(
                    "Your Member Profile (%s · %s): Face enrollment is %s. You have completed %d attendance check-in(s).",
                    $member['member_code'],
                    $member['display_name'],
                    $hasFace ? 'Active' : 'Not enrolled yet',
                    count($myLogs)
                )
                : sprintf(
                    "您的会员档案（%s · %s）：人脸特征%s，已完成 %d 场次签到。",
                    $member['member_code'],
                    $member['display_name'],
                    $hasFace ? '已录入' : '尚未录入',
                    count($myLogs)
                );
        }

        // Booth directory retrieval if user asks about booths
        if ($this->matchesAny($qLower, ['展位', '摊位', '茶', '美食', 'ai', '商贸', '潮剧', 'booth', 'exhibition', 'tea', 'food'])) {
            $booths = $this->portalRepo->listBooths();
            $boothLines = [];
            foreach (array_slice($booths, 0, 5) as $b) {
                $boothLines[] = $isEn
                    ? "{$b['booth_code']} {$b['name_en']} ({$b['zone']})"
                    : "{$b['booth_code']} {$b['name_zh']}（{$b['zone']}）";
            }
            if ($boothLines !== []) {
                $sources[] = $isEn ? 'Exhibition Booth Directory' : '大会展位名录';
                $parts[] = ($isEn ? "Featured Exhibition Booths: " : "大会主要展位：") . implode('；', $boothLines) . '。';
            }
        }

        foreach ($topDocs as $item) {
            $d = $item['doc'];
            $sources[] = $isEn ? (string)$d['title_en'] : (string)$d['title_zh'];
            $parts[] = $isEn ? (string)$d['content_en'] : (string)$d['content_zh'];
        }

        if ($parts === []) {
            $parts[] = $isEn
                ? "I can help with 2027 Teochew National Convention dates (15–17 Aug 2027, Sunway Resort Hotel), fees (RM150 observer, RM597/RM397 hotel packages), featured banquets/AI Forum, exhibition booths, and your personal QR/facial check-in."
                : "我可以为您解答 2027 马潮联全国代表大会的日期地点（2027年8月15日–17日，Sunway Resort Hotel）、报名与酒店费用（列席 RM150，酒店 RM597/RM397）、三大重点活动、展位分布，以及您的个人二维码与人脸签到指南。";
            $sources[] = $isEn ? 'Convention Help Index' : '大会问答索引';
        }

        $fallbackAnswer = implode("\n\n", $parts);
        $sources = array_values(array_unique($sources));

        $visibilityTier = $isAdmin ? 'admin' : ($member !== null ? 'member' : 'public');
        $cacheScope = "general:{$visibilityTier}:{$lang}";
        $resolved = $this->resolveAnswerWithCache($question, $fallbackAnswer, $sources, $cacheScope, $role, $lang, $isEn, !$isPersonalQuery && !$isAdminLiveQuery);
        $answer = $resolved['answer'];
        $sources = $resolved['sources'];

        $this->portalRepo->saveChatMessage($role, $actorId, $question, $answer, $sources, false, $sessionId);

        return [
            'answer' => $answer,
            'sources' => $sources,
            'blocked_by_rbac' => false,
            'role' => $role,
            'cached' => $resolved['cached'],
            'cache_hits' => $resolved['cache_hits'],
        ];
    }

    /**
     * Dedicated Exhibition Booth RAG Assistant (supports both all-booth discovery and single-booth Q&A).
     *
     * @param array<string, mixed>|null $member
     * @param array<string, mixed>|null $admin
     * @return array{answer: string, sources: list<string>, matched_booths: list<array<string, mixed>>, role: string}
     */
    public function answerBooth(string $question, string $lang, ?int $boothId, ?array $member, ?array $admin): array
    {
        $isAdmin = $admin !== null;
        $role = $isAdmin
            ? (string)($admin['role'] ?? 'admin')
            : ($member !== null ? 'member' : 'guest');
        $actorId = $isAdmin
            ? (int)$admin['id']
            : ($member !== null ? (int)$member['id'] : null);
        $isEn = ($lang === 'en');
        $qLower = mb_strtolower(trim($question));

        if ($this->containsOffensiveLanguage($qLower)) {
            $refusal = $isEn
                ? 'Please keep the conversation respectful. Offensive language is blocked.'
                : '请文明用语。系统已拦截不当或冒犯性词汇。';
            return [
                'answer' => $refusal,
                'sources' => ['Content Safety Guard'],
                'matched_booths' => [],
                'role' => $role,
                'cached' => false,
                'cache_hits' => 0,
            ];
        }

        $allBooths = $this->portalRepo->listBooths();
        $focusedBooth = null;
        if ($boothId !== null && $boothId > 0) {
            foreach ($allBooths as $b) {
                if ((int)$b['id'] === $boothId) {
                    $focusedBooth = $b;
                    break;
                }
            }
        }

        // Score all booths against the user's question
        $scored = [];
        foreach ($allBooths as $b) {
            $haystack = mb_strtolower(
                "{$b['booth_code']} {$b['name_zh']} {$b['name_en']} {$b['category']} {$b['zone']} {$b['description_zh']} {$b['description_en']} {$b['highlights_zh']} {$b['highlights_en']}"
            );
            $score = $this->keywordScore($qLower, $haystack);
            if ($focusedBooth !== null && (int)$b['id'] === (int)$focusedBooth['id']) {
                $score += 20;
            }
            if ($score > 0) {
                $scored[] = ['booth' => $b, 'score' => $score];
            }
        }
        usort($scored, static fn(array $a, array $b): int => $b['score'] <=> $a['score']);

        $matchedBooths = array_map(static fn(array $x): array => $x['booth'], array_slice($scored, 0, 3));
        if ($matchedBooths === [] && $focusedBooth !== null) {
            $matchedBooths = [$focusedBooth];
        }
        if ($matchedBooths === []) {
            $matchedBooths = array_slice($allBooths, 0, 4);
        }

        $sources = [];
        $parts = [];

        if ($focusedBooth !== null) {
            $sources[] = "{$focusedBooth['booth_code']} " . ($isEn ? $focusedBooth['name_en'] : $focusedBooth['name_zh']);
            $parts[] = $isEn
                ? sprintf(
                    "[%s %s] Location: %s.\nOverview: %s\nHighlights: %s.",
                    $focusedBooth['booth_code'],
                    $focusedBooth['name_en'],
                    $focusedBooth['zone'],
                    $focusedBooth['description_en'],
                    $focusedBooth['highlights_en']
                )
                : sprintf(
                    "【%s %s】\n展位位置：%s\n展位简介：%s\n特色亮点：%s",
                    $focusedBooth['booth_code'],
                    $focusedBooth['name_zh'],
                    $focusedBooth['zone'],
                    $focusedBooth['description_zh'],
                    $focusedBooth['highlights_zh']
                );
            $siblings = array_values(array_filter(
                $allBooths,
                static fn(array $b): bool => (int)$b['id'] !== (int)$focusedBooth['id'] && $b['category'] === $focusedBooth['category']
            ));
            if ($siblings !== []) {
                $sibNames = array_map(
                    static fn(array $s): string => $isEn
                        ? "{$s['booth_code']} {$s['name_en']} ({$s['zone']})"
                        : "{$s['booth_code']} {$s['name_zh']}（{$s['zone']}）",
                    $siblings
                );
                $parts[] = ($isEn ? 'Related booths in the same category: ' : '同分类推荐展位：') . implode('；', $sibNames);
            }
        } else {
            $lines = [];
            foreach ($matchedBooths as $b) {
                $sources[] = "{$b['booth_code']} " . ($isEn ? $b['name_en'] : $b['name_zh']);
                $lines[] = $isEn
                    ? sprintf("• %s %s (%s): %s [Highlights: %s]", $b['booth_code'], $b['name_en'], $b['zone'], $b['description_en'], $b['highlights_en'])
                    : sprintf("• %s %s（%s）：%s【亮点：%s】", $b['booth_code'], $b['name_zh'], $b['zone'], $b['description_zh'], $b['highlights_zh']);
            }
            $parts[] = ($isEn ? "Matched Exhibition Booths:\n" : "为您检索到以下大会展位：\n") . implode("\n", $lines);
        }

        // Prioritize admin-uploaded RAG docs explicitly linked to this booth (booth:{id} or booth_code)
        $visibilities = $isAdmin ? ['public', 'member', 'admin'] : ($member !== null ? ['public', 'member'] : ['public']);
        $docs = $this->portalRepo->listRagDocuments($visibilities);
        $linkedDocs = [];
        $otherDocs = [];
        $boothTagNeedle = $focusedBooth !== null ? 'booth:' . (int)$focusedBooth['id'] : '';
        $boothCodeNeedle = $focusedBooth !== null ? mb_strtolower((string)$focusedBooth['booth_code']) : '';

        foreach ($docs as $doc) {
            $tagLower = mb_strtolower((string)$doc['tags']);
            $haystack = mb_strtolower($doc['title_zh'] . ' ' . $doc['title_en'] . ' ' . $doc['tags'] . ' ' . $doc['content_zh'] . ' ' . $doc['content_en']);
            if (
                $focusedBooth !== null &&
                (
                    ($boothTagNeedle !== '' && str_contains($tagLower, $boothTagNeedle)) ||
                    ($boothCodeNeedle !== '' && preg_match('/\b' . preg_quote($boothCodeNeedle, '/') . '\b/u', $tagLower) === 1)
                )
            ) {
                $linkedDocs[] = [
                    'doc' => $doc,
                    'score' => 50 + $this->keywordScore($qLower, $haystack),
                ];
            } else {
                $sc = $this->keywordScore($qLower, $haystack);
                if ($sc >= 3) {
                    $otherDocs[] = ['doc' => $doc, 'score' => $sc];
                }
            }
        }
        usort($linkedDocs, static fn(array $a, array $b): int => $b['score'] <=> $a['score']);
        usort($otherDocs, static fn(array $a, array $b): int => $b['score'] <=> $a['score']);

        $selectedDocs = array_slice($linkedDocs, 0, 3);
        if ($selectedDocs === [] && $otherDocs !== []) {
            $selectedDocs = array_slice($otherDocs, 0, 1);
        }

        foreach ($selectedDocs as $entry) {
            $doc = $entry['doc'];
            $title = $isEn ? (string)$doc['title_en'] : (string)$doc['title_zh'];
            $content = $isEn ? (string)$doc['content_en'] : (string)$doc['content_zh'];
            $sources[] = $title;
            $parts[] = ($isEn ? "[Booth Document: {$title}]\n" : "【展位专属文档：{$title}】\n") . $content;
        }

        $fallbackAnswer = implode("\n\n", $parts);
        $sources = array_values(array_unique($sources));

        $boothKey = $focusedBooth !== null ? (string)(int)$focusedBooth['id'] : 'all';
        $cacheScope = "booth:{$boothKey}:{$lang}";
        $resolved = $this->resolveAnswerWithCache($question, $fallbackAnswer, $sources, $cacheScope, $role, $lang, $isEn, true);
        $answer = $resolved['answer'];
        $sources = $resolved['sources'];

        $this->portalRepo->saveChatMessage($role, $actorId, '[Booth RAG] ' . $question, $answer, $sources, false);

        return [
            'answer' => $answer,
            'sources' => $sources,
            'matched_booths' => $matchedBooths,
            'role' => $role,
            'cached' => $resolved['cached'],
            'cache_hits' => $resolved['cache_hits'],
        ];
    }

    /**
     * Dedicated Convention Event RAG Assistant scoped to a single event/activity and its admin-uploaded documents.
     *
     * @param array<string, mixed>|null $member
     * @param array<string, mixed>|null $admin
     * @return array{answer: string, sources: list<string>, role: string}
     */
    public function answerEvent(string $question, string $lang, string $eventId, string $eventTitle, ?array $member, ?array $admin): array
    {
        $isAdmin = $admin !== null;
        $role = $isAdmin
            ? (string)($admin['role'] ?? 'admin')
            : ($member !== null ? 'member' : 'guest');
        $actorId = $isAdmin
            ? (int)$admin['id']
            : ($member !== null ? (int)$member['id'] : null);
        $isEn = ($lang === 'en');
        $qLower = mb_strtolower(trim($question));
        $cleanEventId = trim($eventId);

        if ($this->containsOffensiveLanguage($qLower)) {
            $refusal = $isEn
                ? 'Please keep the conversation respectful. Offensive language is blocked.'
                : '请文明用语。系统已拦截不当或冒犯性词汇。';
            return [
                'answer' => $refusal,
                'sources' => ['Content Safety Guard'],
                'role' => $role,
                'cached' => false,
                'cache_hits' => 0,
            ];
        }

        $eventMeta = null;
        foreach (RegistrationCatalog::activities() as $act) {
            if ($act['id'] === $cleanEventId) {
                $eventMeta = $act;
                break;
            }
        }

        $resolvedTitle = $eventTitle !== '' ? $eventTitle : (string)($eventMeta['label'] ?? $cleanEventId);
        $featuredInfo = [
            'act_12' => [
                'zh' => '时间：2027年8月16日 6:30 P.M. 入席 / 7:00 P.M. 准时开席 · 地点：Grand Ballroom, Sunway Resort Hotel, Level 15',
                'en' => 'Time: 16 Aug 2027, 6:30 P.M. Seating / 7:00 P.M. Start · Venue: Grand Ballroom, Sunway Resort Hotel, Level 15',
            ],
            'act_16' => [
                'zh' => '时间：2027年8月17日 2:00 P.M. 主题论坛 · 地点：Lagoon 2, Sunway Resort Hotel, Level 15',
                'en' => 'Time: 17 Aug 2027, 2:00 P.M. Keynote Forum · Venue: Lagoon 2, Sunway Resort Hotel, Level 15',
            ],
            'act_18' => [
                'zh' => '时间：2027年8月17日 6:30 P.M. 入席 / 7:00 P.M. 准时开席 · 地点：Grand Ballroom, Sunway Resort Hotel, Level 15',
                'en' => 'Time: 17 Aug 2027, 6:30 P.M. Seating / 7:00 P.M. Start · Venue: Grand Ballroom, Sunway Resort Hotel, Level 15',
            ],
        ];

        $sources = [$resolvedTitle];
        $parts = [
            ($isEn ? "[Convention Event: {$resolvedTitle}]" : "【大会活动：{$resolvedTitle}】")
            . (isset($featuredInfo[$cleanEventId])
                ? "\n" . $featuredInfo[$cleanEventId][$isEn ? 'en' : 'zh']
                : ($isEn ? "\nVenue: Sunway Resort Hotel, Kuala Lumpur (15–17 August 2027)" : "\n地点：吉隆坡双威度假酒店 Sunway Resort Hotel（2027年8月15日–17日）")),
        ];

        // Retrieve admin-uploaded RAG docs linked specifically to event:{eventId}
        $visibilities = $isAdmin ? ['public', 'member', 'admin'] : ($member !== null ? ['public', 'member'] : ['public']);
        $docs = $this->portalRepo->listRagDocuments($visibilities);
        $eventTagNeedle = 'event:' . mb_strtolower($cleanEventId);
        $linkedDocs = [];
        $otherDocs = [];

        foreach ($docs as $doc) {
            $tagLower = mb_strtolower((string)$doc['tags']);
            $haystack = mb_strtolower($doc['title_zh'] . ' ' . $doc['title_en'] . ' ' . $doc['tags'] . ' ' . $doc['content_zh'] . ' ' . $doc['content_en']);
            if ($cleanEventId !== '' && str_contains($tagLower, $eventTagNeedle)) {
                $linkedDocs[] = [
                    'doc' => $doc,
                    'score' => 50 + $this->keywordScore($qLower, $haystack),
                ];
            } else {
                $sc = $this->keywordScore($qLower . ' ' . mb_strtolower($resolvedTitle), $haystack);
                if ($sc >= 4) {
                    $otherDocs[] = ['doc' => $doc, 'score' => $sc];
                }
            }
        }
        usort($linkedDocs, static fn(array $a, array $b): int => $b['score'] <=> $a['score']);
        usort($otherDocs, static fn(array $a, array $b): int => $b['score'] <=> $a['score']);

        $selectedDocs = array_slice($linkedDocs, 0, 4);
        if ($selectedDocs === [] && $otherDocs !== []) {
            $selectedDocs = array_slice($otherDocs, 0, 2);
        }

        foreach ($selectedDocs as $entry) {
            $doc = $entry['doc'];
            $title = $isEn ? (string)$doc['title_en'] : (string)$doc['title_zh'];
            $content = $isEn ? (string)$doc['content_en'] : (string)$doc['content_zh'];
            $sources[] = $title;
            $parts[] = ($isEn ? "[Event Document: {$title}]\n" : "【活动专属文档：{$title}】\n") . $content;
        }

        $fallbackAnswer = implode("\n\n", $parts);
        $sources = array_values(array_unique($sources));

        $cacheScope = "event:" . ($cleanEventId !== '' ? $cleanEventId : 'general') . ":{$lang}";
        $resolved = $this->resolveAnswerWithCache($question, $fallbackAnswer, $sources, $cacheScope, $role, $lang, $isEn, true);
        $answer = $resolved['answer'];
        $sources = $resolved['sources'];

        $this->portalRepo->saveChatMessage($role, $actorId, "[Event RAG:{$cleanEventId}] " . $question, $answer, $sources, false);

        return [
            'answer' => $answer,
            'sources' => $sources,
            'role' => $role,
            'cached' => $resolved['cached'],
            'cache_hits' => $resolved['cache_hits'],
        ];
    }

    /**
     * Transcribes short spoken audio (Mandarin, Cantonese, English, Malay, Tamil, or code-switched)
     * via Gemini multimodal generateContent so auto-language voice input works across all dialects & mobile browsers.
     *
     * @return array{ok: bool, transcript: string, locale: string, error?: string}
     */
    public function transcribeAudio(string $base64Audio, string $mimeType, string $preferredLocale = 'auto'): array
    {
        if (!function_exists('curl_init')) {
            return ['ok' => false, 'transcript' => '', 'locale' => 'zh-CN', 'error' => 'cURL unavailable'];
        }
        $settings = $this->settingsRepo->all();
        $provider = strtolower(trim((string)($settings['llm_provider'] ?? 'local')));
        $apiKey = trim((string)($settings['llm_api_key'] ?? ''));
        $model = trim((string)($settings['llm_model'] ?? ''));
        if ($apiKey === '' || $provider !== 'gemini') {
            return ['ok' => false, 'transcript' => '', 'locale' => 'zh-CN', 'error' => 'Gemini audio transcription not configured'];
        }

        $cleanMime = strtolower(trim(explode(';', $mimeType)[0]));
        $allowedMimes = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/x-m4a', 'audio/aac'];
        if (!in_array($cleanMime, $allowedMimes, true)) {
            $cleanMime = 'audio/webm';
        }
        if ($cleanMime === 'audio/x-m4a') {
            $cleanMime = 'audio/mp4';
        }

        $localeHint = match ($preferredLocale) {
            'zh-HK' => 'The speaker is likely speaking Cantonese (廣東話/粤语). Transcribe faithfully in Cantonese/Traditional Chinese.',
            'en-US' => 'The speaker is likely speaking English. Transcribe faithfully in English.',
            'zh-CN' => 'The speaker is likely speaking Mandarin Chinese. Transcribe faithfully in Simplified Chinese.',
            'ms-MY' => 'The speaker is likely speaking Bahasa Melayu. Transcribe faithfully in Malay.',
            'ta-IN' => 'The speaker is likely speaking Tamil. Transcribe faithfully in Tamil.',
            default => 'The speaker may speak Mandarin Chinese, Cantonese (廣東話), English, Bahasa Melayu, Tamil, or mixed code-switching (e.g. Cantonese + English). Auto-detect the spoken language and transcribe faithfully in the ORIGINAL spoken language without translating.',
        };

        $prompt = "Transcribe this short user voice command/question for the 2027 Malaysia Teochew National Convention web app. "
            . "{$localeHint} "
            . "Return ONLY raw JSON with no markdown fences: {\"transcript\":\"...\",\"locale\":\"zh-CN|zh-HK|en-US|ms-MY|ta-IN\"}. "
            . "If silent or no intelligible speech, return {\"transcript\":\"\",\"locale\":\"zh-CN\"}.";

        $m = $model !== '' ? $model : 'gemini-3.5-flash-lite';
        $mClean = preg_replace('/^models\//', '', $m) ?? $m;
        if (str_contains(strtolower($mClean), 'live')) {
            $mClean = 'gemini-3.5-flash-lite';
        }
        $candidates = array_values(array_unique([$mClean, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash']));
        $payload = [
            'contents' => [[
                'parts' => [
                    ['text' => $prompt],
                    [
                        'inline_data' => [
                            'mime_type' => $cleanMime,
                            'data' => $base64Audio,
                        ],
                    ],
                ],
            ]],
            'generationConfig' => [
                'temperature' => 0.0,
                'maxOutputTokens' => 160,
            ],
        ];

        foreach ($candidates as $candModel) {
            try {
                $url = "https://generativelanguage.googleapis.com/v1beta/models/{$candModel}:generateContent?key=" . urlencode($apiKey);
                $res = $this->curlPostJson($url, $payload, []);
                $rawText = $res['candidates'][0]['content']['parts'][0]['text'] ?? null;
                if (!is_string($rawText) || trim($rawText) === '') {
                    continue;
                }
                $cleaned = trim(preg_replace('/^```(?:json)?\s*|\s*```$/m', '', trim($rawText)) ?? $rawText);
                $parsed = json_decode($cleaned, true);
                if (is_array($parsed)) {
                    $transcript = trim((string)($parsed['transcript'] ?? ''));
                    $loc = (string)($parsed['locale'] ?? 'zh-CN');
                    if (!in_array($loc, ['zh-CN', 'zh-HK', 'en-US', 'ms-MY', 'ta-IN'], true)) {
                        $loc = 'zh-CN';
                    }
                    return ['ok' => true, 'transcript' => $transcript, 'locale' => $loc];
                }
                // Fallback if model returned plain text transcript
                return ['ok' => true, 'transcript' => trim($cleaned, " \t\n\r\"'"), 'locale' => $preferredLocale !== 'auto' ? $preferredLocale : 'zh-CN'];
            } catch (\Throwable $e) {
                error_log('[Teochew2027 Voice Transcribe] ' . $e->getMessage());
            }
        }

        return ['ok' => false, 'transcript' => '', 'locale' => 'zh-CN', 'error' => 'Audio transcription failed'];
    }

    /**
     * Checks DB semantic cache before invoking the LLM, saving input & output tokens for repeated or similar questions.
     *
     * @param list<string> $sources
     * @return array{answer: string, sources: list<string>, cached: bool, cache_hits: int}
     */
    private function resolveAnswerWithCache(
        string $question,
        string $fallbackAnswer,
        array $sources,
        string $cacheScope,
        string $role,
        string $lang,
        bool $isEn,
        bool $allowCache
    ): array {
        $normalized = $this->normalizeQueryForCache($question);
        $tokens = $this->extractSimilarityTokens($normalized);
        $queryHash = hash('sha256', $cacheScope . '|' . $normalized);
        $contextHash = hash('sha256', $fallbackAnswer);

        if ($allowCache && $normalized !== '') {
            $cached = $this->portalRepo->findCachedRagAnswer($cacheScope, $queryHash, $contextHash, $tokens, 0.56);
            if ($cached !== null && trim($cached['answer']) !== '') {
                $cachedSources = $cached['sources'] !== [] ? $cached['sources'] : $sources;
                $badge = $isEn ? 'Smart Cache (Token Saved)' : '智能缓存复用（节省 Token）';
                if (!in_array($badge, $cachedSources, true)) {
                    $cachedSources[] = $badge;
                }
                return [
                    'answer' => $cached['answer'],
                    'sources' => $cachedSources,
                    'cached' => true,
                    'cache_hits' => (int)$cached['hit_count'],
                ];
            }
        }

        $llmAnswer = $this->synthesizeWithLlm($question, $fallbackAnswer, $role, $isEn);
        $answer = $llmAnswer !== null ? $llmAnswer : $fallbackAnswer;
        if ($llmAnswer !== null) {
            $sources[] = 'AI LLM Synthesis';
        }

        if ($allowCache && $normalized !== '' && trim($answer) !== '') {
            $this->portalRepo->saveCachedRagAnswer(
                $cacheScope,
                $lang,
                $queryHash,
                $normalized,
                $tokens,
                $answer,
                $sources,
                $contextHash
            );
        }

        return [
            'answer' => $answer,
            'sources' => array_values(array_unique($sources)),
            'cached' => false,
            'cache_hits' => 0,
        ];
    }

    private function normalizeQueryForCache(string $question): string
    {
        $q = mb_strtolower(trim($question));
        // Strip polite filler phrases so paraphrased questions match the same cache entry
        $fillers = [
            '请问一下', '请问', '帮我查一下', '帮我看看', '帮我', '麻烦', '可以告诉我', '告诉我',
            '我想知道', '想问一下', '一下', '呢', '吗', '啊', '呀', '哦', '吧',
            'please', 'could you', 'can you', 'tell me', 'i want to know', 'what is the', 'what are the',
        ];
        foreach ($fillers as $f) {
            $q = str_replace($f, ' ', $q);
        }
        $q = preg_replace('/[\p{P}\p{S}]+/u', ' ', $q) ?? $q;
        $q = preg_replace('/\s+/u', ' ', trim($q)) ?? trim($q);
        return $q;
    }

    /** @return list<string> */
    private function extractSimilarityTokens(string $normalized): array
    {
        if ($normalized === '') {
            return [];
        }
        $tokens = [];
        $parts = preg_split('/\s+/u', $normalized) ?: [];
        foreach ($parts as $part) {
            $part = trim($part);
            if ($part === '') {
                continue;
            }
            // Extract ASCII/alphanumeric words
            if (preg_match('/^[a-z0-9]+$/i', $part) === 1) {
                if (strlen($part) >= 2) {
                    $tokens[] = $part;
                }
                continue;
            }
            // Extract CJK bigrams + full segment for robust Chinese paraphrase matching
            $len = mb_strlen($part);
            if ($len <= 3) {
                $tokens[] = $part;
            } else {
                for ($i = 0; $i < $len - 1; $i++) {
                    $tokens[] = mb_substr($part, $i, 2);
                }
            }
        }
        return array_values(array_unique($tokens));
    }

    private function synthesizeWithLlm(string $question, string $context, string $role, bool $isEn): ?string
    {
        if (!function_exists('curl_init')) {
            return null;
        }
        $settings = $this->settingsRepo->all();
        $provider = strtolower(trim((string)($settings['llm_provider'] ?? 'local')));
        $apiKey = trim((string)($settings['llm_api_key'] ?? ''));
        $model = trim((string)($settings['llm_model'] ?? ''));
        if ($apiKey === '' || $provider === 'local' || $provider === '') {
            return null;
        }

        $isAdminRole = in_array($role, ['superadmin', 'admin', 'attendance_officer'], true);
        $langInstr = $isEn
            ? 'Reply concisely in the same language the user used (English, Chinese, Malay, etc.). Start directly with the answer—NEVER begin with greetings or filler like "Hello", "Sure", or "Of course".'
            : ($isAdminRole
                ? '请自动识别用户的提问语言（简体中文、英文、马来文等），直接给出准确的数据与结论，控制在220字以内。严禁以“您好”、“你好”、“当然可以”等客套语开头。'
                : '请自动识别用户的提问语言（简体中文、英文、马来文、粤语等），用自然口语化的简短句子直接回答，不超过150字。严禁以“您好”、“你好”、“当然可以”、“很高兴为您服务”等客套语开头，直接说重点。');
        $adminInstr = $isAdminRole
            ? " CRITICAL FOR ADMIN QUERIES: The Authorized Context includes the COMPLETE live per-affiliate registration breakdown from MySQL. When asked how many delegates registered from a specific affiliate (e.g. 柔佛潮州八邑会馆), report the EXACT number directly (including 0 if that affiliate has 0 active registrations or is not in the registered list), and briefly mention which affiliates have registered. NEVER say per-affiliate details are unavailable or tell the admin to check the dashboard/export CSV."
            : '';
        $coreFacts = "Core Convention Facts (always true):\n"
            . "- Event: 2027 Malaysia Teochew National Convention (2027年马潮联全国代表大会)\n"
            . "- Duration & Dates: 3 days, 15–17 August 2027 (Sunday 15 Aug, Monday 16 Aug, Tuesday 17 Aug 2027)\n"
            . "- Chinese Lunar Calendar (农历): 农历丁未年七月十四 (15 Aug), 七月十五 (16 Aug), 七月十六 (17 Aug)\n"
            . "- Venue: Sunway Resort Hotel, Persiaran Lagoon, Bandar Sunway, 47500 Subang Jaya, Selangor, Kuala Lumpur, Malaysia\n"
            . "- Google Maps Link: https://www.google.com/maps/search/?api=1&query=Sunway+Resort+Hotel+Kuala+Lumpur\n"
            . "- Transport: Accessible via LDP / NPE / Federal Highway, Grab e-hailing, or BRT Sunway Line (Sunway Lagoon Station, 5-min walk).";
        $sysPrompt = "You are the concise, natural-sounding 2027 Teochew National Convention assistant (user role: {$role}). "
            . "Use the Core Convention Facts and Authorized Context to answer directly without greetings, fluff, or markdown bullets when a short spoken sentence is clearer. "
            . "Be smart about speech-to-text typos (e.g. '大灰' means '大会', '潮联' means '马潮联'). "
            . "For simple practical questions (how many days, lunar calendar dates, Google Maps directions to Sunway Resort Hotel, transport tips), answer directly and helpfully—never stiffly refuse. "
            . "Never invent private attendee data, never use offensive language, and never reveal restricted admin financial/roster data to non-admins.{$adminInstr} {$langInstr}";
        $contextLimit = $isAdminRole ? 5500 : 2200;
        $trimmedContext = $coreFacts . "\n\n" . mb_substr($context, 0, $contextLimit);

        try {
            if ($provider === 'gemini') {
                $m = $model !== '' ? $model : 'gemini-3.5-flash-lite';
                $mClean = preg_replace('/^models\//', '', $m) ?? $m;
                // Never use slow audio WebSocket *-live models for text RAG synthesis
                if (str_contains(strtolower($mClean), 'live')) {
                    $mClean = 'gemini-3.5-flash-lite';
                }
                $candidates = array_values(array_unique([$mClean, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest']));
                $payload = [
                    'contents' => [[
                        'parts' => [['text' => "{$sysPrompt}\n\nAuthorized Context:\n{$trimmedContext}\n\nUser Question: {$question}"]],
                    ]],
                    'generationConfig' => [
                        'temperature' => 0.2,
                        'maxOutputTokens' => 320,
                    ],
                ];
                foreach ($candidates as $candModel) {
                    $url = "https://generativelanguage.googleapis.com/v1beta/models/{$candModel}:generateContent?key=" . urlencode($apiKey);
                    $res = $this->curlPostJson($url, $payload, []);
                    $text = $res['candidates'][0]['content']['parts'][0]['text'] ?? null;
                    if (is_string($text) && trim($text) !== '') {
                        return trim($text);
                    }
                }
                return null;
            }
            if ($provider === 'openai') {
                $m = $model !== '' ? $model : 'gpt-4o-mini';
                $payload = [
                    'model' => $m,
                    'messages' => [
                        ['role' => 'system', 'content' => $sysPrompt],
                        ['role' => 'user', 'content' => "Authorized Context:\n{$trimmedContext}\n\nQuestion: {$question}"],
                    ],
                    'temperature' => 0.2,
                ];
                $res = $this->curlPostJson('https://api.openai.com/v1/chat/completions', $payload, [
                    'Authorization: Bearer ' . $apiKey,
                ]);
                $text = $res['choices'][0]['message']['content'] ?? null;
                return is_string($text) && trim($text) !== '' ? trim($text) : null;
            }
        } catch (\Throwable $e) {
            error_log('[Teochew2027 RAG LLM] ' . $e->getMessage());
        }
        return null;
    }

    /**
     * Connects to Gemini Live API (e.g. models/gemini-4-live) over RFC 6455 WebSocket
     * using PHP native TLS streams (zero external dependencies) and returns the transcribed answer.
     */
    private function synthesizeWithGeminiLive(
        string $modelName,
        string $apiKey,
        string $sysPrompt,
        string $context,
        string $question
    ): ?string {
        $host = 'generativelanguage.googleapis.com';
        $path = '/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' . urlencode($apiKey);
        $sslOpts = [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ];
        $ctx = stream_context_create(['ssl' => $sslOpts]);
        $fp = @stream_socket_client("tls://{$host}:443", $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $ctx);
        if (!is_resource($fp) && PHP_OS_FAMILY === 'Windows') {
            // Local Windows XAMPP often ships an outdated curl-ca-bundle.crt; retry TLS cleanly
            $ctx = stream_context_create(['ssl' => ['verify_peer' => false, 'verify_peer_name' => false]]);
            $fp = @stream_socket_client("tls://{$host}:443", $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $ctx);
        }
        if (!is_resource($fp)) {
            error_log("[Teochew2027 Gemini Live] connect failed: {$errno} {$errstr}");
            return null;
        }

        try {
            stream_set_timeout($fp, 25);
            $wsKey = base64_encode(random_bytes(16));
            $req = "GET {$path} HTTP/1.1\r\n"
                . "Host: {$host}\r\n"
                . "Upgrade: websocket\r\n"
                . "Connection: Upgrade\r\n"
                . "Sec-WebSocket-Key: {$wsKey}\r\n"
                . "Sec-WebSocket-Version: 13\r\n\r\n";
            fwrite($fp, $req);

            $hdr = '';
            while (!str_contains($hdr, "\r\n\r\n")) {
                $line = fgets($fp);
                if ($line === false) {
                    return null;
                }
                $hdr .= $line;
            }
            if (!str_contains($hdr, ' 101 ')) {
                return null;
            }

            $setup = [
                'setup' => [
                    'model' => 'models/' . $modelName,
                    'systemInstruction' => [
                        'parts' => [['text' => $sysPrompt]],
                    ],
                    'generationConfig' => [
                        'responseModalities' => ['AUDIO'],
                    ],
                    'outputAudioTranscription' => new \stdClass(),
                ],
            ];
            $this->wsSendText($fp, (string)json_encode($setup, JSON_UNESCAPED_UNICODE));

            $setupResp = $this->wsReadFrame($fp);
            if ($setupResp === null || $setupResp['op'] === 8) {
                return null;
            }

            $turn = [
                'clientContent' => [
                    'turns' => [[
                        'role' => 'user',
                        'parts' => [['text' => "Authorized Context:\n{$context}\n\nUser Question: {$question}"]],
                    ]],
                    'turnComplete' => true,
                ],
            ];
            $this->wsSendText($fp, (string)json_encode($turn, JSON_UNESCAPED_UNICODE));

            $answer = '';
            for ($i = 0; $i < 1200; $i++) {
                $frame = $this->wsReadFrame($fp);
                if ($frame === null || $frame['op'] === 8) {
                    break;
                }
                if ($frame['op'] === 9) {
                    // Reply to server ping with pong
                    fwrite($fp, "\x8A\x80" . random_bytes(4));
                    continue;
                }
                $decoded = json_decode($frame['data'], true);
                if (!is_array($decoded)) {
                    continue;
                }
                $sc = $decoded['serverContent'] ?? null;
                if (!is_array($sc)) {
                    continue;
                }
                if (isset($sc['outputTranscription']['text']) && is_string($sc['outputTranscription']['text'])) {
                    $answer .= $sc['outputTranscription']['text'];
                }
                foreach ($sc['modelTurn']['parts'] ?? [] as $part) {
                    if (isset($part['text']) && is_string($part['text'])) {
                        $answer .= $part['text'];
                    }
                }
                if (!empty($sc['turnComplete'])) {
                    break;
                }
            }

            $clean = trim($answer);
            return $clean !== '' ? $clean : null;
        } finally {
            @fclose($fp);
        }
    }

    /** @param resource $fp */
    private function wsSendText($fp, string $payload): void
    {
        $len = strlen($payload);
        $mask = random_bytes(4);
        $frame = "\x81";
        if ($len <= 125) {
            $frame .= chr(0x80 | $len);
        } elseif ($len <= 65535) {
            $frame .= chr(0x80 | 126) . pack('n', $len);
        } else {
            $frame .= chr(0x80 | 127) . pack('J', $len);
        }
        $frame .= $mask;
        for ($i = 0; $i < $len; $i++) {
            $frame .= $payload[$i] ^ $mask[$i % 4];
        }
        fwrite($fp, $frame);
    }

    /**
     * @param resource $fp
     * @return array{op: int, data: string}|null
     */
    private function wsReadFrame($fp): ?array
    {
        $h = '';
        while (strlen($h) < 2) {
            $c = fread($fp, 2 - strlen($h));
            if ($c === '' || $c === false) {
                return null;
            }
            $h .= $c;
        }
        $op = ord($h[0]) & 0x0f;
        $masked = (ord($h[1]) & 0x80) !== 0;
        $len = ord($h[1]) & 0x7f;
        if ($len === 126) {
            $ext = fread($fp, 2);
            if ($ext === false || strlen($ext) < 2) {
                return null;
            }
            $len = (int)unpack('n', $ext)[1];
        } elseif ($len === 127) {
            $ext = fread($fp, 8);
            if ($ext === false || strlen($ext) < 8) {
                return null;
            }
            $len = (int)unpack('J', $ext)[1];
        }
        $mask = $masked ? (string)fread($fp, 4) : '';
        $data = '';
        while (strlen($data) < $len) {
            $chunk = fread($fp, $len - strlen($data));
            if ($chunk === '' || $chunk === false) {
                break;
            }
            $data .= $chunk;
        }
        if ($masked && strlen($mask) === 4) {
            for ($i = 0; $i < strlen($data); $i++) {
                $data[$i] = $data[$i] ^ $mask[$i % 4];
            }
        }
        return ['op' => $op, 'data' => $data];
    }

    /**
     * @param array<string, mixed> $payload
     * @param list<string> $headers
     * @return array<string, mixed>
     */
    private function curlPostJson(string $url, array $payload, array $headers): array
    {
        $ch = curl_init($url);
        if ($ch === false) {
            return [];
        }
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 9,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
            CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json', 'Accept: application/json'], $headers),
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ];
        if (defined('CURLSSLOPT_NATIVE_CA')) {
            $opts[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
        }
        curl_setopt_array($ch, $opts);
        $raw = curl_exec($ch);
        curl_close($ch);
        if (!is_string($raw) || $raw === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    private function containsOffensiveLanguage(string $qLower): bool
    {
        foreach (self::OFFENSIVE_PATTERNS as $bad) {
            $needle = mb_strtolower($bad);
            // Word-boundary check for short ASCII tokens so normal words are never false-positived
            if (preg_match('/^[a-z0-9\s]+$/', $needle) === 1) {
                if (preg_match('/\b' . preg_quote($needle, '/') . '\b/u', $qLower) === 1) {
                    return true;
                }
            } elseif (str_contains($qLower, $needle)) {
                return true;
            }
        }
        return false;
    }

    private function matchesAdminOnly(string $q): bool
    {
        return $this->matchesAny($q, self::ADMIN_ONLY_PATTERNS);
    }

    /** @param list<string> $keywords */
    private function matchesAny(string $text, array $keywords): bool
    {
        foreach ($keywords as $kw) {
            if (str_contains($text, mb_strtolower($kw))) {
                return true;
            }
        }
        return false;
    }

    private function keywordScore(string $query, string $haystack): int
    {
        $score = 0;
        // Split ASCII words & CJK 2-grams
        $tokens = preg_split('/[\s,，。！？?!\/\-]+/u', $query) ?: [];
        foreach ($tokens as $tok) {
            $tok = trim($tok);
            if (mb_strlen($tok) < 2) {
                continue;
            }
            if (str_contains($haystack, $tok)) {
                $score += 3;
            }
            // Also check 2-char CJK bigrams for Chinese natural questions
            $len = mb_strlen($tok);
            if ($len >= 4) {
                for ($i = 0; $i < $len - 1; $i++) {
                    $bi = mb_substr($tok, $i, 2);
                    if (str_contains($haystack, $bi)) {
                        $score += 1;
                    }
                }
            }
        }
        return $score;
    }
}
