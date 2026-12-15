-- 乐多多数据库 leduo
-- 在云托管 MySQL 控制台整段执行。
-- 若控制台已经选中 leduo，从第一条 CREATE TABLE 开始执行即可。

CREATE DATABASE IF NOT EXISTS `leduo`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `leduo`;

CREATE TABLE IF NOT EXISTS users (
  openid VARCHAR(64) PRIMARY KEY,
  nick_name VARCHAR(64) NOT NULL DEFAULT '乐多多用户',
  signature VARCHAR(120) NOT NULL DEFAULT '把今天过清楚',
  avatar VARCHAR(512) NOT NULL DEFAULT '',
  phone VARCHAR(20) NOT NULL DEFAULT '',
  points INT NOT NULL DEFAULT 100,
  checkin_last CHAR(10) NOT NULL DEFAULT '',
  checkin_streak INT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS addresses (
  openid VARCHAR(64) PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  detail VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ledger (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  title VARCHAR(64) NOT NULL,
  delta INT NOT NULL,
  created_at BIGINT NOT NULL,
  KEY idx_ledger_user (openid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_coupons (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  coupon_id VARCHAR(16) NOT NULL,
  claimed_at BIGINT NOT NULL,
  used TINYINT NOT NULL DEFAULT 0,
  order_id VARCHAR(40) NOT NULL DEFAULT '',
  KEY idx_coupon_user (openid, coupon_id, used)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  goods_id VARCHAR(16) NOT NULL,
  name VARCHAR(64) NOT NULL,
  spec VARCHAR(80) NOT NULL,
  cover VARCHAR(16) NOT NULL,
  pay INT NOT NULL,
  off_points INT NOT NULL,
  address_json TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT '待发货',
  created_at BIGINT NOT NULL,
  KEY idx_order_user (openid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock (
  goods_id VARCHAR(16) PRIMARY KEY,
  left_count INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notes (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  title VARCHAR(80) NOT NULL,
  content TEXT NOT NULL,
  items_json MEDIUMTEXT NULL,
  image VARCHAR(512) NOT NULL DEFAULT '',
  remind CHAR(10) NOT NULL DEFAULT '',
  bg_color VARCHAR(16) NOT NULL DEFAULT '#FFF3B0',
  updated_at BIGINT NOT NULL,
  KEY idx_note_user (openid, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS countdowns (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  title VARCHAR(80) NOT NULL,
  event_date CHAR(10) NOT NULL,
  repeat_yearly TINYINT NOT NULL DEFAULT 0,
  note VARCHAR(255) NOT NULL DEFAULT '',
  KEY idx_cd_user (openid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS posts (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  mood VARCHAR(16) NOT NULL,
  mood_name VARCHAR(16) NOT NULL,
  color VARCHAR(16) NOT NULL,
  body TEXT NOT NULL,
  image VARCHAR(512) NOT NULL DEFAULT '',
  likes INT NOT NULL DEFAULT 0,
  nick_name VARCHAR(64) NOT NULL,
  avatar VARCHAR(512) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  KEY idx_post_user (openid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS post_likes (
  post_id VARCHAR(40) NOT NULL,
  openid VARCHAR(64) NOT NULL,
  PRIMARY KEY (post_id, openid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 库存初始值。商品名称和乐豆价格在服务代码里，不在这张表。
-- g1 家用抽纸 280，g2 温和湿巾 320，g3 纯棉面巾 460，g4 厨房纸巾 240
INSERT INTO stock (goods_id, left_count) VALUES
  ('g1', 46),
  ('g2', 30),
  ('g3', 18),
  ('g4', 22)
ON DUPLICATE KEY UPDATE goods_id = goods_id;

CREATE TABLE IF NOT EXISTS ldd_doc (
  doc_key VARCHAR(64) NOT NULL PRIMARY KEY,
  body_json MEDIUMTEXT NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ldd_lottery_draw (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  action_id VARCHAR(64) NOT NULL,
  prize_id VARCHAR(64) NOT NULL,
  prize_name VARCHAR(128) NOT NULL,
  prize_type VARCHAR(32) NOT NULL,
  prize_value INT NOT NULL DEFAULT 0,
  goods_id VARCHAR(64) NOT NULL DEFAULT '',
  created_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uk_ldd_action (client_id, action_id),
  KEY idx_ldd_client (client_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_user (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  password_hash VARCHAR(160) NOT NULL,
  created_at BIGINT NOT NULL,
  UNIQUE KEY uk_admin_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_session (
  token VARCHAR(64) NOT NULL PRIMARY KEY,
  username VARCHAR(64) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_organization (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(80) NOT NULL DEFAULT '',
  is_ops TINYINT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_cms_org_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_role (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(80) NOT NULL DEFAULT '',
  builtin TINYINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_cms_role_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_role_perm (
  role_id BIGINT NOT NULL,
  module_key VARCHAR(32) NOT NULL,
  PRIMARY KEY (role_id, module_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_admin (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  display_name VARCHAR(64) NOT NULL DEFAULT '',
  password_hash VARCHAR(160) NOT NULL,
  role_id BIGINT NOT NULL DEFAULT 0,
  organization_id BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  is_super TINYINT NOT NULL DEFAULT 0,
  bend_data_scope VARCHAR(16) NOT NULL DEFAULT 'self',
  bend_company_modules VARCHAR(255) NOT NULL DEFAULT '[]',
  last_login_at BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_cms_admin_username (username),
  KEY idx_cms_admin_org (organization_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cms_admin_token (
  token VARCHAR(64) NOT NULL PRIMARY KEY,
  admin_id BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  KEY idx_cms_token_admin (admin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
