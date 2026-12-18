-- 3NF Normalized Master Catalog & Relational Junction Tables (MySQL / MariaDB 10.4+ InnoDB utf8mb4)
-- Decouples dynamic pricing, labels, positions, activities, and meals from delegate transaction rows.

CREATE TABLE IF NOT EXISTS hotel_packages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(16) NOT NULL UNIQUE,
    hotel_name VARCHAR(120) NOT NULL,
    room_type VARCHAR(120) NOT NULL,
    rate_rm DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_hotel_pkg_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS convention_positions (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    name_zh VARCHAR(100) NOT NULL UNIQUE,
    name_en VARCHAR(120) NOT NULL DEFAULT '',
    fee_rm DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    is_observer TINYINT(1) NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_pos_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accommodation_types (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(32) NOT NULL UNIQUE,
    name_zh VARCHAR(60) NOT NULL UNIQUE,
    name_en VARCHAR(80) NOT NULL DEFAULT '',
    requires_hotel TINYINT(1) NOT NULL DEFAULT 0,
    bills_hotel TINYINT(1) NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_acc_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS convention_activities (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(24) NOT NULL UNIQUE,
    seq SMALLINT UNSIGNED NOT NULL,
    label_zh VARCHAR(255) NOT NULL,
    label_en VARCHAR(255) NOT NULL DEFAULT '',
    exclusive_group VARCHAR(48) NULL,
    image_stored_name VARCHAR(120) NULL,
    is_featured TINYINT(1) NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_activity_active_seq (is_active, seq)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meal_categories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(32) NOT NULL UNIQUE,
    label_zh VARCHAR(160) NOT NULL,
    label_en VARCHAR(160) NOT NULL DEFAULT '',
    options_json VARCHAR(255) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_meal_cat_active_sort (is_active, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS delegate_activities (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    delegate_id INT UNSIGNED NOT NULL,
    activity_id INT UNSIGNED NOT NULL,
    participating TINYINT(1) NOT NULL DEFAULT 1,
    UNIQUE KEY uq_da_delegate_activity (delegate_id, activity_id),
    INDEX idx_da_activity_part (activity_id, participating),
    CONSTRAINT fk_da_delegate FOREIGN KEY (delegate_id) REFERENCES convention_delegates(id) ON DELETE CASCADE,
    CONSTRAINT fk_da_activity FOREIGN KEY (activity_id) REFERENCES convention_activities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS delegate_meals (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    delegate_id INT UNSIGNED NOT NULL,
    meal_category_id INT UNSIGNED NOT NULL,
    selected_option VARCHAR(80) NOT NULL,
    UNIQUE KEY uq_dm_delegate_category (delegate_id, meal_category_id),
    INDEX idx_dm_cat_opt (meal_category_id, selected_option),
    CONSTRAINT fk_dm_delegate FOREIGN KEY (delegate_id) REFERENCES convention_delegates(id) ON DELETE CASCADE,
    CONSTRAINT fk_dm_category FOREIGN KEY (meal_category_id) REFERENCES meal_categories(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
