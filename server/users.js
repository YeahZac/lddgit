/**
 * 小程序用户管理：字段对齐全民优享运营台常用列，并按 B 端组织渠道归属。
 * 整个公司：本公司渠道用户；仅自己：领取过本人创建门店券/微信批次的用户。
 */
const db = require('./db')
const cos = require('./cos')
const rbac = require('./rbac')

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
  const scope = rbac.resolveDataScope(admin)
  if (scope.all) return null
  return scope.organizationId
}

async function listUsers(admin, query = {}, origin = '') {
  const dataScope = rbac.resolveDataScope(admin)
  const scopeOrg = dataScope.all ? null : dataScope.organizationId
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
  if (!dataScope.all && dataScope.createdBy) {
    where.push(`(
      EXISTS (
        SELECT 1 FROM bend_coupon_claim cl
        INNER JOIN bend_coupon bc ON bc.id=cl.coupon_id
        WHERE cl.openid=u.openid AND bc.created_by=?
      ) OR EXISTS (
        SELECT 1 FROM wx_coupon_receive wr
        INNER JOIN wx_coupon_activity wa ON wa.stock_id=wr.stock_id
        WHERE wr.openid=u.openid AND wa.created_by=?
      )
    )`)
    params.push(dataScope.createdBy, dataScope.createdBy)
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
  if (organizationId) {
    const orgs = await q(
      'SELECT id, name FROM cms_organization WHERE id=? AND status=? AND IFNULL(is_ops,0)=0 LIMIT 1',
      [organizationId, 'active']
    )
    if (!orgs[0]) throw fail('渠道公司不存在或不可用')
    organizationName = organizationName || orgs[0].name
  }
  if (!channel) channel = organizationName
  const rows = await q(
    'SELECT organization_id, organization_name, channel FROM users WHERE openid=? LIMIT 1',
    [id]
  )
  const row = rows[0]
  if (!row) {
    await touchUser(id, { organizationId, organizationName, channel })
    return { ok: true, channel, organizationId, organizationName, bound: true }
  }
  // 首次归因：已有渠道且非强制时不覆盖
  if (!input.force && (Number(row.organization_id) > 0 || String(row.channel || '').trim())) {
    const existingName = String(row.organization_name || row.channel || '').trim()
    return {
      ok: true,
      channel: row.channel || existingName,
      organizationId: Number(row.organization_id) || 0,
      organizationName: existingName,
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

async function userDetail(admin, openid, origin = '') {
  const dataScope = rbac.resolveDataScope(admin)
  const scopeOrg = dataScope.all ? null : dataScope.organizationId
  const id = String(openid || '').trim()
  if (!id) throw fail('缺少用户')
  const rows = await q(
    `SELECT u.*,
      (SELECT COUNT(1) FROM orders o WHERE o.openid=u.openid) AS order_count,
      (SELECT COUNT(1) FROM bend_coupon_claim c WHERE c.openid=u.openid) AS coupon_count
     FROM users u WHERE u.openid=? LIMIT 1`,
    [id]
  )
  const row = rows[0]
  if (!row) throw fail('用户不存在', 404)
  if (scopeOrg != null && Number(row.organization_id) !== scopeOrg) throw fail('只能查看本渠道用户', 403)
  if (!dataScope.all && dataScope.createdBy) {
    const hits = await q(
      `SELECT 1 AS ok WHERE EXISTS (
         SELECT 1 FROM bend_coupon_claim cl
         INNER JOIN bend_coupon bc ON bc.id=cl.coupon_id
         WHERE cl.openid=? AND bc.created_by=?
       ) OR EXISTS (
         SELECT 1 FROM wx_coupon_receive wr
         INNER JOIN wx_coupon_activity wa ON wa.stock_id=wr.stock_id
         WHERE wr.openid=? AND wa.created_by=?
       ) LIMIT 1`,
      [id, dataScope.createdBy, id, dataScope.createdBy]
    )
    if (!hits[0]) throw fail('仅可查看与自己业务相关的用户', 403)
  }
  const [notes, countdowns, posts, orders] = await Promise.all([
    q('SELECT * FROM notes WHERE openid=? ORDER BY updated_at DESC LIMIT 50', [id]),
    q('SELECT * FROM countdowns WHERE openid=? ORDER BY event_date ASC LIMIT 50', [id]),
    q('SELECT * FROM posts WHERE openid=? ORDER BY created_at DESC LIMIT 50', [id]),
    q('SELECT id, name, pay, status, created_at FROM orders WHERE openid=? ORDER BY created_at DESC LIMIT 30', [id])
  ])
  let blessEvents = []
  try {
    blessEvents = await require('./blessings').eventsForUser(id, 50)
  } catch (_) {}
  return {
    user: mapUser(row, origin),
    notes: notes.map((item) => {
      let items = []
      if (item.items_json) {
        try {
          const parsed = typeof item.items_json === 'string' ? JSON.parse(item.items_json) : item.items_json
          if (Array.isArray(parsed)) items = parsed
        } catch (_) {
          items = []
        }
      }
      if (!items.length && item.content) {
        items = String(item.content)
          .split('\n')
          .map((text) => text.trim())
          .filter(Boolean)
          .map((text, index) => ({ id: `${item.id}_${index}`, text, done: false }))
      }
      return {
        id: item.id,
        title: item.title,
        content: item.content,
        items,
        image: cos.resolveDisplayUrl(item.image, origin),
        remind: item.remind || '',
        updatedAt: Number(item.updated_at) || 0
      }
    }),
    countdowns: countdowns.map((item) => ({
      id: item.id,
      title: item.title,
      eventDate: item.event_date,
      repeatYearly: !!item.repeat_yearly,
      note: item.note || ''
    })),
    posts: posts.map((item) => ({
      id: item.id,
      mood: item.mood,
      moodName: item.mood_name,
      color: item.color,
      body: item.body,
      image: cos.resolveDisplayUrl(item.image, origin),
      likes: Number(item.likes) || 0,
      createdAt: Number(item.created_at) || 0
    })),
    orders: orders.map((item) => ({
      id: item.id,
      name: item.name,
      pay: Number(item.pay) || 0,
      status: item.status,
      createdAt: Number(item.created_at) || 0
    })),
    blessEvents
  }
}

module.exports = {
  listUsers,
  updateUser,
  touchUser,
  bindChannel,
  mapUser,
  userDetail
}
