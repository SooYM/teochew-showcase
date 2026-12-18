-- 2027 马潮联全国代表大会 Registration System Schema (MySQL / MariaDB 10.4+ InnoDB utf8mb4)

CREATE TABLE IF NOT EXISTS admin_users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(190) NOT NULL UNIQUE,
    display_name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('superadmin', 'admin', 'attendance_officer', 'viewer') NOT NULL DEFAULT 'admin',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    onboarding_completed_at DATETIME NULL,
    last_login_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_admin_role_active (role, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS affiliates (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(32) NOT NULL UNIQUE,
    name_zh VARCHAR(180) NOT NULL,
    name_en VARCHAR(180) NULL,
    region VARCHAR(64) NULL,
    default_email VARCHAR(190) NULL,
    invite_token CHAR(32) NOT NULL UNIQUE,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_affiliates_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    setting_key VARCHAR(80) NOT NULL UNIQUE,
    setting_value TEXT NOT NULL,
    updated_by INT UNSIGNED NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_settings_admin FOREIGN KEY (updated_by) REFERENCES admin_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS convention_registrations (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    reference_no VARCHAR(32) NOT NULL UNIQUE,
    edit_token CHAR(32) NOT NULL UNIQUE,
    member_id INT UNSIGNED NULL,
    affiliate_id INT UNSIGNED NULL,
    affiliate_name VARCHAR(180) NOT NULL,
    contact_name_zh VARCHAR(100) NOT NULL,
    contact_name_en VARCHAR(150) NOT NULL,
    contact_phone VARCHAR(40) NOT NULL,
    contact_email VARCHAR(190) NOT NULL,
    count_central_committee INT UNSIGNED NOT NULL DEFAULT 0,
    count_youth_committee INT UNSIGNED NOT NULL DEFAULT 0,
    count_women_committee INT UNSIGNED NOT NULL DEFAULT 0,
    count_observers INT UNSIGNED NOT NULL DEFAULT 0,
    count_total_delegates INT UNSIGNED NOT NULL DEFAULT 0,
    registration_fee_rm DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    hotel_a1_nights INT UNSIGNED NOT NULL DEFAULT 0,
    hotel_a2_nights INT UNSIGNED NOT NULL DEFAULT 0,
    hotel_b1_nights INT UNSIGNED NOT NULL DEFAULT 0,
    hotel_b2_nights INT UNSIGNED NOT NULL DEFAULT 0,
    hotel_fee_rm DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    grand_total_rm DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    receipt_original_name VARCHAR(255) NULL,
    receipt_stored_name VARCHAR(120) NULL,
    receipt_mime VARCHAR(80) NULL,
    receipt_size INT UNSIGNED NULL,
    remarks TEXT NULL,
    status ENUM('submitted', 'verified', 'pending_payment', 'cancelled') NOT NULL DEFAULT 'submitted',
    admin_notes TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_reg_affiliate FOREIGN KEY (affiliate_id) REFERENCES affiliates(id) ON DELETE SET NULL,
    INDEX idx_reg_member (member_id),
    INDEX idx_reg_status_created (status, created_at),
    INDEX idx_reg_affiliate_name (affiliate_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS convention_delegates (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    registration_id INT UNSIGNED NOT NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 1,
    name_zh VARCHAR(100) NOT NULL,
    name_en VARCHAR(150) NOT NULL,
    gender ENUM('Male', 'Female') NOT NULL,
    id_type ENUM('ic', 'passport') NOT NULL DEFAULT 'ic',
    ic_number VARCHAR(40) NOT NULL,
    normalized_ic VARCHAR(40) NOT NULL DEFAULT '',
    phone VARCHAR(40) NOT NULL,
    affiliate_position VARCHAR(120) NOT NULL DEFAULT '',
    convention_position VARCHAR(100) NOT NULL,
    accommodation_type VARCHAR(60) NOT NULL,
    hotel_package VARCHAR(120) NULL,
    checkin_date DATE NULL,
    checkout_date DATE NULL,
    nights INT UNSIGNED NOT NULL DEFAULT 0,
    arrival_flight VARCHAR(80) NULL,
    arrival_date VARCHAR(32) NULL,
    arrival_time VARCHAR(32) NULL,
    departure_flight VARCHAR(80) NULL,
    departure_date VARCHAR(32) NULL,
    departure_time VARCHAR(32) NULL,
    activities_json LONGTEXT NOT NULL,
    meals_json LONGTEXT NOT NULL,
    face_descriptor_json LONGTEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_delegate_reg FOREIGN KEY (registration_id) REFERENCES convention_registrations(id) ON DELETE CASCADE,
    INDEX idx_delegate_reg_order (registration_id, sort_order),
    INDEX idx_delegate_position (convention_position),
    INDEX idx_delegate_ic (ic_number),
    INDEX idx_delegate_norm_ic (normalized_ic)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_rsvps (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    reference_no VARCHAR(32) NOT NULL UNIQUE,
    event_code ENUM('banquet_a', 'banquet_b', 'forum_ai') NOT NULL,
    name_zh VARCHAR(100) NOT NULL,
    name_en VARCHAR(150) NOT NULL,
    organization VARCHAR(180) NOT NULL,
    title VARCHAR(120) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    attending TINYINT(1) NOT NULL DEFAULT 1,
    attendee_count INT UNSIGNED NOT NULL DEFAULT 1,
    status ENUM('confirmed', 'cancelled') NOT NULL DEFAULT 'confirmed',
    admin_notes TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_rsvp_event_attending (event_code, attending),
    INDEX idx_rsvp_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registration_receipts (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    registration_id INT UNSIGNED NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(120) NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    file_size INT UNSIGNED NOT NULL DEFAULT 0,
    ocr_amount_rm DECIMAL(10,2) NULL,
    ocr_raw_text TEXT NULL,
    uploaded_by_member_id INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_receipt_reg FOREIGN KEY (registration_id) REFERENCES convention_registrations(id) ON DELETE CASCADE,
    INDEX idx_receipt_reg_created (registration_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
