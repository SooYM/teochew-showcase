<?php
declare(strict_types=1);

namespace TeochewShowcase\Database;

use PDO;
use TeochewShowcase\Config\AppConfig;

final class ShowcaseSeeder
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly AppConfig $config
    ) {
    }

    public function seedAll(): void
    {
        $this->seedSuperAdmin();
        $this->seedBoothCategoriesAndZones();
        $this->seedBooths();
        $this->seedEventDaysAndVenues();
        $this->seedEvents();
        $this->seedEventMeta();
    }

    private function seedSuperAdmin(): void
    {
        $email = $this->config->get('SUPERADMIN_EMAIL', 'ai@qiu.edu.my');
        $stmt = $this->pdo->prepare('SELECT id FROM admin_users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        if ($stmt->fetch() !== false) {
            return;
        }
        $ins = $this->pdo->prepare(
            'INSERT INTO admin_users (email, display_name, password_hash, role, is_active) VALUES (?, ?, ?, ?, 1)'
        );
        $ins->execute([
            $email,
            $this->config->get('SUPERADMIN_NAME', 'Teochew Showcase Admin'),
            password_hash($this->config->get('SUPERADMIN_INITIAL_PASSWORD', 'ChangeMe@2027!'), PASSWORD_DEFAULT),
            'superadmin',
        ]);
    }

    private function seedBoothCategoriesAndZones(): void
    {
        $cats = [
            ['tea_heritage', '茶艺与文化传承', 'Tea & Heritage', 1],
            ['culinary', '潮汕非遗美食', 'Teochew Culinary', 2],
            ['tech_ai', 'AI 与数字创新', 'AI & Digital Innovation', 3],
            ['business_trade', '潮商企业对接', 'Business & Trade', 4],
            ['arts_opera', '潮剧与非遗工艺', 'Opera, Music & Craft', 5],
            ['tourism_walk', '导览与礼宾服务', 'Tours & Concierge', 6],
        ];
        $cStmt = $this->pdo->prepare(
            'INSERT IGNORE INTO booth_categories (code, name_zh, name_en, sort_order, is_active) VALUES (?, ?, ?, ?, 1)'
        );
        foreach ($cats as $c) {
            $cStmt->execute($c);
        }

        $zones = [
            ['zone_a', '大宴会厅前厅 · A 区', 'Grand Ballroom Foyer · Zone A', 'Level 15', 1],
            ['zone_b', '大宴会厅前厅 · B 区', 'Grand Ballroom Foyer · Zone B', 'Level 15', 2],
            ['zone_c', 'Lagoon 2 前厅 · C 区', 'Lagoon 2 Foyer · Zone C', 'Level 15', 3],
            ['zone_d', '主大堂与展演区 · D 区', 'Main Lobby & Craft · Zone D', 'Level 15 / Lobby', 4],
        ];
        $zStmt = $this->pdo->prepare(
            'INSERT IGNORE INTO booth_zones (code, name_zh, name_en, floor_label, sort_order, is_active) VALUES (?, ?, ?, ?, ?, 1)'
        );
        foreach ($zones as $z) {
            $zStmt->execute($z);
        }
    }

    private function seedBooths(): void
    {
        $cnt = (int)$this->pdo->query('SELECT COUNT(*) FROM booths')->fetchColumn();
        if ($cnt > 0) {
            return;
        }
        $catMap = $this->pdo->query('SELECT code, id FROM booth_categories')->fetchAll(PDO::FETCH_KEY_PAIR);
        $zoneMap = $this->pdo->query('SELECT code, id FROM booth_zones')->fetchAll(PDO::FETCH_KEY_PAIR);

        $booths = [
            ['A01', 'tea_heritage', 'zone_a', '雪隆潮州会馆文化传承馆', 'Selangor & KL Teochew Heritage Pavilion', '展示百年红头船历史文物、族谱典籍与正宗潮州工夫茶艺品茗体验。', 'Showcasing century-old Red-Head Boat artefacts, genealogy archives, and authentic Teochew Gongfu tea tasting.', '工夫茶品鉴 · 百年历史展', 'Gongfu Tea Tasting · Heritage Archive', '雪隆潮州会馆', 'heritage@teochew.my', 'https://www.youtube.com/watch?v=te12HiDx_tM', 1, 1],
            ['A02', 'tea_heritage', 'zone_a', '凤凰单丛工夫茶艺馆', 'Phoenix Dancong Gongfu Tea House', '茶艺师现场冲泡凤凰单丛与老枞水仙，分享潮州茶道礼仪与茶器鉴赏。', 'Live Gongfu tea brewing featuring Phoenix Dancong oolong and traditional Teochew tea etiquette.', '单丛试饮 · 茶器展示', 'Dancong Tasting · Teaware Craft', '潮汕工夫茶艺学会', 'tea@teochew.my', 'https://www.youtube.com/watch?v=0gabWfDz5JI', 0, 2],
            ['B01', 'culinary', 'zone_b', '潮汕非遗美食与粿品坊', 'Teochew Intangible Heritage Culinary Bar', '精选潮州红桃粿、鼠壳粿、卤鹅、蚝烙与潮式茶点，重温家乡古早味。', 'Curated Teochew kuih, braised goose, oyster omelette, and classic heritage pastries.', '古早味试吃 · 伴手礼盒', 'Heritage Tastings · Gift Boxes', '马潮联美食文化委员会', 'culinary@teochew.my', 'https://www.youtube.com/watch?v=Y06R8jbfhM8', 1, 3],
            ['B02', 'culinary', 'zone_b', '潮商食品与农产品展区', 'Teochew Gastronomy & Produce Showcase', '汇聚全马潮籍餐饮品牌、调味料与有机农产品，提供现场品尝与合作洽谈。', 'Malaysian Teochew F&B brands, artisanal condiments, and specialty produce.', '品牌试吃 · 经销洽谈', 'Brand Sampling · Trade Enquiry', '全马潮商餐饮联盟', 'trade-fb@teochew.my', 'https://www.youtube.com/watch?v=hb84fbxigdo', 0, 4],
            ['C01', 'tech_ai', 'zone_c', '红头船 AI 与数字创新展区', 'Red-Head Boat AI & Digital Innovation Zone', '配合《红头船大讲堂：AI》设立，由 QIU 传媒与数码合作伙伴联合呈现边缘 AI 视觉、智慧会务与青年科技项目。', 'Companion showcase to Red-Head Boat Forum: AI presented with Quest International University (QIU) featuring edge vision, smart events, and youth tech.', 'AI 体验 · 大讲堂导览', 'AI Demo · Forum Preview', 'Quest International University (QIU)', 'ai@qiu.edu.my', 'https://www.youtube.com/watch?v=AfCtuB0agkM', 1, 5],
            ['C02', 'business_trade', 'zone_c', '马来西亚潮商企业对接馆', 'Malaysia Teochew Business & Trade Hub', '链接全国属会企业家、跨境供应链与青年创业投资对接窗口。', 'Connecting entrepreneurs across affiliate associations for cross-border trade and investment.', '商贸配对 · 企业名录', 'B2B Matching · Directory', '马潮联商贸委员会', 'business@teochew.my', 'https://www.youtube.com/watch?v=EiJOo7x0w74', 0, 6],
            ['D01', 'arts_opera', 'zone_d', '潮剧潮乐与手工艺体验区', 'Teochew Opera, Music & Craft Studio', '展示潮绣、潮州木雕、戏服头饰与潮州大锣鼓互动体验，传承非遗艺术。', 'Featuring Teochew embroidery, woodcarving, opera costumes, and traditional percussion.', '潮绣展演 · 戏服打卡', 'Embroidery · Opera Showcase', '潮州戏曲与工艺协会', 'arts@teochew.my', 'https://www.youtube.com/watch?v=c-l2I3BOJHY', 1, 7],
            ['D02', 'tourism_walk', 'zone_d', '双威度假礼宾与半日游服务台', 'Sunway Concierge & Half-Day Tour Desk', '提供吉隆坡老街与巴生仙境古城集合指引及酒店礼宾协助。', 'Tour check-in for KL Heritage Walk & Klang Old Town plus hotel concierge assistance.', '半日游集合 · 交通指引', 'Tour Desk · Shuttle Info', '大会接待与礼宾组', 'concierge@teochew.my', 'https://www.youtube.com/watch?v=mN6KmBGjTCY', 0, 8],
        ];

        $ins = $this->pdo->prepare(
            'INSERT INTO booths (booth_code, category_id, zone_id, name_zh, name_en, description_zh, description_en, highlights_zh, highlights_en, exhibitor_org, contact_info, video_url, is_featured, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
        );
        foreach ($booths as $b) {
            $ins->execute([
                $b[0],
                (int)$catMap[$b[1]],
                (int)$zoneMap[$b[2]],
                $b[3], $b[4], $b[5], $b[6], $b[7], $b[8], $b[9], $b[10], $b[11], $b[12], $b[13],
            ]);
        }
    }

    private function seedEventDaysAndVenues(): void
    {
        $days = [
            ['day_1', '2027-08-15', '8月15日（星期日）· 报到与启幕', 'Day 1 · 15 Aug 2027 (Sun)', 1],
            ['day_2', '2027-08-16', '8月16日（星期一）· 会议、半日游与潮人之夜', 'Day 2 · 16 Aug 2027 (Mon)', 2],
            ['day_3', '2027-08-17', '8月17日（星期二）· 大会、AI大讲堂与周年晚宴', 'Day 3 · 17 Aug 2027 (Tue)', 3],
        ];
        $dStmt = $this->pdo->prepare(
            'INSERT IGNORE INTO event_days (day_code, event_date, label_zh, label_en, sort_order) VALUES (?, ?, ?, ?, ?)'
        );
        foreach ($days as $d) {
            $dStmt->execute($d);
        }

        $venues = [
            ['grand_ballroom', '双威度假酒店大宴会厅', 'Grand Ballroom, Sunway Resort Hotel', 'Level 15', 'Persiaran Lagoon, Bandar Sunway, 47500 Selangor', 'Persiaran Lagoon, Bandar Sunway, 47500 Selangor', 1],
            ['lagoon_2', '双威度假酒店 Lagoon 2', 'Lagoon 2, Sunway Resort Hotel', 'Level 15', 'Persiaran Lagoon, Bandar Sunway, 47500 Selangor', 'Persiaran Lagoon, Bandar Sunway, 47500 Selangor', 2],
            ['foyer_expo', '大宴会厅前厅虚拟与实体展区', 'Grand Ballroom Foyer Exhibition Hall', 'Level 15', 'Persiaran Lagoon, Bandar Sunway, 47500 Selangor', 'Persiaran Lagoon, Bandar Sunway, 47500 Selangor', 3],
            ['kl_klang_tour', '吉隆坡老街 / 巴生仙境古城', 'KL Heritage Walk / Klang Fairy Park Heritage City', 'Off-site', '主大堂集合乘专车出发', 'Departing from Sunway Resort Main Lobby', 4],
        ];
        $vStmt = $this->pdo->prepare(
            'INSERT IGNORE INTO event_venues (venue_code, name_zh, name_en, level_label, address_zh, address_en, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($venues as $v) {
            $vStmt->execute($v);
        }
    }

    private function seedEvents(): void
    {
        $cnt = (int)$this->pdo->query('SELECT COUNT(*) FROM events')->fetchColumn();
        if ($cnt > 0) {
            return;
        }
        $dayMap = $this->pdo->query('SELECT day_code, id FROM event_days')->fetchAll(PDO::FETCH_KEY_PAIR);
        $venueMap = $this->pdo->query('SELECT venue_code, id FROM event_venues')->fetchAll(PDO::FETCH_KEY_PAIR);

        $events = [
            ['EV-01', 'day_1', 'foyer_expo', '代表报到、展区开放与茶叙交流', 'Delegate Arrival, Exhibition Opening & Tea Reception', '全国各地属会代表陆续抵达双威度假酒店办理报到，参观文化展位并品尝潮州工夫茶。', 'Delegates arrive at Sunway Resort Hotel, explore showcase booths, and enjoy Teochew Gongfu tea.', '14:00', '18:00', 'exhibition', 0, 1],
            ['EV-02', 'day_1', 'lagoon_2', '马潮联会常委会与执委预备会议', 'Standing & Executive Committee Pre-Convention Briefing', '筹备委员会与各属会负责人就大会议程、展区导览及礼宾安排进行最终协调。', 'Final alignment on convention programme, exhibition walkthrough, and hospitality arrangements.', '18:30', '20:30', 'plenary', 0, 2],
            ['EV-03', 'day_2', 'grand_ballroom', '马潮联青第53届 & 马潮联妇第27届代表大会开幕', '53rd Youth & 27th Women National Convention Opening', '青年团与妇女组全国代表齐聚大宴会厅，共商潮青创新、文化传承与社区公益计划。', 'National Youth and Women delegates convene to discuss youth innovation, heritage preservation, and community initiatives.', '09:00', '12:30', 'plenary', 0, 3],
            ['EV-04', 'day_2', 'kl_klang_tour', '免费文化半日游（路线 A 吉隆坡老街 / 路线 B 巴生仙境古城）', 'Complimentary Cultural Half-Day Tours (Route A KL / Route B Klang)', '专车接送代表深度游览吉隆坡百年老街文化遗产或巴生仙境古城历史风貌。', 'Guided coach tours exploring Kuala Lumpur heritage streets or Klang Fairy Park Heritage City.', '14:00', '17:30', 'tour', 0, 4],
            ['EV-05', 'day_2', 'grand_ballroom', '接风宴 · 潮人之夜', 'Welcome Banquet · Teochew Night', '6.30 P.M. 入席，7.00 P.M. 准时开席。呈献传统潮州佳肴、潮剧选段与乡情联欢节目。', '6.30 P.M. seating, 7.00 P.M. sharp start. Featuring authentic Teochew banquet cuisine, opera excerpts, and fellowship performances.', '18:30', '22:00', 'banquet', 1, 5],
            ['EV-06', 'day_3', 'grand_ballroom', '马潮联会第88届全国代表大会', '88th FTAM National Delegates Convention', '全国属会代表正式召开年度代表大会，审议会务报告、财政规划与未来发展蓝图。', 'Annual National Delegates Assembly reviewing association reports, governance, and strategic roadmap.', '09:00', '12:30', 'plenary', 0, 6],
            ['EV-07', 'day_3', 'lagoon_2', '红头船大讲堂：AI', 'Red-Head Boat Forum: AI', '聚焦人工智能、数字转型与社团智慧化发展，特邀产学研专家与青年领袖现场对谈。', 'Flagship forum on artificial intelligence, digital transformation, and smart community organisation with industry and academic speakers.', '14:00', '16:30', 'forum', 1, 7],
            ['EV-08', 'day_3', 'grand_ballroom', '马潮联会及雪隆潮州会馆周年纪念联合晚宴', 'Joint Anniversary Gala Dinner', '6.30 P.M. 入席，7.00 P.M. 准时开席。隆重庆祝周年华诞，颁发杰出贡献表扬并合影留念。', '6.30 P.M. seating, 7.00 P.M. sharp start. Gala celebration honouring milestones, leadership awards, and commemorative group photography.', '18:30', '22:30', 'banquet', 1, 8],
        ];

        $ins = $this->pdo->prepare(
            'INSERT INTO events (event_code, day_id, venue_id, title_zh, title_en, summary_zh, summary_en, start_time, end_time, category_tag, is_featured, is_active, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
        );
        foreach ($events as $e) {
            $ins->execute([
                $e[0],
                (int)$dayMap[$e[1]],
                (int)$venueMap[$e[2]],
                $e[3], $e[4], $e[5], $e[6], $e[7], $e[8], $e[9], $e[10], $e[11],
            ]);
        }
    }

    private function seedEventMeta(): void
    {
        $meta = [
            [
                'convention_title',
                '2027年马潮联全国代表大会 · 展演与图库专站',
                '2027 Teochew National Convention · Showcase & Gallery',
            ],
            [
                'convention_theme',
                '潮聚雪隆 · 同心致远',
                'Gathering in Selangor & KL · United in Vision',
            ],
            [
                'convention_dates',
                '2027年8月15日（日）至 8月17日（二）',
                '15 – 17 August 2027 (Sun – Tue)',
            ],
            [
                'convention_venue',
                '吉隆坡双威度假酒店（Sunway Resort Hotel）',
                'Sunway Resort Hotel, Kuala Lumpur',
            ],
            [
                'spec_status_notice',
                '本专站聚焦三大核心模块（虚拟展位展示、活动介绍与资讯、智能人脸分类图库）；最终交付时间表与细项规格待潮州会馆团队最终确认后即可在线更新。',
                'This dedicated portal focuses strictly on three core modules (Virtual Exhibition Booths, Event Introduction & Information, and Smart Facial-Clustering Photo Gallery). Final delivery timeline and detailed specifications are pending confirmation from the Teochew Association team.',
            ],
        ];
        $stmt = $this->pdo->prepare(
            'INSERT IGNORE INTO event_info_meta (meta_key, value_zh, value_en) VALUES (?, ?, ?)'
        );
        foreach ($meta as $m) {
            $stmt->execute($m);
        }
    }
}
