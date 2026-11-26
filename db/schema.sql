CREATE TABLE IF NOT EXISTS beyondsky_accounts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  username VARCHAR(24) NOT NULL,
  display_name VARCHAR(24) NOT NULL,
  password_salt CHAR(32) CHARACTER SET ascii NOT NULL,
  password_hash CHAR(128) CHARACTER SET ascii NOT NULL,
  active_character_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at BIGINT NOT NULL,
  UNIQUE KEY uq_beyondsky_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS beyondsky_characters (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name VARCHAR(12) NOT NULL,
  appearance JSON NOT NULL,
  last_room VARCHAR(24) NOT NULL DEFAULT '听雨一庭',
  created_at BIGINT NOT NULL,
  KEY idx_beyondsky_character_account (account_id),
  CONSTRAINT fk_beyondsky_character_account FOREIGN KEY (account_id) REFERENCES beyondsky_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS beyondsky_settings (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  sound_enabled TINYINT(1) NOT NULL DEFAULT 0,
  quality VARCHAR(8) NOT NULL DEFAULT 'high',
  bio VARCHAR(200) NOT NULL DEFAULT '',
  CONSTRAINT fk_beyondsky_settings_account FOREIGN KEY (account_id) REFERENCES beyondsky_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS beyondsky_wishes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  author VARCHAR(12) NOT NULL,
  wish_text VARCHAR(180) NOT NULL,
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS beyondsky_sign_ins (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(24) NOT NULL,
  display_name VARCHAR(24) NOT NULL,
  device ENUM('mobile', 'desktop', 'unknown') NOT NULL,
  kind ENUM('login', 'register') NOT NULL,
  created_at BIGINT NOT NULL,
  KEY idx_beyondsky_sign_in_time (created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
