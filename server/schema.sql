CREATE TABLE IF NOT EXISTS users (
  openid VARCHAR(64) PRIMARY KEY,
  nick_name VARCHAR(64) NOT NULL DEFAULT '乐多多用户',
  signature VARCHAR(120) NOT NULL DEFAULT '把今天过清楚',
  avatar VARCHAR(512) NOT NULL DEFAULT '',
  phone VARCHAR(20) NOT NULL DEFAULT '',
  points INT NOT NULL DEFAULT 100,
  checkin_last CHAR(10) NOT NULL DEFAULT '',
  checkin_streak INT NOT NULL DEFAULT 0,
  channel VARCHAR(80) NOT NULL DEFAULT '',
  organization_id BIGINT NOT NULL DEFAULT 0,
  organization_name VARCHAR(80) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  last_active_at BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  KEY idx_users_org (organization_id),
  KEY idx_users_channel (channel),
  KEY idx_users_active (last_active_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS addresses (
  openid VARCHAR(64) PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  detail VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ledger (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  title VARCHAR(64) NOT NULL,
  delta INT NOT NULL,
  created_at BIGINT NOT NULL,
  KEY idx_ledger_user (openid, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_coupons (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  coupon_id VARCHAR(16) NOT NULL,
  claimed_at BIGINT NOT NULL,
  used TINYINT NOT NULL DEFAULT 0,
  order_id VARCHAR(40) NOT NULL DEFAULT '',
  KEY idx_coupon_user (openid, coupon_id, used)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock (
  goods_id VARCHAR(16) PRIMARY KEY,
  left_count INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notes (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  title VARCHAR(80) NOT NULL,
  content TEXT NOT NULL,
  image VARCHAR(512) NOT NULL DEFAULT '',
  remind CHAR(10) NOT NULL DEFAULT '',
  updated_at BIGINT NOT NULL,
  KEY idx_note_user (openid, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS countdowns (
  id VARCHAR(40) PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  title VARCHAR(80) NOT NULL,
  event_date CHAR(10) NOT NULL,
  repeat_yearly TINYINT NOT NULL DEFAULT 0,
  note VARCHAR(255) NOT NULL DEFAULT '',
  KEY idx_cd_user (openid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS post_likes (
  post_id VARCHAR(40) NOT NULL,
  openid VARCHAR(64) NOT NULL,
  PRIMARY KEY (post_id, openid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ldd_doc (
  doc_key VARCHAR(64) NOT NULL PRIMARY KEY,
  body_json MEDIUMTEXT NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_user (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL,
  password_hash VARCHAR(160) NOT NULL,
  created_at BIGINT NOT NULL,
  UNIQUE KEY uk_admin_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_session (
  token VARCHAR(64) NOT NULL PRIMARY KEY,
  username VARCHAR(64) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_organization (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(80) NOT NULL DEFAULT '',
  is_ops TINYINT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  channel_code VARCHAR(64) NOT NULL DEFAULT '',
  qr_path VARCHAR(512) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_cms_org_code (code),
  KEY idx_cms_org_channel (channel_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bend_coupon (
  id VARCHAR(32) NOT NULL PRIMARY KEY,
  organization_id BIGINT NOT NULL,
  name VARCHAR(80) NOT NULL,
  off_points INT NOT NULL DEFAULT 0,
  min_points INT NOT NULL DEFAULT 0,
  expire_hours INT NOT NULL DEFAULT 72,
  claim_mode VARCHAR(16) NOT NULL DEFAULT 'direct',
  random_rate INT NOT NULL DEFAULT 100,
  stock INT NOT NULL DEFAULT -1,
  claimed_count INT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'on',
  image VARCHAR(512) NOT NULL DEFAULT '',
  scope_text VARCHAR(80) NOT NULL DEFAULT '',
  qr_path VARCHAR(512) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_bend_coupon_org (organization_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bend_coupon_claim (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  coupon_id VARCHAR(32) NOT NULL,
  openid VARCHAR(64) NOT NULL,
  organization_id BIGINT NOT NULL,
  off_points INT NOT NULL DEFAULT 0,
  min_points INT NOT NULL DEFAULT 0,
  expire_at BIGINT NOT NULL,
  claimed_at BIGINT NOT NULL,
  used TINYINT NOT NULL DEFAULT 0,
  order_id VARCHAR(40) NOT NULL DEFAULT '',
  UNIQUE KEY uk_bend_claim_user (openid, coupon_id),
  KEY idx_bend_claim_org (organization_id, claimed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_role (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(80) NOT NULL DEFAULT '',
  builtin TINYINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_cms_role_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_role_perm (
  role_id BIGINT NOT NULL,
  module_key VARCHAR(32) NOT NULL,
  PRIMARY KEY (role_id, module_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_admin_token (
  token VARCHAR(64) NOT NULL PRIMARY KEY,
  admin_id BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  KEY idx_cms_token_admin (admin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_article (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  cover VARCHAR(512) NOT NULL DEFAULT '',
  body_html MEDIUMTEXT NOT NULL,
  external_url VARCHAR(512) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'on',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_cms_article_title (title),
  KEY idx_cms_article_status (status, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ldd_material (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  kind VARCHAR(32) NOT NULL DEFAULT 'gift',
  category VARCHAR(64) NOT NULL DEFAULT '推荐',
  image VARCHAR(512) NOT NULL DEFAULT '',
  spec VARCHAR(120) NOT NULL DEFAULT '',
  stock INT NOT NULL DEFAULT 0,
  stock_alarm INT NOT NULL DEFAULT 10,
  cost_cent INT NOT NULL DEFAULT 0,
  price_cent INT NOT NULL DEFAULT 0,
  points INT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'on',
  sort_order INT NOT NULL DEFAULT 0,
  meta_json MEDIUMTEXT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_ldd_material_status (status, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ldd_blessing_tpl (
  id VARCHAR(32) NOT NULL PRIMARY KEY,
  cat VARCHAR(16) NOT NULL DEFAULT '早安',
  kicker VARCHAR(40) NOT NULL DEFAULT '',
  title VARCHAR(40) NOT NULL,
  theme VARCHAR(16) NOT NULL DEFAULT 'dawn',
  image VARCHAR(512) NOT NULL DEFAULT '',
  lines_json MEDIUMTEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'on',
  use_count INT NOT NULL DEFAULT 0,
  share_friend_count INT NOT NULL DEFAULT 0,
  share_group_count INT NOT NULL DEFAULT 0,
  share_btn_count INT NOT NULL DEFAULT 0,
  save_count INT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL,
  KEY idx_ldd_bless_cat (cat, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ldd_blessing_event (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  tpl_id VARCHAR(32) NOT NULL,
  action VARCHAR(24) NOT NULL,
  created_at BIGINT NOT NULL,
  KEY idx_ldd_bless_evt_user (openid, created_at),
  KEY idx_ldd_bless_evt_tpl (tpl_id, action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
