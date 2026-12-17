-- Teochew Showcase (3-Module Webapp) 3NF Schema (MySQL / MariaDB 10.4+ InnoDB utf8mb4)

CREATE TABLE IF NOT EXISTS admin_users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(190) NOT NULL UNIQUE,
    display_name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('superadmin', 'admin') NOT NULL DEFAULT 'admin',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    last_login_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_admin_active (role, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Module 1: Virtual Exhibition & Showcasing Booth (3NF)
CREATE TABLE IF NOT EXISTS booth_categories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    name_zh VARCHAR(120) NOT NULL,
    name_en VARCHAR(120) NOT NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_bcat_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS booth_zones (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    name_zh VARCHAR(140) NOT NULL,
    name_en VARCHAR(140) NOT NULL,
    floor_label VARCHAR(64) NOT NULL DEFAULT '',
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_bzone_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS booths (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    booth_code VARCHAR(24) NOT NULL UNIQUE,
    category_id INT UNSIGNED NOT NULL,
    zone_id INT UNSIGNED NOT NULL,
    name_zh VARCHAR(180) NOT NULL,
    name_en VARCHAR(180) NOT NULL,
    description_zh TEXT NOT NULL,
    description_en TEXT NOT NULL,
    highlights_zh VARCHAR(255) NOT NULL DEFAULT '',
    highlights_en VARCHAR(255) NOT NULL DEFAULT '',
    exhibitor_org VARCHAR(180) NOT NULL DEFAULT '',
    contact_info VARCHAR(180) NOT NULL DEFAULT '',
    video_url VARCHAR(500) NULL,
    cover_stored_name VARCHAR(140) NULL,
    is_featured TINYINT(1) NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_booth_category FOREIGN KEY (category_id) REFERENCES booth_categories(id) ON DELETE RESTRICT,
    CONSTRAINT fk_booth_zone FOREIGN KEY (zone_id) REFERENCES booth_zones(id) ON DELETE RESTRICT,
    INDEX idx_booths_active_sort (is_active, sort_order),
    INDEX idx_booths_cat_zone (category_id, zone_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Module 2: Event Introduction & Information (3NF)
CREATE TABLE IF NOT EXISTS event_days (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    day_code VARCHAR(24) NOT NULL UNIQUE,
    event_date DATE NOT NULL,
    label_zh VARCHAR(120) NOT NULL,
    label_en VARCHAR(120) NOT NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    INDEX idx_eday_sort (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_venues (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    venue_code VARCHAR(40) NOT NULL UNIQUE,
    name_zh VARCHAR(160) NOT NULL,
    name_en VARCHAR(160) NOT NULL,
    level_label VARCHAR(64) NOT NULL DEFAULT '',
    address_zh VARCHAR(255) NOT NULL DEFAULT '',
    address_en VARCHAR(255) NOT NULL DEFAULT '',
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    INDEX idx_evenue_sort (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS events (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event_code VARCHAR(32) NOT NULL UNIQUE,
    day_id INT UNSIGNED NOT NULL,
    venue_id INT UNSIGNED NOT NULL,
    title_zh VARCHAR(200) NOT NULL,
    title_en VARCHAR(200) NOT NULL,
    summary_zh TEXT NOT NULL,
    summary_en TEXT NOT NULL,
    start_time VARCHAR(32) NOT NULL,
    end_time VARCHAR(32) NOT NULL DEFAULT '',
    category_tag VARCHAR(48) NOT NULL DEFAULT 'plenary',
    is_featured TINYINT(1) NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_event_day FOREIGN KEY (day_id) REFERENCES event_days(id) ON DELETE RESTRICT,
    CONSTRAINT fk_event_venue FOREIGN KEY (venue_id) REFERENCES event_venues(id) ON DELETE RESTRICT,
    INDEX idx_events_active_day_sort (is_active, day_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_info_meta (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    meta_key VARCHAR(64) NOT NULL UNIQUE,
    value_zh TEXT NOT NULL,
    value_en TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Module 3: Photo Gallery with Capture/Upload & Facial Sorting/Clustering (3NF)
CREATE TABLE IF NOT EXISTS face_clusters (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    cluster_code VARCHAR(32) NOT NULL UNIQUE,
    label VARCHAR(120) NULL,
    centroid_json LONGTEXT NOT NULL,
    vector_dim SMALLINT UNSIGNED NOT NULL DEFAULT 128,
    face_count INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_cluster_count (face_count, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gallery_photos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(180) NOT NULL,
    caption TEXT NULL,
    uploader_name VARCHAR(120) NOT NULL DEFAULT 'Guest',
    event_id INT UNSIGNED NULL,
    booth_id INT UNSIGNED NULL,
    stored_name VARCHAR(140) NOT NULL UNIQUE,
    original_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    file_size INT UNSIGNED NOT NULL DEFAULT 0,
    image_width INT UNSIGNED NOT NULL DEFAULT 0,
    image_height INT UNSIGNED NOT NULL DEFAULT 0,
    face_count INT UNSIGNED NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_photo_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL,
    CONSTRAINT fk_photo_booth FOREIGN KEY (booth_id) REFERENCES booths(id) ON DELETE SET NULL,
    INDEX idx_photos_active_created (is_active, created_at),
    INDEX idx_photos_faces (is_active, face_count)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gallery_photo_faces (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    photo_id INT UNSIGNED NOT NULL,
    cluster_id INT UNSIGNED NULL,
    box_x DECIMAL(8,4) NOT NULL,
    box_y DECIMAL(8,4) NOT NULL,
    box_w DECIMAL(8,4) NOT NULL,
    box_h DECIMAL(8,4) NOT NULL,
    confidence DECIMAL(5,4) NOT NULL DEFAULT 0.9000,
    vector_dim SMALLINT UNSIGNED NOT NULL DEFAULT 128,
    descriptor_json LONGTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_face_photo FOREIGN KEY (photo_id) REFERENCES gallery_photos(id) ON DELETE CASCADE,
    CONSTRAINT fk_face_cluster FOREIGN KEY (cluster_id) REFERENCES face_clusters(id) ON DELETE SET NULL,
    INDEX idx_face_photo (photo_id),
    INDEX idx_face_cluster (cluster_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_messages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    session_id VARCHAR(64) NOT NULL,
    lang ENUM('zh', 'en') NOT NULL DEFAULT 'zh',
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sources_json TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_chat_session_created (session_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
