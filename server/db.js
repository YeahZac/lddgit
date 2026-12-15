const fs = require('fs')
const path = require('path')
const mysql = require('mysql2/promise')

let pool = null
let ready = false
let lastError = '服务设置里还没有数据库地址。请在云托管服务 ldd 添加 MYSQL_ADDRESS、MYSQL_USERNAME、MYSQL_PASSWORD、MYSQL_DATABASE=leduo，然后重新发布。'

function envValue(names) {
  for (const name of names) {
    const value = String(process.env[name] || '').trim()
    if (value) return value
  }
  return ''
}

function mysqlConfig() {
  let host = ''
  let port = 3306
  const address = envValue(['MYSQL_ADDRESS'])
  if (address) {
    const splitAt = address.lastIndexOf(':')
    const maybePort = address.slice(splitAt + 1)
    if (splitAt > 0 && /^\d+$/.test(maybePort)) {
      host = address.slice(0, splitAt)
      port = Number(maybePort)
    } else {
      host = address
    }
  } else {
    host = envValue(['DB_HOST', 'MYSQL_HOST'])
    port = Number(envValue(['DB_PORT', 'MYSQL_PORT'])) || 3306
  }
  if (!host) {
    lastError = '服务设置里还没有数据库地址。请在云托管服务 ldd 添加 MYSQL_ADDRESS、MYSQL_USERNAME、MYSQL_PASSWORD、MYSQL_DATABASE=leduo，然后重新发布。'
    return null
  }
  const database = envValue(['MYSQL_DATABASE', 'DB_NAME']) || 'leduo'
  if (database === 'travel_clothes') {
    lastError = '不能连接全民优享的数据库 travel_clothes。请新建数据库 leduo，并把 MYSQL_DATABASE 设为 leduo。'
    return null
  }
  const user = envValue(['MYSQL_USERNAME', 'MYSQL_USER', 'DB_USER'])
  if (!user) {
    lastError = '服务设置里还没有 MYSQL_USERNAME。'
    return null
  }
  return {
    host,
    port,
    user,
    password: envValue(['MYSQL_PASSWORD', 'DB_PASSWORD']),
    database,
    charset: 'utf8mb4',
    connectTimeout: 8000,
    waitForConnections: true,
    connectionLimit: 8
  }
}

function isReady() {
  return ready && !!pool
}

function status() {
  return {
    ready: isReady(),
    configured: !!(envValue(['MYSQL_ADDRESS', 'DB_HOST', 'MYSQL_HOST'])),
    database: envValue(['MYSQL_DATABASE', 'DB_NAME']) || 'leduo',
    error: isReady() ? '' : lastError
  }
}

async function ensureDatabase(cfg) {
  const conn = await mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    connectTimeout: cfg.connectTimeout
  })
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    )
  } finally {
    await conn.end()
  }
}

async function migrate(target) {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
  const statements = sql
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)
  for (const statement of statements) {
    await target.query(statement)
  }
  await ensureColumns(target)
}

async function ensureColumns(target) {
  const alters = [
    ['users', 'channel', "VARCHAR(80) NOT NULL DEFAULT ''"],
    ['users', 'organization_id', 'BIGINT NOT NULL DEFAULT 0'],
    ['users', 'organization_name', "VARCHAR(80) NOT NULL DEFAULT ''"],
    ['users', 'status', "VARCHAR(16) NOT NULL DEFAULT 'active'"],
    ['users', 'last_active_at', 'BIGINT NOT NULL DEFAULT 0'],
    ['users', 'session_key', "VARCHAR(128) NOT NULL DEFAULT ''"],
    ['cms_organization', 'channel_code', "VARCHAR(64) NOT NULL DEFAULT ''"],
    ['cms_organization', 'qr_path', "VARCHAR(512) NOT NULL DEFAULT ''"],
    ['cms_organization', 'logo', "VARCHAR(512) NOT NULL DEFAULT ''"],
    ['cms_organization', 'brief', "VARCHAR(255) NOT NULL DEFAULT ''"],
    ['cms_organization', 'contact', "VARCHAR(40) NOT NULL DEFAULT ''"],
    ['cms_organization', 'phone', "VARCHAR(20) NOT NULL DEFAULT ''"],
    ['cms_organization', 'invoice_title', "VARCHAR(120) NOT NULL DEFAULT ''"],
    ['cms_organization', 'tax_no', "VARCHAR(40) NOT NULL DEFAULT ''"],
    ['cms_organization', 'bank_name', "VARCHAR(80) NOT NULL DEFAULT ''"],
    ['cms_organization', 'bank_account', "VARCHAR(40) NOT NULL DEFAULT ''"],
    ['wx_coupon_merchant', 'contact', "VARCHAR(40) NOT NULL DEFAULT ''"],
    ['wx_coupon_merchant', 'phone', "VARCHAR(20) NOT NULL DEFAULT ''"],
    ['wx_coupon_merchant', 'organization_id', 'BIGINT NOT NULL DEFAULT 0'],
    ['wx_coupon_merchant', 'organization_name', "VARCHAR(80) NOT NULL DEFAULT ''"],
    ['wx_coupon_activity', 'organization_id', 'BIGINT NOT NULL DEFAULT 0'],
    ['wx_coupon_activity', 'frozen_cent', 'BIGINT NOT NULL DEFAULT 0'],
    ['wx_coupon_activity', 'consumed_cent', 'BIGINT NOT NULL DEFAULT 0'],
    ['wx_coupon_receive', 'use_status', "VARCHAR(16) NOT NULL DEFAULT ''"],
    ['wx_coupon_receive', 'use_sub_mchid', "VARCHAR(32) NOT NULL DEFAULT ''"],
    ['wx_coupon_redeem', 'budget_counted', 'TINYINT NOT NULL DEFAULT 1'],
    ['cms_org_recharge', 'funds_arrived', 'TINYINT NOT NULL DEFAULT 0'],
    ['cms_org_recharge', 'wx_coupon_topped', 'TINYINT NOT NULL DEFAULT 0'],
    ['cms_org_recharge', 'channel', "VARCHAR(24) NOT NULL DEFAULT 'wx_ops'"],
    ['cms_org_recharge', 'wx_out_recharge_no', "VARCHAR(64) NOT NULL DEFAULT ''"],
    ['cms_org_recharge', 'wx_recharge_id', "VARCHAR(40) NOT NULL DEFAULT ''"],
    ['cms_org_recharge', 'wx_recharge_state', "VARCHAR(32) NOT NULL DEFAULT ''"],
    ['cms_org_recharge', 'wx_transfer_bank_name', "VARCHAR(80) NOT NULL DEFAULT ''"],
    ['cms_org_recharge', 'wx_transfer_account_name', "VARCHAR(255) NOT NULL DEFAULT ''"],
    ['cms_org_recharge', 'wx_transfer_account_no', "VARCHAR(64) NOT NULL DEFAULT ''"],
    ['cms_org_recharge', 'wx_transfer_bank_code', "VARCHAR(32) NOT NULL DEFAULT ''"],
    ['cms_org_recharge', 'wx_transfer_json', 'TEXT NULL'],
    ['bend_coupon', 'created_by', 'BIGINT NOT NULL DEFAULT 0'],
    ['wx_coupon_activity', 'created_by', 'BIGINT NOT NULL DEFAULT 0'],
    ['wx_coupon_activity', 'qr_path', "VARCHAR(512) NOT NULL DEFAULT ''"],
    ['wx_coupon_merchant', 'created_by', 'BIGINT NOT NULL DEFAULT 0'],
    ['wx_coupon_merchant', 'entry_type', "VARCHAR(24) NOT NULL DEFAULT 'formal_mch'"],
    ['wx_coupon_merchant', 'pay_mode', "VARCHAR(24) NOT NULL DEFAULT 'leduo_jsapi'"],
    ['wx_coupon_merchant', 'biz_admin_wechat', "VARCHAR(40) NOT NULL DEFAULT ''"],
    ['wx_coupon_merchant', 'store_qr_ready', 'TINYINT NOT NULL DEFAULT 0'],
    ['wx_coupon_merchant', 'formal_open_channel', "VARCHAR(32) NOT NULL DEFAULT 'merchant_assistant'"],
    ['wx_coupon_merchant', 'logo', "VARCHAR(512) NOT NULL DEFAULT ''"],
    ['ldd_lottery_draw', 'material_id', "VARCHAR(64) NOT NULL DEFAULT ''"],
    ['ldd_lottery_draw', 'openid', "VARCHAR(64) NOT NULL DEFAULT ''"],
    ['notes', 'items_json', 'MEDIUMTEXT NULL'],
    ['notes', 'bg_color', "VARCHAR(16) NOT NULL DEFAULT '#FFF3B0'"]
  ]
  for (const [table, column, definition] of alters) {
    try {
      await target.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`)
    } catch (err) {
      if (!/Duplicate column name/i.test(String(err && err.message))) {
        // 表不存在时由上面 CREATE 处理；其它错误继续抛出
        if (!/doesn't exist/i.test(String(err && err.message))) throw err
      }
    }
  }
}

async function seedStock(target) {
  const catalog = require('./catalog')
  for (const goods of catalog.GOODS) {
    await target.query(
      'INSERT INTO stock (goods_id, left_count) VALUES (?, ?) ON DUPLICATE KEY UPDATE goods_id = goods_id',
      [goods.id, goods.stock]
    )
  }
}

async function init() {
  const cfg = mysqlConfig()
  if (!cfg) {
    ready = false
    console.log('MYSQL_ADDRESS 未配置，业务接口会等待数据库')
    return
  }
  try {
    try {
      await ensureDatabase(cfg)
    } catch (err) {
      console.log('跳过建库，改用已有数据库：' + err.message)
    }
    pool = mysql.createPool(cfg)
    await migrate(pool)
    await seedStock(pool)
    ready = true
    await require('./rbac').ensure()
    console.log('database ready: ' + cfg.database)
  } catch (err) {
    ready = false
    if (pool) {
      await pool.end().catch(() => {})
      pool = null
    }
    lastError = `数据库连不上：${String(err.message || err).slice(0, 180)}`
    console.error('database init failed: ' + err.message)
    setTimeout(init, 15000)
  }
}

async function withConnection(fn) {
  if (!isReady()) {
    const error = new Error(lastError || '数据库还没连上')
    error.status = 503
    throw error
  }
  const conn = await pool.getConnection()
  try {
    return await fn(conn)
  } finally {
    conn.release()
  }
}

module.exports = { init, isReady, status, withConnection }
