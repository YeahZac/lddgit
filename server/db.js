const fs = require('fs')
const path = require('path')
const mysql = require('mysql2/promise')

let pool = null
let ready = false

function mysqlConfig() {
  const address = process.env.MYSQL_ADDRESS || ''
  if (!address) return null
  const [host, port] = address.split(':')
  return {
    host,
    port: Number(port) || 3306,
    user: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE || 'leduo',
    charset: 'utf8mb4',
    connectTimeout: 8000,
    waitForConnections: true,
    connectionLimit: 8
  }
}

function isReady() {
  return ready && !!pool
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
    console.log('database ready: ' + cfg.database)
  } catch (err) {
    ready = false
    if (pool) {
      await pool.end().catch(() => {})
      pool = null
    }
    console.error('database init failed: ' + err.message)
    setTimeout(init, 15000)
  }
}

async function withConnection(fn) {
  if (!isReady()) {
    const error = new Error('数据库还没连上')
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

module.exports = { init, isReady, withConnection }
