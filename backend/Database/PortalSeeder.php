<?php
declare(strict_types=1);

namespace Teochew\Database;

use PDO;

final class PortalSeeder
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function seedAll(): void
    {
        $this->seedBooths();
        $this->seedRagDocuments();
        $this->seedDemoMember();
        $this->seedAttendanceOfficer();
    }

    private function seedBooths(): void
    {
        $defaultVideos = [
            'A01' => 'https://www.youtube.com/watch?v=te12HiDx_tM',
            'A02' => 'https://www.youtube.com/watch?v=0gabWfDz5JI',
            'B01' => 'https://www.youtube.com/watch?v=Y06R8jbfhM8',
            'B02' => 'https://www.youtube.com/watch?v=hb84fbxigdo',
            'C01' => 'https://www.youtube.com/watch?v=AfCtuB0agkM',
            'C02' => 'https://www.youtube.com/watch?v=EiJOo7x0w74',
            'D01' => 'https://www.youtube.com/watch?v=c-l2I3BOJHY',
            'D02' => 'https://www.youtube.com/watch?v=mN6KmBGjTCY',
        ];

        $cnt = (int)$this->pdo->query('SELECT COUNT(*) FROM booths')->fetchColumn();
        if ($cnt > 0) {
            $upd = $this->pdo->prepare(
                "UPDATE booths SET video_url = ? WHERE booth_code = ? AND (video_url IS NULL OR TRIM(video_url) = '')"
            );
            foreach ($defaultVideos as $code => $url) {
                $upd->execute([$url, $code]);
            }
            return;
        }

        $booths = [
            ['A01', '雪隆潮州会馆文化传承馆', 'Selangor & KL Teochew Heritage Pavilion', 'tea_heritage', 'Grand Ballroom Foyer · Zone A', '展示百年红头船历史文物、族谱典籍与正宗潮州工夫茶艺品茗体验。', 'Showcasing century-old Red-Head Boat artifacts, genealogy archives, and authentic Teochew Gongfu tea tasting.', '工夫茶品鉴 · 百年历史展', 'Gongfu Tea Tasting · Heritage Archive', $defaultVideos['A01'], 1],
            ['A02', '凤凰单丛工夫茶艺馆', 'Phoenix Dancong Gongfu Tea House', 'tea_heritage', 'Grand Ballroom Foyer · Zone A', '茶艺师现场冲泡凤凰单丛与老枞水仙，分享潮州茶道礼仪与茶器鉴赏。', 'Live Gongfu tea brewing featuring Phoenix Dancong oolong and traditional Teochew tea etiquette.', '单丛试饮 · 茶器展示', 'Dancong Tasting · Teaware Craft', $defaultVideos['A02'], 2],
            ['B01', '潮汕非遗美食与粿品坊', 'Teochew Intangible Heritage Culinary Bar', 'culinary', 'Grand Ballroom Foyer · Zone B', '精选潮州红桃粿、鼠壳粿、卤鹅、蚝烙与潮式茶点，重温家乡古早味。', 'Curated Teochew kuih, braised goose, oyster omelette, and classic heritage pastries.', '古早味试吃 · 伴手礼盒', 'Heritage Tastings · Gift Boxes', $defaultVideos['B01'], 3],
            ['B02', '潮商食品与农产品展区', 'Teochew Gastronomy & Produce Showcase', 'culinary', 'Grand Ballroom Foyer · Zone B', '汇聚全马潮籍餐饮品牌、调味料与有机农产品，提供现场品尝与合作洽谈。', 'Malaysian Teochew F&B brands, artisanal condiments, and specialty produce.', '品牌试吃 · 经销洽谈', 'Brand Sampling · Trade Inquiry', $defaultVideos['B02'], 4],
            ['C01', '红头船 AI 与数字创新展区', 'Red-Head Boat AI & Digital Innovation Zone', 'tech_ai', 'Lagoon 2 Foyer · Zone C', '配合《红头船大讲堂：AI》设立，展示边缘 AI 视觉、智慧会务与青年科技项目。', 'Companion showcase to Red-Head Boat Forum: AI featuring edge vision, smart events, and youth tech.', 'AI 体验 · 大讲堂导览', 'AI Demo · Forum Preview', $defaultVideos['C01'], 5],
            ['C02', '马来西亚潮商企业对接馆', 'Malaysia Teochew Business & Trade Hub', 'business_trade', 'Lagoon 2 Foyer · Zone C', '链接全国 38 间属会企业家、跨境供应链与青年创业投资对接窗口。', 'Connecting entrepreneurs across 38 affiliate associations for cross-border trade and investment.', '商贸配对 · 企业名录', 'B2B Matching · Directory', $defaultVideos['C02'], 6],
            ['D01', '潮剧潮乐与手工艺体验区', 'Teochew Opera, Music & Craft Studio', 'arts_opera', 'Grand Ballroom Foyer · Zone D', '展示潮绣、潮州木雕、戏服头饰与潮州大锣鼓互动体验，传承非遗艺术。', 'Featuring Teochew embroidery, woodcarving, opera costumes, and traditional percussion.', '潮绣展演 · 戏服打卡', 'Embroidery · Opera Showcase', $defaultVideos['D01'], 7],
            ['D02', '双威度假礼宾与半日游服务台', 'Sunway Concierge & Half-Day Tour Desk', 'tourism_walk', 'Main Lobby · Zone D', '提供吉隆坡老街（半日游A）与巴生仙境古城（半日游B）集合指引及酒店礼宾协助。', 'Tour check-in for KL Heritage Walk (Tour A) & Klang Old Town (Tour B) plus hotel concierge.', '半日游集合 · 交通指引', 'Tour Desk · Shuttle Info', $defaultVideos['D02'], 8],
        ];

        $stmt = $this->pdo->prepare(
            'INSERT INTO booths (booth_code, name_zh, name_en, category, zone, description_zh, description_en, highlights_zh, highlights_en, video_url, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
        );
        foreach ($booths as $b) {
            $stmt->execute($b);
        }
    }

    private function seedRagDocuments(): void
    {
        $docs = [
            [
                'convention_overview',
                '2027 马潮联全国代表大会总览',
                '2027 National Convention Overview',
                'public',
                '大会 日期 地点 酒店 date venue schedule sunway',
                '2027年马潮联会第88届、马潮联青第53届、马潮联妇第27届全国代表大会将于2027年8月15日（星期日）至8月17日（星期二）在吉隆坡双威度假酒店（Sunway Resort Hotel）举行。主题为“潮聚雪隆 · 同心致远”。',
                'The 2027 National Convention (88th FTAM, 53rd Youth, 27th Women) takes place 15–17 August 2027 at Sunway Resort Hotel, Kuala Lumpur. Theme: Unity & Vision.',
            ],
            [
                'fees_and_hotel',
                '报名费与酒店配套收费标准',
                'Registration Fees & Hotel Packages',
                'public',
                '费用 报名费 酒店 住宿 RM150 RM597 RM397 fee hotel room package checkin checkout',
                '大会列席代表报名费为每人 RM150；常委、中委、首席/副首席代表免列席报名费。酒店配套（入住 4 p.m.，退房 12 p.m.）：A1/A2 Sunway Resort Hotel King/Twin Deluxe Room 每晚 RM597；B1/B2 Sunway Pyramid Hotel Deluxe King/Twin Room 每晚 RM397。选择“住宿自理”无需填写酒店及入住退房日期。',
                'Observer registration fee is RM150 per person. Hotel packages (Check-in 4 p.m., Check-out 12 p.m.): A1/A2 Sunway Resort Hotel RM597/night; B1/B2 Sunway Pyramid Hotel RM397/night. Self-managed accommodation requires no hotel fields.',
            ],
            [
                'featured_events',
                '三大重点活动时间与场地',
                'Three Featured Programme Highlights',
                'public',
                '接风宴 潮人之夜 周年晚宴 红头船大讲堂 AI banquet dinner forum ballroom lagoon',
                '1) 接风宴“潮人之夜”：2027年8月16日（一）6.30 P.M.入席 / 7.00 P.M.准时开席，Grand Ballroom, Sunway Resort Hotel, Level 15。2) 红头船大讲堂：AI：2027年8月17日（二）2.00 P.M.，Lagoon 2, Sunway Resort Hotel, Level 15。3) 马潮联会及雪隆潮州会馆周年纪念联合晚宴：2027年8月17日（二）6.30 P.M.入席 / 7.00 P.M.准时开席，Grand Ballroom, Level 15。',
                '1) Welcome Banquet "Teochew Night": 16 Aug 2027, 6.30 P.M. seating / 7.00 P.M. start, Grand Ballroom Level 15. 2) Red-Head Boat Forum: AI: 17 Aug 2027, 2.00 P.M., Lagoon 2 Level 15. 3) Joint Anniversary Gala Dinner: 17 Aug 2027, 6.30 P.M. seating / 7.00 P.M. start, Grand Ballroom Level 15.',
            ],
            [
                'half_day_tours',
                '8月16日免费半日游规则',
                '16 August Complimentary Half-Day Tours',
                'public',
                '半日游 旅游 巴生 吉隆坡 老街 tour klang kl free',
                '8月16日（一）下午 2.00 P.M. 提供两条免费半日游路线：半日游（A）吉隆坡老街与文化遗产漫游；半日游（B）巴生仙境古城与老街历史之旅。每人只限选择参加其中一个旅游团，免收费。',
                'Two complimentary half-day tours run on 16 Aug at 2.00 P.M.: Tour (A) KL Old Street & Cultural Heritage Walk, and Tour (B) Klang Fairy Park Heritage City & Old Town Tour. Each delegate may select only one tour.',
            ],
            [
                'member_qr_and_face',
                '会员专属二维码与人脸识别签到指南',
                'Member QR Badge & Facial Recognition Attendance Guide',
                'member',
                '二维码 QR 人脸 签到 展位 ONNX face attendance check-in booth image',
                '登录会员中心后，每位会员均拥有专属“红头船”动态二维码（含个人编号与令牌）。您可在“人脸签到”页面先录入一次人脸特征，随后即可在各场会议与晚宴通过人脸识别快速签到；也可在“展位与AI推荐”上传兴趣图片，由 ONNX Runtime 实时分析并推荐最适合您的展位。',
                'Logged-in members receive a personal animated Red-Head Boat QR badge. Enroll your face once in Facial Attendance for fast check-in across sessions, and upload images in AI Booth Recommender for real-time ONNX Runtime recommendations.',
            ],
            [
                'admin_sop_finance',
                '【管理员专用】财务核实与属会审核 SOP',
                '[Admin Only] Finance Verification & Audit SOP',
                'admin',
                '财务 核实 汇款 收入 统计 管理员 admin revenue finance payment verification audit',
                '管理员与超级管理员可于后台查看所有属会报名记录、总代表人数、应收总费用、待补传汇款单数、人脸签到明细与展位推荐趋势，并支持一键导出含 18 项活动及膳食的 CSV 总名录。',
                'Admins and superadmins can query live registration counts, total RM fees, pending payment slips, delegate totals, facial attendance logs, and export full CSV directories.',
            ],
        ];

        $stmt = $this->pdo->prepare(
            'INSERT IGNORE INTO rag_documents (doc_key, title_zh, title_en, visibility, tags, content_zh, content_en)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($docs as $d) {
            $stmt->execute($d);
        }
    }

    private function seedDemoMember(): void
    {
        $stmt = $this->pdo->prepare('SELECT id FROM member_users WHERE email = ? LIMIT 1');
        $stmt->execute(['delegate@teochew2027.my']);
        if ($stmt->fetch() !== false) {
            return;
        }
        $ins = $this->pdo->prepare(
            'INSERT INTO member_users (member_code, email, display_name, name_en, phone, affiliate_name, password_hash, qr_token, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)'
        );
        $ins->execute([
            'TC27-M0001',
            'delegate@teochew2027.my',
            '林潮生',
            'LIM TEOCHEW SENG',
            '012-3456789',
            '雪隆潮州会馆',
            password_hash('Member@2027!', PASSWORD_DEFAULT),
            bin2hex(random_bytes(16)),
        ]);
    }

    private function seedAttendanceOfficer(): void
    {
        $stmt = $this->pdo->prepare('SELECT id FROM admin_users WHERE email = ? LIMIT 1');
        $stmt->execute(['attendance@teochew2027.my']);
        if ($stmt->fetch() !== false) {
            return;
        }
        $ins = $this->pdo->prepare(
            'INSERT INTO admin_users (email, display_name, password_hash, role, is_active)
             VALUES (?, ?, ?, ?, 1)'
        );
        $ins->execute([
            'attendance@teochew2027.my',
            '大会签到专员',
            password_hash('Attend@2027!', PASSWORD_DEFAULT),
            'attendance_officer',
        ]);
    }
}
