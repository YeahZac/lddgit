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
  items_json MEDIUMTEXT NULL,
  image VARCHAR(512) NOT NULL DEFAULT '',
  remind CHAR(10) NOT NULL DEFAULT '',
  bg_color VARCHAR(16) NOT NULL DEFAULT '#FFF3B0',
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
  material_id VARCHAR(64) NOT NULL DEFAULT '',
  openid VARCHAR(64) NOT NULL DEFAULT '',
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
  logo VARCHAR(512) NOT NULL DEFAULT '',
  brief VARCHAR(255) NOT NULL DEFAULT '',
  contact VARCHAR(40) NOT NULL DEFAULT '',
  phone VARCHAR(20) NOT NULL DEFAULT '',
  invoice_title VARCHAR(120) NOT NULL DEFAULT '',
  tax_no VARCHAR(40) NOT NULL DEFAULT '',
  bank_name VARCHAR(80) NOT NULL DEFAULT '',
  bank_account VARCHAR(40) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_cms_org_code (code),
  KEY idx_cms_org_channel (channel_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_org_wallet (
  organization_id BIGINT NOT NULL PRIMARY KEY,
  available_cent BIGINT NOT NULL DEFAULT 0,
  frozen_cent BIGINT NOT NULL DEFAULT 0,
  consumed_cent BIGINT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_org_wallet_ledger (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  organization_id BIGINT NOT NULL,
  kind VARCHAR(24) NOT NULL,
  amount_cent BIGINT NOT NULL,
  available_after BIGINT NOT NULL DEFAULT 0,
  frozen_after BIGINT NOT NULL DEFAULT 0,
  consumed_after BIGINT NOT NULL DEFAULT 0,
  ref_type VARCHAR(24) NOT NULL DEFAULT '',
  ref_id VARCHAR(64) NOT NULL DEFAULT '',
  operator_admin_id BIGINT NOT NULL DEFAULT 0,
  remark VARCHAR(255) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  KEY idx_wallet_ledger_org (organization_id, created_at),
  KEY idx_wallet_ledger_ref (ref_type, ref_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cms_org_recharge (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  organization_id BIGINT NOT NULL,
  amount_cent BIGINT NOT NULL,
  remittance_code VARCHAR(40) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  channel VARCHAR(24) NOT NULL DEFAULT 'wx_ops',
  receipt_path VARCHAR(512) NOT NULL DEFAULT '',
  bank_serial VARCHAR(80) NOT NULL DEFAULT '',
  payer_name VARCHAR(80) NOT NULL DEFAULT '',
  arrived_at BIGINT NOT NULL DEFAULT 0,
  arrived_amount_cent BIGINT NOT NULL DEFAULT 0,
  invoice_needed TINYINT NOT NULL DEFAULT 0,
  invoice_no VARCHAR(64) NOT NULL DEFAULT '',
  invoice_status VARCHAR(16) NOT NULL DEFAULT 'none',
  funds_arrived TINYINT NOT NULL DEFAULT 0,
  wx_coupon_topped TINYINT NOT NULL DEFAULT 0,
  wx_out_recharge_no VARCHAR(64) NOT NULL DEFAULT '',
  wx_recharge_id VARCHAR(40) NOT NULL DEFAULT '',
  wx_recharge_state VARCHAR(32) NOT NULL DEFAULT '',
  wx_transfer_bank_name VARCHAR(80) NOT NULL DEFAULT '',
  wx_transfer_account_name VARCHAR(255) NOT NULL DEFAULT '',
  wx_transfer_account_no VARCHAR(64) NOT NULL DEFAULT '',
  wx_transfer_bank_code VARCHAR(32) NOT NULL DEFAULT '',
  wx_transfer_json TEXT NULL,
  reject_reason VARCHAR(255) NOT NULL DEFAULT '',
  created_by BIGINT NOT NULL DEFAULT 0,
  confirmed_by BIGINT NOT NULL DEFAULT 0,
  confirmed_at BIGINT NOT NULL DEFAULT 0,
  remark VARCHAR(255) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_recharge_code (remittance_code),
  KEY idx_recharge_org (organization_id, created_at),
  KEY idx_recharge_status (status, created_at),
  KEY idx_recharge_wx_out (wx_out_recharge_no)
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
  created_by BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_bend_coupon_org (organization_id, status),
  KEY idx_bend_coupon_creator (created_by, organization_id)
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

-- 直连普通商户代金券（制券方 1118007658）。sub_mchid 列存核销/可用商户号，不是子商户。
CREATE TABLE IF NOT EXISTS wx_coupon_activity (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  stock_id VARCHAR(32) NOT NULL,
  organization_id BIGINT NOT NULL DEFAULT 0,
  face_amount INT NOT NULL DEFAULT 0,
  threshold INT NOT NULL DEFAULT 0,
  probability_weight INT NOT NULL DEFAULT 0,
  available_begin_time BIGINT NOT NULL DEFAULT 0,
  available_end_time BIGINT NOT NULL DEFAULT 0,
  open_begin_hm VARCHAR(8) NOT NULL DEFAULT '00:00',
  open_end_hm VARCHAR(8) NOT NULL DEFAULT '23:59',
  max_coupons INT NOT NULL DEFAULT 0,
  max_amount INT NOT NULL DEFAULT 0,
  max_amount_by_day INT NOT NULL DEFAULT 0,
  per_user_limit INT NOT NULL DEFAULT 1,
  budget_fuse_cent INT NOT NULL DEFAULT 0,
  frozen_cent BIGINT NOT NULL DEFAULT 0,
  consumed_cent BIGINT NOT NULL DEFAULT 0,
  stall_mchids MEDIUMTEXT NOT NULL,
  display_title VARCHAR(80) NOT NULL DEFAULT '',
  display_hint VARCHAR(160) NOT NULL DEFAULT '',
  wx_status VARCHAR(24) NOT NULL DEFAULT 'running',
  status VARCHAR(16) NOT NULL DEFAULT 'on',
  sort_order INT NOT NULL DEFAULT 0,
  meta_json MEDIUMTEXT NOT NULL,
  created_by BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_wx_act_stock (stock_id),
  KEY idx_wx_act_status (status, sort_order),
  KEY idx_wx_act_org (organization_id, status),
  KEY idx_wx_act_creator (created_by, organization_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wx_coupon_receive (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  coupon_id VARCHAR(64) NULL,
  openid VARCHAR(64) NOT NULL,
  stock_id VARCHAR(32) NOT NULL,
  activity_id VARCHAR(40) NOT NULL DEFAULT '',
  face_amount INT NOT NULL DEFAULT 0,
  out_request_no VARCHAR(64) NOT NULL,
  receive_time BIGINT NOT NULL,
  effective_time BIGINT NOT NULL DEFAULT 0,
  expire_time BIGINT NOT NULL DEFAULT 0,
  scene VARCHAR(32) NOT NULL DEFAULT 'today',
  send_result VARCHAR(32) NOT NULL DEFAULT '',
  use_status VARCHAR(16) NOT NULL DEFAULT '',
  use_sub_mchid VARCHAR(32) NOT NULL DEFAULT '',
  raw_json MEDIUMTEXT NOT NULL,
  UNIQUE KEY uk_wx_recv_out (out_request_no),
  UNIQUE KEY uk_wx_recv_coupon (coupon_id),
  KEY idx_wx_recv_user_day (openid, receive_time),
  KEY idx_wx_recv_stock (stock_id, receive_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wx_coupon_redeem (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  coupon_id VARCHAR(64) NOT NULL,
  transaction_id VARCHAR(64) NOT NULL,
  openid VARCHAR(64) NOT NULL DEFAULT '',
  sub_mchid VARCHAR(32) NOT NULL DEFAULT '',
  stock_id VARCHAR(32) NOT NULL DEFAULT '',
  order_amount INT NOT NULL DEFAULT 0,
  discount_amount INT NOT NULL DEFAULT 0,
  other_contribute INT NOT NULL DEFAULT 0,
  wxpay_contribute INT NOT NULL DEFAULT 0,
  merchant_contribute INT NOT NULL DEFAULT 0,
  payer_total INT NOT NULL DEFAULT 0,
  redeem_time BIGINT NOT NULL,
  source VARCHAR(24) NOT NULL DEFAULT 'notify',
  budget_counted TINYINT NOT NULL DEFAULT 1,
  raw_json MEDIUMTEXT NOT NULL,
  UNIQUE KEY uk_wx_redeem_coupon_tx (coupon_id, transaction_id),
  KEY idx_wx_redeem_stock (stock_id, redeem_time),
  KEY idx_wx_redeem_mch (sub_mchid, redeem_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wx_coupon_daily_stat (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  stat_date VARCHAR(10) NOT NULL,
  stock_id VARCHAR(32) NOT NULL,
  receive_cnt INT NOT NULL DEFAULT 0,
  receive_users INT NOT NULL DEFAULT 0,
  redeem_cnt INT NOT NULL DEFAULT 0,
  redeem_users INT NOT NULL DEFAULT 0,
  redeem_amount INT NOT NULL DEFAULT 0,
  subsidy_amount INT NOT NULL DEFAULT 0,
  redeem_rate DECIMAL(8,4) NOT NULL DEFAULT 0,
  budget_used INT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uk_wx_stat_day_stock (stat_date, stock_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS wx_coupon_merchant (
  sub_mchid VARCHAR(32) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL DEFAULT '',
  stall_name VARCHAR(80) NOT NULL DEFAULT '',
  contact VARCHAR(40) NOT NULL DEFAULT '',
  phone VARCHAR(20) NOT NULL DEFAULT '',
  organization_id BIGINT NOT NULL DEFAULT 0,
  organization_name VARCHAR(80) NOT NULL DEFAULT '',
  entry_type VARCHAR(24) NOT NULL DEFAULT 'formal_mch',
  pay_mode VARCHAR(24) NOT NULL DEFAULT 'leduo_jsapi',
  biz_admin_wechat VARCHAR(40) NOT NULL DEFAULT '',
  store_qr_ready TINYINT NOT NULL DEFAULT 0,
  formal_open_channel VARCHAR(32) NOT NULL DEFAULT 'merchant_assistant',
  logo VARCHAR(512) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'on',
  note VARCHAR(160) NOT NULL DEFAULT '',
  created_by BIGINT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL,
  KEY idx_wx_mch_org (organization_id),
  KEY idx_wx_mch_creator (created_by, organization_id),
  KEY idx_wx_mch_entry (entry_type, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_token (
  token VARCHAR(64) NOT NULL PRIMARY KEY,
  openid VARCHAR(64) NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  KEY idx_user_token_openid (openid),
  KEY idx_user_token_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_steps (
  openid VARCHAR(64) NOT NULL PRIMARY KEY,
  step_date CHAR(10) NOT NULL DEFAULT '',
  step_count INT NOT NULL DEFAULT 0,
  claimed_json VARCHAR(255) NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
