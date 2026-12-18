<?php
declare(strict_types=1);

namespace Teochew\Database;

use PDO;
use RuntimeException;
use Teochew\Config\AppConfig;

final class SchemaMigrator
{
    public function __construct(
        private readonly Connection $connection,
        private readonly AppConfig $config
    ) {
    }

    public function migrateAndSeed(): void
    {
        $dbName = $this->config->get('DB_NAME', 'teochew_2027');
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $dbName)) {
            throw new RuntimeException('Invalid DB_NAME');
        }

        try {
            $serverPdo = $this->connection->serverPdo();
            $serverPdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        } catch (\Throwable) {
            // Non-root users on managed MySQL/Render/Exabytes connect directly to pre-created DB_NAME
        }

        $pdo = $this->connection->pdo();
        $schemaPath = $this->config->rootDir() . DIRECTORY_SEPARATOR . 'database' . DIRECTORY_SEPARATOR . 'schema.sql';
        if (!is_file($schemaPath)) {
            throw new RuntimeException('Missing schema.sql');
        }

        $sql = file_get_contents($schemaPath);
        if ($sql === false) {
            throw new RuntimeException('Failed reading schema.sql');
        }

        $sql = preg_replace('/^\s*--.*$/m', '', $sql) ?? $sql;
        $statements = array_filter(
            array_map('trim', preg_split('/;\s*(\r?\n|$)/', $sql) ?: []),
            static fn(string $stmt): bool => $stmt !== ''
        );

        foreach ($statements as $statement) {
            $pdo->exec($statement);
        }

        // Apply portal_upgrade.sql and catalog_3nf.sql idempotently
        foreach (['portal_upgrade.sql', 'catalog_3nf.sql'] as $sqlFile) {
            $extraPath = $this->config->rootDir() . DIRECTORY_SEPARATOR . 'database' . DIRECTORY_SEPARATOR . $sqlFile;
            if (is_file($extraPath)) {
                $extraSql = file_get_contents($extraPath);
                if ($extraSql !== false) {
                    $extraSql = preg_replace('/^\s*--.*$/m', '', $extraSql) ?? $extraSql;
                    $extraStmts = array_filter(
                        array_map('trim', preg_split('/;\s*(\r?\n|$)/', $extraSql) ?: []),
                        static fn(string $stmt): bool => $stmt !== ''
                    );
                    foreach ($extraStmts as $statement) {
                        $pdo->exec($statement);
                    }
                }
            }
        }

        // Idempotent column migrations for existing databases
        $colCheck = $pdo->query("SHOW COLUMNS FROM convention_delegates LIKE 'id_type'")->fetch();
        if ($colCheck === false) {
            $pdo->exec("ALTER TABLE convention_delegates ADD COLUMN id_type ENUM('ic', 'passport') NOT NULL DEFAULT 'ic' AFTER gender");
        }
        $memberCol = $pdo->query("SHOW COLUMNS FROM convention_registrations LIKE 'member_id'")->fetch();
        if ($memberCol === false) {
            $pdo->exec("ALTER TABLE convention_registrations ADD COLUMN member_id INT UNSIGNED NULL AFTER edit_token, ADD INDEX idx_reg_member (member_id)");
        }
        $normIcCol = $pdo->query("SHOW COLUMNS FROM convention_delegates LIKE 'normalized_ic'")->fetch();
        if ($normIcCol === false) {
            $pdo->exec("ALTER TABLE convention_delegates ADD COLUMN normalized_ic VARCHAR(40) NOT NULL DEFAULT '' AFTER ic_number, ADD INDEX idx_delegate_norm_ic (normalized_ic)");
            $rows = $pdo->query('SELECT id, ic_number FROM convention_delegates')->fetchAll();
            $upd = $pdo->prepare('UPDATE convention_delegates SET normalized_ic = :nic WHERE id = :id');
            foreach ($rows as $row) {
                $upd->execute([
                    ':nic' => \Teochew\Domain\DuplicateDelegateDetector::normalizeId((string)$row['ic_number']),
                    ':id' => (int)$row['id'],
                ]);
            }
        }

        $this->ensureNormalizedDelegateColumns($pdo);
        $this->ensureDelegateEmailAndRepApprovalColumns($pdo);
        $this->ensureRagAnswerCacheTable($pdo);
        $this->seedSuperadmin($pdo);
        $this->seedSettings($pdo);
        $this->seedAffiliates($pdo);
        $this->seedAssociationAccounts($pdo);
        $this->seedCatalogTables($pdo);
        $this->backfillNormalizedDelegates($pdo);
        (new PortalSeeder($pdo))->seedAll();
        $this->seedGallerySamplePhotos($pdo);
    }

    private function ensureNormalizedDelegateColumns(PDO $pdo): void
    {
        if ($pdo->query("SHOW COLUMNS FROM app_settings LIKE 'id'")->fetch() === false) {
            $pdo->exec('ALTER TABLE app_settings DROP PRIMARY KEY, ADD COLUMN id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST, ADD UNIQUE KEY uq_app_settings_key (setting_key)');
        }
        if ($pdo->query("SHOW COLUMNS FROM booths LIKE 'image_stored_name'")->fetch() === false) {
            $pdo->exec('ALTER TABLE booths ADD COLUMN image_stored_name VARCHAR(120) NULL AFTER highlights_en');
        }
        if ($pdo->query("SHOW COLUMNS FROM booths LIKE 'video_url'")->fetch() === false) {
            $pdo->exec('ALTER TABLE booths ADD COLUMN video_url VARCHAR(500) NULL AFTER image_stored_name');
        }
        if ($pdo->query("SHOW COLUMNS FROM booths LIKE 'video_stored_name'")->fetch() === false) {
            $pdo->exec('ALTER TABLE booths ADD COLUMN video_stored_name VARCHAR(120) NULL AFTER video_url');
        }
        if ($pdo->query("SHOW COLUMNS FROM convention_activities LIKE 'image_stored_name'")->fetch() === false) {
            $pdo->exec('ALTER TABLE convention_activities ADD COLUMN image_stored_name VARCHAR(120) NULL AFTER exclusive_group');
        }
        $additions = [
            'hotel_package_id' => 'ADD COLUMN hotel_package_id INT UNSIGNED NULL AFTER hotel_package, ADD INDEX idx_del_hotel_pkg (hotel_package_id), ADD CONSTRAINT fk_del_hotel_pkg FOREIGN KEY (hotel_package_id) REFERENCES hotel_packages(id) ON DELETE SET NULL',
            'hotel_rate_snapshot_rm' => 'ADD COLUMN hotel_rate_snapshot_rm DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER hotel_package_id',
            'position_id' => 'ADD COLUMN position_id INT UNSIGNED NULL AFTER convention_position, ADD INDEX idx_del_pos (position_id), ADD CONSTRAINT fk_del_pos FOREIGN KEY (position_id) REFERENCES convention_positions(id) ON DELETE SET NULL',
            'accommodation_type_id' => 'ADD COLUMN accommodation_type_id INT UNSIGNED NULL AFTER accommodation_type, ADD INDEX idx_del_acc (accommodation_type_id), ADD CONSTRAINT fk_del_acc FOREIGN KEY (accommodation_type_id) REFERENCES accommodation_types(id) ON DELETE SET NULL',
        ];
        foreach ($additions as $col => $ddl) {
            if ($pdo->query("SHOW COLUMNS FROM convention_delegates LIKE '{$col}'")->fetch() === false) {
                $pdo->exec("ALTER TABLE convention_delegates {$ddl}");
            }
        }
    }

    private function ensureDelegateEmailAndRepApprovalColumns(PDO $pdo): void
    {
        if ($pdo->query("SHOW COLUMNS FROM convention_delegates LIKE 'email'")->fetch() === false) {
            $pdo->exec("ALTER TABLE convention_delegates ADD COLUMN email VARCHAR(190) NULL DEFAULT NULL AFTER phone, ADD INDEX idx_delegate_email (email)");
        }
        if ($pdo->query("SHOW COLUMNS FROM convention_delegates LIKE 'roommate_name'")->fetch() === false) {
            $pdo->exec("ALTER TABLE convention_delegates ADD COLUMN roommate_name VARCHAR(160) NULL DEFAULT NULL AFTER hotel_package");
        }
        $repCols = [
            'rep_status' => "ADD COLUMN rep_status ENUM('none','pending','approved','rejected') NOT NULL DEFAULT 'none' AFTER affiliate_name",
            'rep_affiliate_name' => "ADD COLUMN rep_affiliate_name VARCHAR(190) NULL DEFAULT NULL AFTER rep_status",
            'rep_notes' => "ADD COLUMN rep_notes VARCHAR(500) NULL DEFAULT NULL AFTER rep_affiliate_name",
            'rep_requested_at' => "ADD COLUMN rep_requested_at TIMESTAMP NULL DEFAULT NULL AFTER rep_notes",
            'rep_reviewed_at' => "ADD COLUMN rep_reviewed_at TIMESTAMP NULL DEFAULT NULL AFTER rep_requested_at",
        ];
        $addedRepStatus = false;
        foreach ($repCols as $col => $ddl) {
            if ($pdo->query("SHOW COLUMNS FROM member_users LIKE '{$col}'")->fetch() === false) {
                $pdo->exec("ALTER TABLE member_users {$ddl}");
                if ($col === 'rep_status') {
                    $addedRepStatus = true;
                }
            }
        }
        if ($addedRepStatus) {
            // Pre-seeded official society accounts & accounts that already submitted a batch stay approved
            $pdo->exec("UPDATE member_users SET rep_status = 'approved' WHERE member_code LIKE 'ASSOC-%'");
            $pdo->exec(
                "UPDATE member_users m
                 INNER JOIN convention_registrations r ON r.member_id = m.id
                 SET m.rep_status = 'approved'
                 WHERE m.rep_status = 'none'"
            );
        }
    }

    private function ensureRagAnswerCacheTable(PDO $pdo): void
    {
        if ($pdo->query("SHOW COLUMNS FROM chat_messages LIKE 'session_id'")->fetch() === false) {
            $pdo->exec("ALTER TABLE chat_messages ADD COLUMN session_id VARCHAR(64) NOT NULL DEFAULT 'default' AFTER actor_id, ADD INDEX idx_chat_actor_session (actor_role, actor_id, session_id, id)");
        }
        $pdo->exec(
            "CREATE TABLE IF NOT EXISTS rag_answer_cache (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                cache_scope VARCHAR(80) NOT NULL,
                lang VARCHAR(8) NOT NULL DEFAULT 'zh',
                query_hash CHAR(64) NOT NULL,
                normalized_query VARCHAR(500) NOT NULL,
                tokens_json TEXT NOT NULL,
                answer_text MEDIUMTEXT NOT NULL,
                sources_json TEXT NOT NULL,
                context_hash CHAR(64) NOT NULL,
                hit_count INT UNSIGNED NOT NULL DEFAULT 0,
                last_hit_at TIMESTAMP NULL DEFAULT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq_rag_cache_scope_hash (cache_scope, query_hash, context_hash),
                INDEX idx_rag_cache_scope_ctx (cache_scope, context_hash, last_hit_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
    }

    private function seedCatalogTables(PDO $pdo): void
    {
        $hpStmt = $pdo->prepare(
            'INSERT IGNORE INTO hotel_packages (code, hotel_name, room_type, rate_rm, is_active, sort_order)
             VALUES (:code, :hotel, :room, :rate, 1, :sort)'
        );
        $hotelSeeds = [
            ['A1', 'Sunway Resort Hotel', 'King Deluxe Room', 597.00, 1],
            ['A2', 'Sunway Resort Hotel', 'Twin Deluxe Room', 597.00, 2],
            ['B1', 'Sunway Pyramid Hotel', 'Deluxe King Room', 397.00, 3],
            ['B2', 'Sunway Pyramid Hotel', 'Deluxe Twin Room', 397.00, 4],
        ];
        foreach ($hotelSeeds as $h) {
            $hpStmt->execute([':code' => $h[0], ':hotel' => $h[1], ':room' => $h[2], ':rate' => $h[3], ':sort' => $h[4]]);
        }

        $posStmt = $pdo->prepare(
            'INSERT IGNORE INTO convention_positions (code, name_zh, name_en, fee_rm, is_observer, is_active, sort_order)
             VALUES (:code, :zh, :en, :fee, :obs, 1, :sort)'
        );
        $posSeeds = [
            ['central_committee', '马潮联会常委', 'FTAM Standing Committee', 0.00, 0, 1],
            ['youth_committee', '马潮联青中委', 'Youth Central Committee', 0.00, 0, 2],
            ['women_committee', '马潮联妇中委', 'Women Central Committee', 0.00, 0, 3],
            ['ftam_chief', '马潮联会大会首席代表', 'FTAM Chief Delegate', 0.00, 0, 4],
            ['ftam_deputy', '马潮联会大会副首席代表', 'FTAM Deputy Chief Delegate', 0.00, 0, 5],
            ['youth_chief', '马潮联青大会首席代表', 'Youth Chief Delegate', 0.00, 0, 6],
            ['youth_deputy', '马潮联青大会副首席代表', 'Youth Deputy Chief Delegate', 0.00, 0, 7],
            ['women_chief', '马潮联妇大会首席代表', 'Women Chief Delegate', 0.00, 0, 8],
            ['women_deputy', '马潮联妇大会副首席代表', 'Women Deputy Chief Delegate', 0.00, 0, 9],
            ['observer', '大会列席代表', 'Convention Observer', 150.00, 1, 10],
        ];
        foreach ($posSeeds as $p) {
            $posStmt->execute([':code' => $p[0], ':zh' => $p[1], ':en' => $p[2], ':fee' => $p[3], ':obs' => $p[4], ':sort' => $p[5]]);
        }

        $accStmt = $pdo->prepare(
            'INSERT IGNORE INTO accommodation_types (code, name_zh, name_en, requires_hotel, bills_hotel, is_active, sort_order)
             VALUES (:code, :zh, :en, :req, :bill, 1, :sort)'
        );
        $accSeeds = [
            ['booked', '选择酒店住宿配套', 'Select Hotel Accommodation Package', 1, 1, 1],
            ['shared', '与其他同行者共房', 'Sharing Room with Companion', 1, 0, 2],
            ['self_managed', '住宿自理', 'Self-Arranged Accommodation', 0, 0, 3],
        ];
        foreach ($accSeeds as $a) {
            $accStmt->execute([':code' => $a[0], ':zh' => $a[1], ':en' => $a[2], ':req' => $a[3], ':bill' => $a[4], ':sort' => $a[5]]);
        }
        $pdo->exec("UPDATE accommodation_types SET name_zh = '选择酒店住宿配套', name_en = 'Select Hotel Accommodation Package' WHERE code = 'booked'");
        $pdo->exec("UPDATE convention_delegates SET accommodation_type = '选择酒店住宿配套' WHERE accommodation_type = '已线上预订酒店'");

        $actStmt = $pdo->prepare(
            'INSERT IGNORE INTO convention_activities (code, seq, label_zh, label_en, exclusive_group, is_featured, is_active)
             VALUES (:code, :seq, :zh, :en, :eg, :feat, 1)'
        );
        foreach (\Teochew\Domain\RegistrationCatalog::activities() as $act) {
            $actStmt->execute([
                ':code' => $act['id'],
                ':seq' => $act['seq'],
                ':zh' => $act['label'],
                ':en' => '',
                ':eg' => $act['exclusive_group'] ?? null,
                ':feat' => in_array($act['id'], ['act_12', 'act_16', 'act_18'], true) ? 1 : 0,
            ]);
        }

        $mealStmt = $pdo->prepare(
            'INSERT IGNORE INTO meal_categories (code, label_zh, label_en, options_json, sort_order, is_active)
             VALUES (:code, :zh, :en, :opts, :sort, 1)'
        );
        foreach (\Teochew\Domain\RegistrationCatalog::meals() as $idx => $m) {
            $mealStmt->execute([
                ':code' => $m['id'],
                ':zh' => $m['label'],
                ':en' => '',
                ':opts' => json_encode($m['options'], JSON_UNESCAPED_UNICODE),
                ':sort' => $idx + 1,
            ]);
        }
    }

    private function backfillNormalizedDelegates(PDO $pdo): void
    {
        $pkgMap = [];
        foreach ($pdo->query('SELECT id, code, rate_rm FROM hotel_packages')->fetchAll() as $r) {
            $pkgMap[(string)$r['code']] = ['id' => (int)$r['id'], 'rate' => (float)$r['rate_rm']];
        }
        $posMap = [];
        foreach ($pdo->query('SELECT id, name_zh FROM convention_positions')->fetchAll() as $r) {
            $posMap[(string)$r['name_zh']] = (int)$r['id'];
        }
        $accMap = [];
        foreach ($pdo->query('SELECT id, name_zh FROM accommodation_types')->fetchAll() as $r) {
            $accMap[(string)$r['name_zh']] = (int)$r['id'];
        }
        $actMap = [];
        foreach ($pdo->query('SELECT id, code FROM convention_activities')->fetchAll() as $r) {
            $actMap[(string)$r['code']] = (int)$r['id'];
        }
        $mealMap = [];
        foreach ($pdo->query('SELECT id, code FROM meal_categories')->fetchAll() as $r) {
            $mealMap[(string)$r['code']] = (int)$r['id'];
        }

        $rows = $pdo->query(
            'SELECT id, convention_position, accommodation_type, hotel_package, hotel_package_id, position_id, accommodation_type_id, activities_json, meals_json
             FROM convention_delegates'
        )->fetchAll();

        $upd = $pdo->prepare(
            'UPDATE convention_delegates
             SET hotel_package_id = :hpid, hotel_rate_snapshot_rm = :rate, position_id = :pid, accommodation_type_id = :aid
             WHERE id = :id'
        );
        $insAct = $pdo->prepare(
            'INSERT IGNORE INTO delegate_activities (delegate_id, activity_id, participating) VALUES (:did, :aid, :part)'
        );
        $insMeal = $pdo->prepare(
            'INSERT IGNORE INTO delegate_meals (delegate_id, meal_category_id, selected_option) VALUES (:did, :mcid, :opt)'
        );

        foreach ($rows as $row) {
            $did = (int)$row['id'];
            $code = \Teochew\Domain\RegistrationCatalog::resolveHotelCode((string)($row['hotel_package'] ?? ''));
            $hpid = $code !== null && isset($pkgMap[$code]) ? $pkgMap[$code]['id'] : null;
            $rate = $code !== null && isset($pkgMap[$code]) ? $pkgMap[$code]['rate'] : 0.0;
            $pid = $posMap[(string)$row['convention_position']] ?? null;
            $aid = $accMap[(string)$row['accommodation_type']] ?? null;

            if ($row['hotel_package_id'] === null || $row['position_id'] === null || $row['accommodation_type_id'] === null) {
                $upd->execute([':hpid' => $hpid, ':rate' => $rate, ':pid' => $pid, ':aid' => $aid, ':id' => $did]);
            }

            $acts = json_decode((string)$row['activities_json'], true);
            if (is_array($acts)) {
                foreach ($acts as $actCode => $val) {
                    if (isset($actMap[$actCode]) && $val === '参与') {
                        $insAct->execute([':did' => $did, ':aid' => $actMap[$actCode], ':part' => 1]);
                    }
                }
            }
            $meals = json_decode((string)$row['meals_json'], true);
            if (is_array($meals)) {
                foreach ($meals as $mealCode => $opt) {
                    if (isset($mealMap[$mealCode]) && is_string($opt) && $opt !== '') {
                        $insMeal->execute([':did' => $did, ':mcid' => $mealMap[$mealCode], ':opt' => $opt]);
                    }
                }
            }
        }
    }

    private function seedSuperadmin(PDO $pdo): void
    {
        $email = strtolower(trim($this->config->get('SUPERADMIN_EMAIL', 'ai@qiu.edu.my')));
        $name = $this->config->get('SUPERADMIN_NAME', 'Super Administrator');
        $password = $this->config->get('SUPERADMIN_INITIAL_PASSWORD', 'ChangeMe@Teochew2027!');

        $stmt = $pdo->prepare('SELECT id FROM admin_users WHERE email = :email LIMIT 1');
        $stmt->execute([':email' => $email]);
        if ($stmt->fetch() !== false) {
            return;
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $insert = $pdo->prepare(
            'INSERT INTO admin_users (email, display_name, password_hash, role, is_active)
             VALUES (:email, :name, :hash, :role, 1)'
        );
        $insert->execute([
            ':email' => $email,
            ':name' => $name,
            ':hash' => $hash,
            ':role' => 'superadmin',
        ]);

        // Dedicated Admin account for host: Selangor & Kuala Lumpur Teo Chew Association (#54)
        $hostEmail = strtolower(trim($this->config->get('HOST_ADMIN_EMAIL', 'admin@selklteochew.org.my')));
        $chkHost = $pdo->prepare('SELECT id FROM admin_users WHERE email = :email LIMIT 1');
        $chkHost->execute([':email' => $hostEmail]);
        if ($chkHost->fetch() === false) {
            $hostPass = $this->config->get('HOST_ADMIN_INITIAL_PASSWORD', 'Teochew@2027Admin!');
            $insert->execute([
                ':email' => $hostEmail,
                ':name' => '雪隆潮州会馆 (Selangor & KL Teo Chew Association)',
                ':hash' => password_hash($hostPass, PASSWORD_DEFAULT),
                ':role' => 'admin',
            ]);
        }
    }

    private function seedSettings(PDO $pdo): void
    {
        $defaults = [
            'convention_title' => "2027年\n马潮联会第88届\n马潮联青第53届\n马潮联妇第27届\n全国代表大会",
            'convention_dates' => '2027年8月15日至8月17日',
            'convention_venue' => '吉隆坡双威度假酒店 Sunway Resort Hotel',
            'registration_deadline' => '2027年7月15日',
            'registration_open' => '1',
            'registration_closed_message' => "2027 年马潮联全国代表大会在线报名通道目前已关闭，暂不接受新的报名提交。\n\n如需协助、核对已提交资料或办理代表替换，请联系大会秘书处：+603-2078 2492 / ai@qiu.edu.my。",
            'bank_name' => 'Maybank (MBB)',
            'bank_account_name' => 'THE SELANGOR AND KUALA LUMPUR TEO CHEW ASSOCIATION',
            'bank_account_no' => '5140 8445 5047',
            'terms_and_conditions' => $this->officialTermsAndConditions(),
            'secretariat_email' => 'ai@qiu.edu.my',
            'secretariat_phone' => '+603-2078 2492',
        ];

        $stmt = $pdo->prepare(
            'INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES (:k, :v)'
        );
        foreach ($defaults as $key => $value) {
            $stmt->execute([':k' => $key, ':v' => $value]);
        }

        // Upgrade legacy placeholder bank details to official Maybank details automatically
        $pdo->exec("UPDATE app_settings SET setting_value = 'Maybank (MBB)' WHERE setting_key = 'bank_name' AND setting_value LIKE 'Public Bank%'");
        $pdo->exec("UPDATE app_settings SET setting_value = 'THE SELANGOR AND KUALA LUMPUR TEO CHEW ASSOCIATION' WHERE setting_key = 'bank_account_name' AND setting_value LIKE 'Persatuan Teochew Selangor%'");
        $pdo->exec("UPDATE app_settings SET setting_value = '5140 8445 5047' WHERE setting_key = 'bank_account_no' AND setting_value LIKE '3123-4567-89%'");

        // Backfill official revised 2027 FTAM Registration Terms & Conditions when blank
        $tcStmt = $pdo->prepare(
            "UPDATE app_settings SET setting_value = :v
             WHERE setting_key = 'terms_and_conditions' AND (setting_value IS NULL OR TRIM(setting_value) = '')"
        );
        $tcStmt->execute([':v' => $this->officialTermsAndConditions()]);
    }

    private function officialTermsAndConditions(): string
    {
        return <<<'TC'
REGISTRATION TERMS & CONDITIONS
2027 FTAM National Convention
15–17 August 2027
Organiser: The Selangor and Kuala Lumpur Teo Chew Association (雪隆潮州会馆)

1. Registration and Information
1.1 Participants shall ensure that all information provided during registration is accurate, complete and up to date.
1.2 For bulk registrations submitted on behalf of an association, the authorised representative responsible for submitting the registration shall provide their own personal and contact details and shall be responsible for the accuracy and completeness of the information submitted on behalf of the participants.
1.3 Participants may review and amend their registration details through the registration portal before submitting the registration form.
1.4 Once the registration has been submitted, any subsequent amendments shall be communicated to the Organiser. Substitutions and changes to confirmed bookings shall be subject to the Organiser's approval and the applicable provisions of these Terms & Conditions. Requests to correct inaccurate personal or contact information shall be processed separately from participant substitution requests. Only the Organiser or its authorised personnel shall be permitted to amend the submitted registration details.
1.5 The initial registration deadline shall be 15 March 2027. Registration forms received from 16 March 2027 onwards shall continue to be accepted, subject to availability and the Organiser's approval. Preferential hotel room rates and room availability shall not be guaranteed for such late registrations.
1.6 Confirmed registration may be transferred to another eligible participant, provided that the request is submitted to the Organiser no later than 31 May 2027, subject to the Organiser's prior approval. Any additional charges arising from such transfer shall be borne by the participant or the respective association. No new transfer request will be accepted after the stipulated deadline. Requests received by that date remain subject to the applicable approval and verification requirements and may be processed thereafter.
1.7 Late registration shall not guarantee hotel accommodation, preferred seating or participation in activities with limited capacity.
1.8 Registration may be submitted by an individual participant or by an authorised association representative on behalf of participants, in accordance with the registration arrangements specified for the relevant attendee category. VIP and invited-guest status shall be verified by the Organising Secretariat.
1.9 Approval of a participant substitution does not, by itself, transfer any hotel booking. Any corresponding hotel guest-name change shall be separately requested and approved in accordance with Clause 3.

2. Registration Fees and Payment
2.1 All registration fees paid are non-refundable in the event of cancellation or non-attendance by a participant, subject to the approved transfer arrangements under Clause 1.6, Clause 6.4 and applicable law.
2.2 Registration shall be confirmed by the Organiser after verification of the registration particulars and, where a registration fee is payable, receipt and verification of the full registration fee.
2.3 Submission of a registration form does not itself constitute confirmation. Participants in categories confirmed by the Organiser as exempt from the registration fee may receive registration confirmation without paying that fee. Any other charge expressly stated as applicable to their booking remains payable.
2.4 Participants or their respective associations whose registration forms are received on or before 15 March 2027 shall settle all applicable registration fees, hotel accommodation fees and other applicable charges in full no later than 31 March 2027 to retain their confirmed preferential hotel room rates. Payments for registrations received from 16 March 2027 onwards, and for additional arrangements or charges first notified after 31 March 2027, shall be made by the deadlines stated in the Organiser's payment instructions. Eligibility for preferential hotel room rates remains subject to Clause 3.5.
2.5 Subject to Clause 6.4 and applicable law, participants who fail to attend the Convention or choose not to utilise confirmed event arrangements shall not be entitled to any refund.
2.6 All payments shall be made through the payment methods or bank accounts officially designated by the Organiser. Participants shall retain their proof of payment for verification purposes.
2.7 The registration fee of RM150 applies to delegates and members of the 59 affiliated Teo Chew Associations. No registration fee is payable by participants in other categories approved by the Organiser.
2.8 The charging basis, included activities and any separate dinner, seat or table charges shall be stated in the approved fee schedule and registration guidelines displayed before submission and payment. Exemption from the registration fee does not, by itself, waive any other charge expressly stated as applicable to the participant's booking.
2.9 Where a participant falls within more than one attendee category, the applicable registration fee or exemption shall be confirmed by the Organiser in accordance with the approved fee guidelines.

3. Hotel Accommodation
3.1 All hotel accommodation fees paid are non-refundable in the event of cancellation or non-use by a participant, subject to the applicable hotel booking conditions disclosed before payment, Clause 6.4 and applicable law.
3.2 Confirmed hotel bookings may be transferred to another person, provided that the request is submitted to the Organiser no later than 31 May 2027, subject to the Organiser's prior approval and the applicable hotel booking conditions.
3.3 Any additional charges arising from such transfer shall be borne by the participant or the respective association. No new transfer request will be accepted after 31 May 2027. Requests received by that date remain subject to the Organiser's approval and the applicable hotel booking conditions and may be processed thereafter.
3.4 Hotel accommodation shall be subject to room availability and confirmation of full payment.
3.5 The preferential hotel room rates arranged for the Convention are as follows:
• Sunway Resort Hotel – RM597 per room per night.
• Sunway Pyramid Hotel – RM397 per room per night.
The above preferential rates are available to participants whose registration forms are received on or before 15 March 2027, subject to room availability and the Organiser's confirmation of the applicable hotel accommodation requirements and rates. All applicable registration fees, hotel accommodation fees and other charges must be paid in full no later than 31 March 2027 to retain those confirmed preferential rates. For registrations received from 16 March 2027 onwards, hotel accommodation shall be subject to room availability and the rates specifically quoted and confirmed by the Organiser; preferential rates are not guaranteed. Participants are encouraged to confirm their hotel room requirements early. Convention registration alone does not reserve hotel rooms or guarantee preferential rates for additional accommodation requested later.
3.6 Any additional hotel charges, including room upgrades, additional occupants, extended stays, early check-in, late check-out, room service, personal expenses and damage caused by participants, shall be borne by the respective participants.
3.7 Participants shall comply with the respective hotel's terms and conditions, rules and regulations.
3.8 The Organiser shall not be responsible for additional accommodation expenses arising from changes requested by participants.
3.9 Room preferences, including room types, bed configurations, adjoining rooms and special accommodation requirements, shall be subject to availability and confirmation by the respective hotels.
3.10 The applicable room category, permitted occupancy, eligible stay dates, breakfast and other inclusions, and any applicable taxes, service charges or other compulsory additional charges shall be stated in the hotel booking schedule displayed before confirmation and payment. A change of hotel guest name does not, by itself, authorise any change to the room type, stay dates or number of rooms.

4. Event Arrangements and Seat Allocation
4.1 Subject to Clauses 6 and 13.4, the Organiser reserves the right to make reasonable changes to the event programme, schedule, venue, seating arrangements or other arrangements where necessary for operational, safety or other legitimate Convention purposes.
4.2 Participants shall be notified of significant changes through email, the official registration portal, WhatsApp or other official communication channels designated by the Organiser.
4.3 Participation in activities with limited capacity shall be subject to availability and confirmation by the Organiser.
4.4 The Organiser reserves the right to allocate and rearrange seating for meetings, seminars, dinners and other Convention activities, taking into consideration operational requirements, protocol and overall event arrangements.
4.5 Participants shall occupy their designated seats and shall not exchange or change seats without the Organiser's approval.
4.6 Participants at the dinner on 16 August 2027 will mainly comprise delegates and members of the 59 affiliated Teo Chew Associations, together with VIPs and invited guests. Participation at the dinner on 17 August 2027 will also extend to local associations, local businesspeople and other invited guests. VIPs and invited guests may attend both dinners. Attendance at each dinner shall be selected, recorded and confirmed separately, subject to availability and the Organiser's confirmation. The applicable registration arrangements and any dinner charges or exemptions shall be stated in the registration guidelines displayed before submission. Seating shall be allocated separately for each dinner.
4.7 Registration for the Convention or attendance at its dinners and other activities does not, by itself, confer accreditation as a delegate or any voting rights. Such accreditation and rights remain subject to the Federation's constitution and applicable Convention rules.

5. Photography and Videography
5.1 Photographs and videos may be taken during the Convention for documentation, publicity, promotional, cultural, educational, archival and other related purposes.
5.2 By participating in the Convention, participants acknowledge that such photographs and videos may be used by the Organiser for event-related publicity and promotional purposes, including official publications, websites, social media platforms and the promotion and preservation of Teochew culture and heritage for future generations.
5.3 Photographs and videos taken for general event documentation and publicity shall be distinguished from photographs and biometric data collected specifically for facial recognition and admission verification purposes under Clause 7.

6. Unforeseen Circumstances and Organiser's Rights
6.1 The Organiser reserves the right to make necessary adjustments to the event arrangements in response to unforeseen circumstances.
6.2 The Organiser reserves the right to make the final decision on administrative and operational matters relating to the Convention and its arrangements.
6.3 In the event of unforeseen circumstances beyond the Organiser's reasonable control, including but not limited to natural disasters, severe weather conditions, fire, public health emergencies, royal decree, government restrictions, security concerns, disruption of essential services or other force majeure events, the Organiser reserves the right to amend, relocate, reschedule, postpone, suspend or cancel any part of the Convention or the entire Convention.
6.4 Where the Convention or a confirmed activity is materially changed, postponed or cancelled by the Organiser, the Organiser shall promptly notify affected participants of the revised arrangements and the applicable treatment of registration fees, hotel accommodation payments and other charges for affected services. Any refunds, credits or alternative arrangements shall be handled in accordance with the cancellation and refund policy disclosed before payment, the applicable hotel booking conditions and applicable law. Nothing in Clauses 2.1, 2.5 or 3.1 shall exclude any refund or other remedy required by law.

7. Personal Data Protection and Privacy
7.1 Personal information collected during registration shall be used for purposes relating to the administration, organisation, management and operation of the Convention.
7.2 Such information may be disclosed to authorised personnel, hotels, event management teams and appointed service providers to the extent necessary for the Convention arrangements.
7.3 Personal data shall be collected, processed, stored and protected in accordance with the Malaysian Personal Data Protection Act 2010, including any amendments thereto, where applicable.
7.4 Personal information shall not be sold, disclosed or used for unrelated commercial or promotional purposes without the appropriate consent of the participants.
7.5 If facial recognition is offered as an optional admission verification method, facial images collected for that purpose and biometric data shall be subject to separate explicit consent, collected and processed only after separate explicit consent has been obtained and recorded. Such processing shall be subject to appropriate security measures and a clearly defined retention period stated in the separate privacy notice.
7.6 An alternative admission verification method shall be made available to participants who do not consent to facial recognition or who subsequently withdraw their consent. Refusal or withdrawal of such consent shall not affect their entitlement to attend activities for which their registration has otherwise been confirmed.
7.7 Personal data shall be retained only for as long as reasonably necessary for the purposes notified to participants or as required by law. Where facial recognition is used, the retention period and secure deletion arrangements for facial images collected for that purpose and biometric data shall be specified in the separate privacy notice before collection. Data no longer required shall be securely deleted or irreversibly anonymised, as appropriate.
7.8 Participants may contact the Organiser through its designated contact channels regarding access to, correction of or other matters relating to their personal data.
7.9 Before personal data is collected, the Organiser shall make available a separate Personal Data Protection Notice in Bahasa Malaysia and English, with a Chinese translation where provided. The notice shall describe the data collected, its sources and purposes, whether its provision is obligatory or voluntary and the consequences of non-provision, relevant recipient categories, retention arrangements, applicable rights and choices, and the designated contact details for privacy enquiries.

8. Electronic Registration, QR Code and Admission
8.1 Each confirmed participant shall be issued an individual registration identification or QR code for verification and admission to the relevant Convention activities.
8.2 The QR code shall be personal to the registered participant and shall not be shared, duplicated, misused or transferred without the Organiser's prior approval.
8.3 Upon approval of a registration transfer under Clause 1.6, the Organiser shall update the registration particulars, invalidate the original QR code and issue a replacement QR code to the approved replacement participant. The registration reference number may remain unchanged. Pending issue of the replacement QR code, admission shall be subject to identity verification by the Organiser.
8.4 Upon approval of the transfer, the original participant shall cease to be entitled to use the registration, QR code or any associated Convention entitlements.
8.5 Participants shall comply with the prescribed electronic registration, check-in and admission verification procedures.
8.6 The Organiser reserves the right to verify the identity and registration status of any participant before granting admission.
8.7 The Organiser may maintain attendance records for event administration, seating arrangements, operational coordination and participation monitoring.
8.8 The Organiser reserves the right to deactivate any QR code found to have been duplicated, misused or used by an unauthorised person.

9. Participant Responsibilities and Conduct
9.1 Participants shall comply with all reasonable instructions, rules and regulations issued by the Organiser, hotels and event venues.
9.2 Participants shall conduct themselves appropriately and respect other participants, event personnel, facilities and property.
9.3 Participants shall be responsible for any loss or damage caused by their own acts, negligence or misconduct.
9.4 The Organiser reserves the right to refuse admission or require any participant to leave an activity where their conduct compromises the safety, security or proper operation of the Convention.
9.5 Participants shall be responsible for monitoring official announcements and communications issued by the Organiser and ensuring that their registered contact details remain accurate and accessible.

10. Personal Belongings, Health and Insurance
10.1 Participants shall be responsible for the safekeeping of their personal belongings, valuables and travel documents throughout the Convention.
10.2 Participants are encouraged to arrange their own travel, medical and personal accident insurance, where necessary.
10.3 Participants requiring special dietary arrangements, accessibility assistance or other support shall notify the Organiser in advance and provide only the information reasonably necessary to arrange such assistance. Any health information or other sensitive personal data shall be handled in accordance with Clause 7 and applicable consent requirements. The Organiser shall endeavour to accommodate such requests, subject to availability and practical arrangements.
10.4 Participants shall ensure that they are medically and physically fit to participate in their selected activities, particularly sporting, recreational and outdoor activities.
10.5 Participants shall observe all applicable safety instructions and exercise reasonable care for their own safety and the safety of others.

11. Participants Under 18 Years of Age
11.1 Participants below the age of 18 years shall obtain the prior consent of their parent or legal guardian before registering for or participating in the Convention.
11.2 Such participants shall be accompanied and supervised by their parent, legal guardian or a responsible adult duly authorised by their parent or legal guardian throughout the relevant Convention activities.
11.3 The accompanying adult shall be responsible for the supervision, conduct, safety and welfare of the minor.
11.4 The Organiser reserves the right to require documentary evidence of parental or legal guardian consent and to impose appropriate age restrictions for specific activities on safety or operational grounds.
11.5 Where consent is required for the collection and processing of a minor's personal data, photographs or biometric data, such consent shall be obtained and recorded from the minor's parent, legal guardian or person with parental responsibility.

12. Limitation of Liability
12.1 To the extent permitted by law, the Organiser shall not be liable for any loss, theft or damage to personal belongings, personal expenses, travel disruption, accident, illness or injury arising from circumstances beyond the Organiser's reasonable control.
12.2 Hotel accommodation, transportation, tours and other services provided by independent third-party service providers shall be subject to their respective terms and conditions.
12.3 The Organiser shall not be liable for any independent act, omission, negligence, default, delay, cancellation or failure of such third-party service providers, except to the extent that the Organiser is legally responsible.
12.4 Subject to Clause 12.5 and to the extent permitted by law, the Organiser shall not be liable for indirect or consequential losses arising from participation in, changes to, postponement or cancellation of the Convention.
12.5 Nothing in these Terms & Conditions shall exclude or restrict the Organiser's liability for death or personal injury caused by its negligence, or for fraud, fraudulent misrepresentation or wilful misconduct. Nothing in these Terms & Conditions shall exclude or restrict any other liability or any statutory right or remedy that cannot lawfully be excluded or restricted.

13. Amendments to Terms & Conditions
13.1 The Organiser reserves the right to amend, supplement or update these Terms & Conditions before the commencement of the Convention where reasonably necessary for administrative, operational, safety, legal or regulatory purposes.
13.2 Participants shall be notified of material amendments through email, the official registration portal, WhatsApp or other official communication channels designated by the Organiser.
13.3 The latest approved version of these Terms & Conditions shall be made available on the official registration portal, together with its effective date.
13.4 Amendments shall not retrospectively impose additional financial obligations or materially reduce confirmed participant entitlements without the necessary consent or lawful basis.

14. Acceptance of Terms & Conditions
14.1 Participants shall read, understand and accept these Terms & Conditions before submitting their registration.
14.2 For bulk registrations, the authorised representative of the respective association shall ensure that all participants are informed of these Terms & Conditions and that any required individual consent is properly obtained.
14.3 Acceptance of these Terms & Conditions through the official registration portal shall constitute acknowledgement and agreement by the participant or their duly authorised representative.
14.4 The Organiser shall retain electronic records of such acceptance, together with the applicable version and effective date of these Terms & Conditions accepted by each participant or authorised representative, for administrative and verification purposes, subject to Clause 7.
14.5 Submission of a bulk registration or acceptance of these Terms & Conditions shall not, by itself, constitute consent to optional facial recognition or any other processing requiring separate consent. Such consent shall be separately obtained and recorded from the participant or, where applicable, the person legally authorised to give that consent on the participant's behalf.

15. Prevailing Language
15.1 These Terms & Conditions may be made available in English, Chinese and Bahasa Malaysia.
15.2 In the event of any inconsistency, discrepancy, ambiguity or difference in interpretation between the respective language versions, the English version shall prevail.

16. Governing Law and Jurisdiction
16.1 These Terms & Conditions shall be governed by and construed in accordance with the laws of Malaysia.
16.2 Subject to any right to refer a matter to a competent statutory tribunal or other authority, any dispute arising out of or in connection with these Terms & Conditions shall be subject to the jurisdiction of the courts of Malaysia.
16.3 The parties are encouraged to resolve any dispute amicably through consultation with the Organiser before commencing legal proceedings.

17. Severability
17.1 If any provision of these Terms & Conditions is found to be invalid, unlawful or unenforceable, such provision shall be severed or modified to the minimum extent necessary.
17.2 The validity and enforceability of the remaining provisions shall not be affected and shall continue in full force and effect.

18. Organiser and Official Contact Information
18.1 For the purposes of these Terms & Conditions, the Organiser refers to:
The Selangor and Kuala Lumpur Teo Chew Association (雪隆潮州会馆)
Being the host association of the 2027 FTAM National Convention scheduled to be held from 15 to 17 August 2027.
18.2 All enquiries, registration amendments, participant replacement requests, hotel booking transfers and other Convention-related matters shall be directed to the Organiser through its designated official contact channels, as published in the registration guidelines and on the official registration portal.
TC;
    }

    /** @return list<array{0:int, 1:string, 2:string, 3:string}> Exact numbered 59-association list from official document */
    private function officialFiftyNineAssociations(): array
    {
        return [
            [1, 'ASSOC-01', '柔佛潮州八邑会馆', '柔佛'],
            [2, 'ASSOC-02', '麻坡潮州会馆', '柔佛'],
            [3, 'ASSOC-03', '峇株吧辖潮州会馆', '柔佛'],
            [4, 'ASSOC-04', '居銮潮州会馆', '柔佛'],
            [5, 'ASSOC-05', '昔加挽潮州会馆', '柔佛'],
            [6, 'ASSOC-06', '笨珍潮州会馆', '柔佛'],
            [7, 'ASSOC-07', '柔佛东甲潮州会馆', '柔佛'],
            [8, 'ASSOC-08', '麻属巴冬潮州会馆', '柔佛'],
            [9, 'ASSOC-09', '柔佛哥打丁宜潮州会馆', '柔佛'],
            [10, 'ASSOC-10', '南亚潮州八邑会馆', '柔佛'],
            [11, 'ASSOC-11', '柔佛古来潮州会馆', '柔佛'],
            [12, 'ASSOC-12', '永平潮州会馆', '柔佛'],
            [13, 'ASSOC-13', '丰盛港潮州会馆', '柔佛'],
            [14, 'ASSOC-14', '乌鲁地南潮州八邑会馆', '柔佛'],
            [15, 'ASSOC-15', '吉玻潮州会馆', '吉玻'],
            [16, 'ASSOC-16', '吉南韩江公会', '吉打'],
            [17, 'ASSOC-17', '吉中潮州会馆', '吉打'],
            [18, 'ASSOC-18', '吉兰丹潮州会馆', '吉兰丹'],
            [19, 'ASSOC-19', '马六甲潮州会馆', '马六甲'],
            [20, 'ASSOC-20', '森美兰潮州会馆', '森美兰'],
            [21, 'ASSOC-21', '马口潮州会馆', '森美兰'],
            [22, 'ASSOC-22', '关丹潮州会馆', '彭亨'],
            [23, 'ASSOC-23', '淡马鲁属潮州会馆', '彭亨'],
            [24, 'ASSOC-24', '北根潮州会馆', '彭亨'],
            [25, 'ASSOC-25', '金马仑韩江公会', '彭亨'],
            [26, 'ASSOC-26', '槟榔屿潮州会馆', '槟城'],
            [27, 'ASSOC-27', '大山脚韩江公会', '槟城'],
            [28, 'ASSOC-28', '霹雳韩江公会', '霹雳'],
            [29, 'ASSOC-29', '北霹雳韩江公会', '霹雳'],
            [30, 'ASSOC-30', '下霹雳韩江公会', '霹雳'],
            [31, 'ASSOC-31', '江沙潮州会馆', '霹雳'],
            [32, 'ASSOC-32', '华都牙也韩江公会', '霹雳'],
            [33, 'ASSOC-33', '马登巴冷美罗韩江公会', '霹雳'],
            [34, 'ASSOC-34', '邦咯岛韩江公会', '霹雳'],
            [35, 'ASSOC-35', '和丰韩江公会', '霹雳'],
            [36, 'ASSOC-36', '曼绒韩江公会', '霹雳'],
            [37, 'ASSOC-37', '霹雳珠宝拱桥韩江公会', '霹雳'],
            [38, 'ASSOC-38', '打巴韩江公会', '霹雳'],
            [39, 'ASSOC-39', '玻璃市潮州公会', '玻璃市'],
            [40, 'ASSOC-40', '亚庇潮州公会', '沙巴'],
            [41, 'ASSOC-41', '山打根潮州公会', '沙巴'],
            [42, 'ASSOC-42', '斗湖潮州公会', '沙巴'],
            [43, 'ASSOC-43', '拿笃潮州公会', '沙巴'],
            [44, 'ASSOC-44', '沙巴内陆省潮州公会', '沙巴'],
            [45, 'ASSOC-45', '纳闽潮州公会', '纳闽'],
            [46, 'ASSOC-46', '古晋潮州公会', '砂拉越'],
            [47, 'ASSOC-47', '诗巫潮州公会', '砂拉越'],
            [48, 'ASSOC-48', '英吉利里潮州公会', '砂拉越'],
            [49, 'ASSOC-49', '沐胶潮州公会', '砂拉越'],
            [50, 'ASSOC-50', '达岛潮州公会', '砂拉越'],
            [51, 'ASSOC-51', '美里潮州公会', '砂拉越'],
            [52, 'ASSOC-52', '斯里阿曼省潮州公会', '砂拉越'],
            [53, 'ASSOC-53', '民都鲁潮州公会', '砂拉越'],
            [54, 'ASSOC-54', '雪隆潮州会馆', '雪隆'],
            [55, 'ASSOC-55', '巴生滨海潮州会馆', '雪兰莪'],
            [56, 'ASSOC-56', '适耕庄潮州会馆', '雪兰莪'],
            [57, 'ASSOC-57', '雪兰莪沙白县韩江公会', '雪兰莪'],
            [58, 'ASSOC-58', '登嘉楼潮州会馆', '登嘉楼'],
            [59, 'ASSOC-59', '甘马挽潮州会馆', '登嘉楼'],
        ];
    }

    private function seedAffiliates(PDO $pdo): void
    {
        // Deactivate legacy pre-official seed rows so only the official 59 associations appear in exact order 1..59
        $pdo->exec("UPDATE affiliates SET is_active = 0 WHERE code NOT LIKE 'ASSOC-%'");

        $upsert = $pdo->prepare(
            'INSERT INTO affiliates (code, name_zh, name_en, region, invite_token, is_active, sort_order)
             VALUES (:code, :name_zh, :name_en, :region, :token, 1, :sort)
             ON DUPLICATE KEY UPDATE name_zh = VALUES(name_zh), region = VALUES(region), is_active = 1, sort_order = VALUES(sort_order)'
        );
        foreach ($this->officialFiftyNineAssociations() as [$num, $code, $nameZh, $region]) {
            $upsert->execute([
                ':code' => $code,
                ':name_zh' => $nameZh,
                ':name_en' => $num === 54 ? 'THE SELANGOR AND KUALA LUMPUR TEO CHEW ASSOCIATION' : null,
                ':region' => $region,
                ':token' => bin2hex(random_bytes(16)),
                ':sort' => $num,
            ]);
        }
    }

    private function seedAssociationAccounts(PDO $pdo): void
    {
        $chk = $pdo->prepare('SELECT id FROM member_users WHERE email = :email LIMIT 1');
        $ins = $pdo->prepare(
            'INSERT INTO member_users (
                member_code, email, display_name, name_en, phone, affiliate_name,
                password_hash, qr_token, onboarding_completed_at, is_active
             ) VALUES (
                :code, :email, :name, :name_en, :phone, :aff,
                :hash, :qr, NOW(), 1
             )'
        );

        // Pre-create dedicated accounts for the remaining 58 associations (#54 Selangor & KL is Admin)
        foreach ($this->officialFiftyNineAssociations() as [$num, $_code, $nameZh, $_region]) {
            if ($num === 54) {
                continue;
            }
            $pad = str_pad((string)$num, 2, '0', STR_PAD_LEFT);
            $email = "assoc{$pad}@teochew2027.my";
            $chk->execute([':email' => $email]);
            if ($chk->fetch() !== false) {
                continue;
            }
            $ins->execute([
                ':code' => "TC27-A{$pad}",
                ':email' => $email,
                ':name' => $nameZh,
                ':name_en' => "Association #{$pad}",
                ':phone' => '',
                ':aff' => $nameZh,
                ':hash' => password_hash("Teochew2027#{$pad}", PASSWORD_DEFAULT),
                ':qr' => bin2hex(random_bytes(16)),
            ]);
        }
    }

    private function seedGallerySamplePhotos(PDO $pdo): void
    {
        $sampleDir = $this->config->rootDir()
            . DIRECTORY_SEPARATOR . 'public'
            . DIRECTORY_SEPARATOR . 'images'
            . DIRECTORY_SEPARATOR . 'gallery-samples';
        if (!is_dir($sampleDir)) {
            return;
        }

        $targetDir = $this->config->uploadDir() . DIRECTORY_SEPARATOR . 'event_photos';
        if (!is_dir($targetDir)) {
            @mkdir($targetDir, 0775, true);
        }

        $samples = [
            [
                'file' => 'ev_seed_person_a.jpg',
                'caption' => '8月16日 马潮联会属会代表团体大合照',
                'uploader' => '大会官方摄影组',
                'clusters' => ['A', 'B'],
            ],
            [
                'file' => 'ev_seed_person_b.jpg',
                'caption' => '8月16日 潮商企业合作签约与握手留影',
                'uploader' => '大会官方摄影组',
                'clusters' => ['C', 'D'],
            ],
            [
                'file' => 'ev_seed_group_ab.jpg',
                'caption' => '8月16日 全国属会理事圆桌交流会',
                'uploader' => '大会官方摄影组',
                'clusters' => ['A', 'B'],
            ],
            [
                'file' => 'ev_seed_04_keynote_a.jpg',
                'caption' => '8月16日 红头船大讲堂主题演讲现场',
                'uploader' => '大会官方摄影组',
                'clusters' => ['A'],
            ],
            [
                'file' => 'ev_seed_05_banquet_b.jpg',
                'caption' => '8月16日 青年团与妇女组专题讨论交流',
                'uploader' => '雪隆潮州会馆宣传组',
                'clusters' => ['C', 'D'],
            ],
            [
                'file' => 'ev_seed_06_gala_group.jpg',
                'caption' => '8月17日 全国代表大会主会场嘉宾互动',
                'uploader' => '大会官方摄影组',
                'clusters' => ['B', 'C'],
            ],
            [
                'file' => 'ev_seed_07_opening_duo.jpg',
                'caption' => '8月15日 迎宾晚宴各属会会长亲切会晤',
                'uploader' => '雪隆潮州会馆宣传组',
                'clusters' => ['D'],
            ],
            [
                'file' => 'ev_seed_08_tea_ceremony.jpg',
                'caption' => '8月16日 会务发展与文化传承分组工作坊',
                'uploader' => '文化展区摄影组',
                'clusters' => ['A', 'B'],
            ],
            [
                'file' => 'ev_seed_09_heritage_expo.jpg',
                'caption' => '8月17日 潮州文化传承专题论坛问答环节',
                'uploader' => '文化展区摄影组',
                'clusters' => ['C'],
            ],
            [
                'file' => 'ev_seed_10_boardroom_brief.jpg',
                'caption' => '8月15日 全国属会正副会长联席会议',
                'uploader' => '大会官方摄影组',
                'clusters' => ['A', 'B'],
            ],
            [
                'file' => 'ev_seed_11_whiteboard_duo.jpg',
                'caption' => '8月15日 马潮联青干部会议分组筹备',
                'uploader' => '雪隆潮州会馆宣传组',
                'clusters' => ['A'],
            ],
            [
                'file' => 'ev_seed_12_dialogue_pair.jpg',
                'caption' => '8月16日 属会代表会务经验交流与记录',
                'uploader' => '大会官方摄影组',
                'clusters' => ['B'],
            ],
            [
                'file' => 'ev_seed_13_one_on_one.jpg',
                'caption' => '8月16日 妇女组代表专访与风采交流',
                'uploader' => '文化展区摄影组',
                'clusters' => ['E'],
            ],
            [
                'file' => 'ev_seed_14_strategy_board.jpg',
                'caption' => '8月16日 马潮联会未来五年发展规划研讨',
                'uploader' => '大会官方摄影组',
                'clusters' => ['C', 'D'],
            ],
            [
                'file' => 'ev_seed_15_smiling_panel.jpg',
                'caption' => '8月16日 潮商青年创业对接洽谈欢笑留影',
                'uploader' => '雪隆潮州会馆宣传组',
                'clusters' => ['C', 'D'],
            ],
            [
                'file' => 'ev_seed_16_team_review.jpg',
                'caption' => '8月17日 大会提案审核小组联合讨论',
                'uploader' => '大会官方摄影组',
                'clusters' => ['C', 'D'],
            ],
            [
                'file' => 'ev_seed_17_digital_workshop.jpg',
                'caption' => '8月17日 红头船数字创新与会务现代化工作坊',
                'uploader' => '大会官方摄影组',
                'clusters' => ['E'],
            ],
            [
                'file' => 'ev_seed_18_speaker_audience.jpg',
                'caption' => '8月17日 青年团主题分享与代表互动现场',
                'uploader' => '雪隆潮州会馆宣传组',
                'clusters' => ['F'],
            ],
            [
                'file' => 'ev_seed_19_forum_listeners.jpg',
                'caption' => '8月17日 红头船大讲堂前排乡贤专心聆听',
                'uploader' => '大会官方摄影组',
                'clusters' => ['F'],
            ],
            [
                'file' => 'ev_seed_20_plenary_presentation.jpg',
                'caption' => '8月17日 全国代表大会全体会议报告环节',
                'uploader' => '大会官方摄影组',
                'clusters' => ['A', 'B'],
            ],
        ];

        // Ensure sample files exist and stay synced with latest stock photos (also heals Render ephemeral disk)
        foreach ($samples as $item) {
            $src = $sampleDir . DIRECTORY_SEPARATOR . $item['file'];
            $dst = $targetDir . DIRECTORY_SEPARATOR . $item['file'];
            if (is_file($src) && (!is_file($dst) || md5_file($src) !== @md5_file($dst))) {
                @copy($src, $dst);
            }
        }

        // Load real 64-dim face descriptors extracted from the 20 stock photos
        $seedFacesPath = $sampleDir . DIRECTORY_SEPARATOR . 'seed-faces.json';
        $seedFacesMap = [];
        if (is_file($seedFacesPath)) {
            $decoded = json_decode((string)file_get_contents($seedFacesPath), true);
            if (is_array($decoded)) {
                $seedFacesMap = $decoded;
            }
        }

        // Idempotently insert any missing seed photos and upgrade legacy 128-dim seed vectors to real 64-dim vectors
        $existingPhotos = [];
        foreach ($pdo->query('SELECT id, stored_filename FROM event_photos')->fetchAll() as $row) {
            $existingPhotos[(string)$row['stored_filename']] = (int)$row['id'];
        }

        $insPhoto = $pdo->prepare(
            'INSERT INTO event_photos
             (uploader_member_id, uploader_admin_id, uploader_name, caption, original_filename, stored_filename, mime_type, face_count)
             VALUES (NULL, NULL, :uname, :cap, :orig, :stored, :mime, :fc)'
        );
        $insFace = $pdo->prepare(
            'INSERT INTO event_photo_faces (photo_id, face_index, box_json, descriptor_json)
             VALUES (:pid, :idx, :box, :desc)'
        );
        $delFaces = $pdo->prepare('DELETE FROM event_photo_faces WHERE photo_id = :pid');
        $updFaceCount = $pdo->prepare('UPDATE event_photos SET face_count = :fc WHERE id = :pid');
        $chkFirstFace = $pdo->prepare('SELECT box_json, descriptor_json FROM event_photo_faces WHERE photo_id = :pid LIMIT 1');

        foreach ($samples as $sampleIdx => $item) {
            $fn = $item['file'];
            if (!is_file($targetDir . DIRECTORY_SEPARATOR . $fn)) {
                continue;
            }
            $realFaces = is_array($seedFacesMap[$fn] ?? null) ? $seedFacesMap[$fn] : [];

            if (isset($existingPhotos[$fn])) {
                $photoId = $existingPhotos[$fn];
                // Upgrade legacy 64-dim or placeholder boxes to real 128-dim FaceNet descriptors once
                $chkFirstFace->execute([':pid' => $photoId]);
                $firstRow = $chkFirstFace->fetch();
                $firstVec = $firstRow ? json_decode((string)$firstRow['descriptor_json'], true) : null;
                $needsUpgrade = !is_array($firstVec) || count($firstVec) !== 128;
                if ($needsUpgrade && $realFaces !== []) {
                    $delFaces->execute([':pid' => $photoId]);
                    foreach ($realFaces as $faceIdx => $f) {
                        $insFace->execute([
                            ':pid' => $photoId,
                            ':idx' => $faceIdx,
                            ':box' => json_encode($f['box'] ?? null),
                            ':desc' => json_encode($f['descriptor']),
                        ]);
                    }
                    $updFaceCount->execute([':fc' => count($realFaces), ':pid' => $photoId]);
                }
                continue;
            }

            $insPhoto->execute([
                ':uname' => $item['uploader'],
                ':cap' => $item['caption'],
                ':orig' => $fn,
                ':stored' => $fn,
                ':mime' => 'image/jpeg',
                ':fc' => count($realFaces),
            ]);
            $photoId = (int)$pdo->lastInsertId();

            foreach ($realFaces as $faceIdx => $f) {
                $insFace->execute([
                    ':pid' => $photoId,
                    ':idx' => $faceIdx,
                    ':box' => json_encode($f['box'] ?? null),
                    ':desc' => json_encode($f['descriptor']),
                ]);
            }
        }
    }

    /** @return list<float> */
    private function makeSeedDescriptor(int $seed): array
    {
        $vec = [];
        $norm = 0.0;
        for ($i = 0; $i < 128; $i++) {
            $v = sin(($seed * 31 + $i * 13) * 0.17) + 0.5 * cos(($seed * 7 + $i * 5) * 0.23);
            $vec[] = $v;
            $norm += $v * $v;
        }
        $len = sqrt($norm) ?: 1.0;
        return array_map(static fn(float $v): float => round($v / $len, 6), $vec);
    }

    /**
     * @param list<float> $base
     * @return list<float>
     */
    private function jitterSeedDescriptor(array $base, int $salt): array
    {
        $vec = [];
        $norm = 0.0;
        foreach ($base as $i => $val) {
            $v = $val + 0.015 * sin(($salt * 19 + $i * 11) * 0.31);
            $vec[] = $v;
            $norm += $v * $v;
        }
        $len = sqrt($norm) ?: 1.0;
        return array_map(static fn(float $v): float => round($v / $len, 6), $vec);
    }
}
