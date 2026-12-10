/**
 * 小程序用户管理：字段对齐全民优享运营台常用列，并按 B 端组织渠道归属。
 */
const db = require('./db')
const cos = require('./cos')

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  return error
}

async function q(sql, params = []) {
  return db.withConnection(async (conn) => {
    const [rows] = await conn.query(sql, params)
    return rows
  })
}

function chinaTime(ms) {
  const n = Number(ms) || 0
  if (!n) return ''
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date(n))
  } catch (_) {
    // alpine/精简 ICU 时区失败时，用 UTC+8 手工格式化
    const d = new Date(n + 8 * 3600 * 1000)
    const p = (x) => String(x).padStart(2, '0')
    return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
  }
}

function displayNick(name) {
  const text = String(name || '').trim()
  if (!text || text === '乐多多用户' || text === '微信用户') return ''
  return text
}

function mapUser(row, origin) {
  const nick = displayNick(row.nick_name)
  const avatar = cos.resolveDisplayUrl(row.avatar, origin)
  return {
    openid: row.openid,
    nickName: nick || '未设置昵称',
    nick_name: nick || '',
    avatar,
    avatarRaw: row.avatar || '',
    phone: row.phone || '',
    points: Number(row.points) || 0,
    checkinStreak: Number(row.checkin_streak) || 0,
    checkinLast: row.checkin_last || '',
    channel: row.channel || '',
    organizationId: Number(row.organization_id) || 0,
    organizationName: row.organization_name || '',
    status: row.status || 'active',
    profileComplete: !!(nick && row.avatar),
    profileHint: nick && row.avatar ? '已完善' : '已登录·资料未完善',
    registeredAt: chinaTime(row.created_at),
    lastActiveAt: chinaTime(row.last_active_at || row.created_at),
    createdAt: Number(row.created_at) || 0,
    lastActiveAtMs: Number(row.last_active_at) || 0,
    orderCount: Number(row.order_count) || 0,
    couponCount: Number(row.coupon_count) || 0
  }
}

function orgScope(admin) {
  if (!admin) throw fail('未登录', 401)
  if (admin.isSuper || admin.isOpsOrg) return null
  return Number(admin.organizationId) || 0
}

async function listUsers(admin, query = {}, origin = '') {
  const scopeOrg = orgScope(admin)
  const page = Math.max(1, Number(query.page) || 1)
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20))
  const kw = String(query.q || '').trim()
  const channel = String(query.channel || '').trim()
  const status = String(query.status || '').trim()
  const where = ['1=1']
  const params = []
  if (scopeOrg != null) {
    where.push('u.organization_id=?')
    params.push(scopeOrg)
  }
  if (kw) {
    where.push('(u.openid LIKE ? OR u.nick_name LIKE ? OR u.phone LIKE ? OR u.channel LIKE ? OR u.organization_name LIKE ?)')
    const like = `%${kw}%`
    params.push(like, like, like, like, like)
  }
  if (channel) {
    where.push('(u.channel=? OR u.organization_name=?)')
    params.push(channel, channel)
  }
  if (status === 'active' || status === 'disabled') {
    where.push('u.status=?')
    params.push(status)
  }
  const whereSql = where.join(' AND ')
  const offset = (page - 1) * pageSize
  // LIMIT/OFFSET 用整数拼进 SQL，避免部分 MySQL 对占位符 LIMIT 报错
  const countRows = await q(`SELECT COUNT(1) AS n FROM users u WHERE ${whereSql}`, params)
  const total = Number(countRows[0] && countRows[0].n) || 0

  let rows
  try {
    rows = await q(
      `SELECT u.*,
        IFNULL(oc.cnt, 0) AS order_count,
        IFNULL(cc.cnt, 0) AS coupon_count
       FROM users u
       LEFT JOIN (
         SELECT openid, COUNT(1) AS cnt FROM orders GROUP BY openid
       ) oc ON oc.openid = u.openid
       LEFT JOIN (
         SELECT openid, COUNT(1) AS cnt FROM bend_coupon_claim GROUP BY openid
       ) cc ON cc.openid = u.openid
       WHERE ${whereSql}
       ORDER BY COALESCE(NULLIF(u.last_active_at, 0), u.created_at) DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    )
  } catch (err) {
    // 旧库缺附属表时仍要能列出用户，管理台不能整页挂掉
    console.error('listUsers join failed, fallback plain select:', err && (err.sqlMessage || err.message))
    rows = await q(
      `SELECT u.*, 0 AS order_count, 0 AS coupon_count
       FROM users u
       WHERE ${whereSql}
       ORDER BY COALESCE(NULLIF(u.last_active_at, 0), u.created_at) DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    )
  }
  return {
    list: rows.map((row) => mapUser(row, origin)),
    total,
    page,
    pageSize
  }
}

async function updateUser(admin, openid, body = {}) {
  const scopeOrg = orgScope(admin)
  const rows = await q('SELECT * FROM users WHERE openid=? LIMIT 1', [String(openid || '')])
  const row = rows[0]
  if (!row) throw fail('用户不存在')
  if (scopeOrg != null && Number(row.organization_id) !== scopeOrg) throw fail('只能管理本渠道用户', 403)
  const status = body.status != null ? String(body.status) : row.status
  if (status !== 'active' && status !== 'disabled') throw fail('状态无效')
  let points = row.points
  if (body.points != null && (admin.isSuper || admin.isOpsOrg)) {
    points = Math.max(0, Math.round(Number(body.points) || 0))
  }
  await q('UPDATE users SET status=?, points=? WHERE openid=?', [status, points, row.openid])
  let next
  try {
    next = await q(
      `SELECT u.*,
        IFNULL(oc.cnt, 0) AS order_count,
        IFNULL(cc.cnt, 0) AS coupon_count
       FROM users u
       LEFT JOIN (SELECT openid, COUNT(1) AS cnt FROM orders GROUP BY openid) oc ON oc.openid = u.openid
       LEFT JOIN (SELECT openid, COUNT(1) AS cnt FROM bend_coupon_claim GROUP BY openid) cc ON cc.openid = u.openid
       WHERE u.openid=? LIMIT 1`,
      [row.openid]
    )
  } catch (_) {
    next = await q(
      `SELECT u.*, 0 AS order_count, 0 AS coupon_count FROM users u WHERE u.openid=? LIMIT 1`,
      [row.openid]
    )
  }
  return mapUser(next[0], '')
}

async function touchUser(openid, partial = {}) {
  const id = String(openid || '').trim()
  if (!id) return null
  const now = Date.now()
  await q(
    `INSERT INTO users (openid, created_at, last_active_at, channel, organization_id, organization_name, status)
     VALUES (?, ?, ?, ?, ?, ?, 'active')
     ON DUPLICATE KEY UPDATE last_active_at=VALUES(last_active_at)`,
    [
      id,
      now,
      now,
      String(partial.channel || ''),
      Number(partial.organizationId) || 0,
      String(partial.organizationName || '')
    ]
  )
  if (partial.channel || partial.organizationId) {
    await bindChannel(id, {
      organizationId: partial.organizationId,
      organizationName: partial.organizationName,
      channel: partial.channel,
      force: !!partial.force
    })
  }
  return true
}

async function bindChannel(openid, input = {}) {
  const id = String(openid || '').trim()
  if (!id) throw fail('缺少用户')
  let organizationId = Number(input.organizationId) || 0
  let organizationName = String(input.organizationName || '').trim()
  let channel = String(input.channel || '').trim()
  const code = String(input.code || input.orgCode || '').trim()
  if (code) {
    const orgs = await q(
      'SELECT id, name, code, channel_code FROM cms_organization WHERE (code=? OR channel_code=?) AND status=? AND is_ops=0 LIMIT 1',
      [code, code, 'active']
    )
    const org = orgs[0]
    if (!org) throw fail('渠道不存在')
    organizationId = Number(org.id)
    organizationName = org.name
    channel = org.name
  }
  if (!organizationId && !channel) throw fail('缺少渠道')
  if (organizationId && !organizationName) {
    const orgs = await q('SELECT id, name FROM cms_organization WHERE id=? LIMIT 1', [organizationId])
    if (orgs[0]) organizationName = orgs[0].name
  }
  if (!channel) channel = organizationName
  const rows = await q('SELECT organization_id, channel FROM users WHERE openid=? LIMIT 1', [id])
  const row = rows[0]
  if (!row) {
    await touchUser(id, { organizationId, organizationName, channel })
    return { ok: true, channel, organizationId, organizationName, bound: true }
  }
  // 首次归因：已有渠道且非强制时不覆盖
  if (!input.force && (Number(row.organization_id) > 0 || row.channel)) {
    return {
      ok: true,
      channel: row.channel,
      organizationId: Number(row.organization_id) || 0,
      organizationName: organizationName || '',
      bound: false,
      message: '已有渠道，未覆盖'
    }
  }
  await q(
    'UPDATE users SET channel=?, organization_id=?, organization_name=?, last_active_at=? WHERE openid=?',
    [channel, organizationId, organizationName, Date.now(), id]
  )
  return { ok: true, channel, organizationId, organizationName, bound: true }
}

module.exports = {
  listUsers,
  updateUser,
  touchUser,
  bindChannel,
  mapUser
}
