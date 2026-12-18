-- 2027 马潮联全国代表大会 Portal Upgrade Tables (Member Login, Booths, ONNX Gallery, Facial Attendance, Role-Based RAG)

CREATE TABLE IF NOT EXISTS member_users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_code VARCHAR(32) NOT NULL UNIQUE,
    email VARCHAR(190) NOT NULL UNIQUE,
    display_name VARCHAR(120) NOT NULL,
    name_en VARCHAR(150) NULL,
    phone VARCHAR(40) NULL,
    affiliate_name VARCHAR(180) NULL,
    password_hash VARCHAR(255) NOT NULL,
    qr_token CHAR(32) NOT NULL UNIQUE,
    oauth_provider VARCHAR(24) NULL,
    oauth_provider_id VARCHAR(190) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    onboarding_completed_at DATETIME NULL,
    last_login_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_member_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS booths (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    booth_code VARCHAR(24) NOT NULL UNIQUE,
    name_zh VARCHAR(160) NOT NULL,
    name_en VARCHAR(180) NOT NULL,
    category ENUM('tea_heritage', 'culinary', 'tech_ai', 'business_trade', 'arts_opera', 'tourism_walk') NOT NULL,
    zone VARCHAR(120) NOT NULL,
    description_zh TEXT NOT NULL,
    description_en TEXT NOT NULL,
    highlights_zh VARCHAR(255) NOT NULL DEFAULT '',
    highlights_en VARCHAR(255) NOT NULL DEFAULT '',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_booths_cat_active (category, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS image_recommendations (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_id INT UNSIGNED NULL,
    admin_id INT UNSIGNED NULL,
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(120) NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    top_category VARCHAR(40) NOT NULL,
    confidence DECIMAL(6,4) NOT NULL,
    scores_json LONGTEXT NOT NULL,
    recommended_booths_json LONGTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_imgrec_member (member_id, created_at),
    INDEX idx_imgrec_cat (top_category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS face_enrollments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_id INT UNSIGNED NOT NULL UNIQUE,
    descriptor_json LONGTEXT NOT NULL,
    sample_count INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_face_member FOREIGN KEY (member_id) REFERENCES member_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attendance_logs (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_id INT UNSIGNED NULL,
    delegate_id INT UNSIGNED NULL,
    attendee_name VARCHAR(150) NULL,
    attendee_code VARCHAR(40) NULL,
    affiliate_name VARCHAR(180) NULL,
    session_name VARCHAR(160) NOT NULL,
    method ENUM('face_recognition', 'qr_scan', 'manual') NOT NULL DEFAULT 'face_recognition',
    similarity_score DECIMAL(6,4) NULL,
    checked_in_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_att_member FOREIGN KEY (member_id) REFERENCES member_users(id) ON DELETE CASCADE,
    UNIQUE KEY uniq_member_session (member_id, session_name),
    INDEX idx_att_session_time (session_name, checked_in_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rag_documents (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    doc_key VARCHAR(80) NOT NULL UNIQUE,
    title_zh VARCHAR(180) NOT NULL,
    title_en VARCHAR(180) NOT NULL,
    visibility ENUM('public', 'member', 'admin') NOT NULL DEFAULT 'public',
    tags VARCHAR(255) NOT NULL DEFAULT '',
    content_zh TEXT NOT NULL,
    content_en TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_rag_vis (visibility)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_messages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    actor_role ENUM('guest', 'member', 'admin', 'superadmin') NOT NULL,
    actor_id INT UNSIGNED NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sources_json TEXT NULL,
    blocked_by_rbac TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_chat_actor (actor_role, actor_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_photos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uploader_member_id INT UNSIGNED NULL,
    uploader_admin_id INT UNSIGNED NULL,
    uploader_name VARCHAR(120) NOT NULL DEFAULT '',
    caption VARCHAR(255) NOT NULL DEFAULT '',
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(120) NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    face_count INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_event_photos_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_photo_faces (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    photo_id INT UNSIGNED NOT NULL,
    face_index INT UNSIGNED NOT NULL DEFAULT 0,
    box_json TEXT NULL,
    descriptor_json LONGTEXT NOT NULL,
    CONSTRAINT fk_epf_photo FOREIGN KEY (photo_id) REFERENCES event_photos(id) ON DELETE CASCADE,
    INDEX idx_epf_photo (photo_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
