/**
 * B 端领券：公司创建券、生成小程序码、用户扫码进详情领取。
 * claim_mode: direct 直接领；random 按 random_rate 概率领到。
 */
const crypto = require('crypto')
const db = require('./db')
const cos = require('./cos')
const wxcode = require('./wxcode')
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

function uid(prefix) {
  return `${prefix}${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`
}

function chinaTime(ms) {
  const n = Number(ms) || 0
  if (!n) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date(n))
}

function isOps(admin) {
  return !!(admin && (admin.isSuper || admin.isOpsOrg))
}

function orgIdOf(admin) {
  if (!admin) throw fail('未登录', 401)
  if (isOps(admin)) return Number(admin._filterOrgId) || 0
  return Number(admin.organizationId) || 0
}

function mapCoupon(row, origin) {
  return {
    id: row.id,
    organizationId: Number(row.organization_id) || 0,
    organizationName: row.organization_name || '',
    name: row.name,
    off: Number(row.off_points) || 0,
    min: Number(row.min_points) || 0,
    expireHours: Number(row.expire_hours) || 72,
    claimMode: row.claim_mode === 'random' ? 'random' : 'direct',
    randomRate: Math.max(0, Math.min(100, Number(row.random_rate) || 100)),
    stock: Number(row.stock),
    claimedCount: Number(row.claimed_count) || 0,
    status: row.status === 'off' ? 'off' : 'on',
    image: cos.resolveDisplayUrl(row.image, origin),
    imageRaw: row.image || '',
    scopeText: row.scope_text || '',
    qrPath: cos.resolveDisplayUrl(row.qr_path, origin),
    qrPathRaw: row.qr_path || '',
    scene: `q=${row.id}`.slice(0, 32),
    page: 'pages/coupon-detail/coupon-detail',
    createdAt: chinaTime(row.created_at),
    updatedAt: chinaTime(row.updated_at)
  }
}

async function assertOrgAccess(admin, organizationId) {
  const id = Number(organizationId) || 0
  if (!id) throw fail('缺少组织')
  if (isOps(admin)) return id
  if (Number(admin.organizationId) !== id) throw fail('只能管理本公司优惠券', 403)
  return id
}

async function assertCouponAccess(admin, row) {
  await assertOrgAccess(admin, row.organization_id)
  rbac.assertOwnedRow(admin, row, '优惠券')
}

async function listCoupons(admin, query = {}, origin = '') {
  const where = ['1=1']
  const params = []
  const scope = rbac.resolveDataScope(admin)
  if (!scope.all) {
    where.push('c.organization_id=?')
    params.push(scope.organizationId)
    if (scope.createdBy) {
      where.push('c.created_by=?')
      params.push(scope.createdBy)
    }
  } else if (query.organizationId) {
    where.push('c.organization_id=?')
    params.push(Number(query.organizationId) || 0)
  }
  if (query.status === 'on' || query.status === 'off') {
    where.push('c.status=?')
    params.push(query.status)
  }
  const rows = await q(
    `SELECT c.*, o.name AS organization_name
     FROM bend_coupon c
     LEFT JOIN cms_organization o ON o.id=c.organization_id
     WHERE ${where.join(' AND ')}
     ORDER BY c.updated_at DESC, c.created_at DESC`,
    params
  )
  return { list: rows.map((row) => mapCoupon(row, origin)) }
}

async function getCouponRow(id) {
  const rows = await q(
    `SELECT c.*, o.name AS organization_name, o.code AS organization_code
     FROM bend_coupon c
     LEFT JOIN cms_organization o ON o.id=c.organization_id
     WHERE c.id=? LIMIT 1`,
    [String(id || '')]
  )
  return rows[0] || null
}

async function getCoupon(admin, id, origin = '') {
  const row = await getCouponRow(id)
  if (!row) throw fail('优惠券不存在')
  await assertCouponAccess(admin, row)
  return mapCoupon(row, origin)
}

async function createCoupon(admin, body = {}, origin = '') {
  let organizationId = Number(body.organizationId) || 0
  if (!isOps(admin)) organizationId = Number(admin.organizationId) || 0
  if (!organizationId) throw fail('请选择公司')
  await assertOrgAccess(admin, organizationId)
  const orgs = await q('SELECT id, name, status, is_ops FROM cms_organization WHERE id=? LIMIT 1', [organizationId])
  const org = orgs[0]
  if (!org || org.status !== 'active' || Number(org.is_ops)) throw fail('公司无效')
  const name = String(body.name || '').trim().slice(0, 40)
  if (!name) throw fail('请填写券名称')
  const claimMode = body.claimMode === 'random' ? 'random' : 'direct'
  const now = Date.now()
  const id = uid('bc')
  await q(
    `INSERT INTO bend_coupon
     (id, organization_id, name, off_points, min_points, expire_hours, claim_mode, random_rate, stock, claimed_count, status, image, scope_text, qr_path, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?,'',?,?,?)`,
    [
      id,
      organizationId,
      name,
      Math.max(0, Math.round(Number(body.off) || 0)),
      Math.max(0, Math.round(Number(body.min) || 0)),
      Math.max(1, Math.round(Number(body.expireHours) || 72)),
      claimMode,
      Math.max(0, Math.min(100, Math.round(Number(body.randomRate != null ? body.randomRate : 100)))),
      body.stock == null || body.stock === '' ? -1 : Math.round(Number(body.stock)),
      body.status === 'off' ? 'off' : 'on',
      String(body.image || '').trim().slice(0, 512),
      String(body.scopeText || '').trim().slice(0, 40),
      Number(admin && admin.id) || 0,
      now,
      now
    ]
  )
  return getCoupon(admin, id, origin)
}

async function updateCoupon(admin, id, body = {}, origin = '') {
  const row = await getCouponRow(id)
  if (!row) throw fail('优惠券不存在')
  await assertCouponAccess(admin, row)
  const claimMode = body.claimMode === 'random' ? 'random' : body.claimMode === 'direct' ? 'direct' : row.claim_mode
  await q(
    `UPDATE bend_coupon SET
      name=?, off_points=?, min_points=?, expire_hours=?, claim_mode=?, random_rate=?, stock=?, status=?, image=?, scope_text=?, updated_at=?
     WHERE id=?`,
    [
      String(body.name != null ? body.name : row.name).trim().slice(0, 40) || row.name,
      Math.max(0, Math.round(Number(body.off != null ? body.off : row.off_points) || 0)),
      Math.max(0, Math.round(Number(body.min != null ? body.min : row.min_points) || 0)),
      Math.max(1, Math.round(Number(body.expireHours != null ? body.expireHours : row.expire_hours) || 72)),
      claimMode === 'random' ? 'random' : 'direct',
      Math.max(0, Math.min(100, Math.round(Number(body.randomRate != null ? body.randomRate : row.random_rate) || 100))),
      body.stock == null || body.stock === '' ? row.stock : Math.round(Number(body.stock)),
      body.status === 'off' ? 'off' : body.status === 'on' ? 'on' : row.status,
      body.image != null ? String(body.image || '').trim().slice(0, 512) : row.image,
      body.scopeText != null ? String(body.scopeText || '').trim().slice(0, 40) : row.scope_text,
      Date.now(),
      row.id
    ]
  )
  return getCoupon(admin, row.id, origin)
}

async function removeCoupon(admin, id) {
  const row = await getCouponRow(id)
  if (!row) throw fail('优惠券不存在')
  await assertCouponAccess(admin, row)
  await q('DELETE FROM bend_coupon WHERE id=?', [row.id])
  return { ok: true }
}

async function publicCoupon(id, origin = '') {
  const row = await getCouponRow(id)
  if (!row || row.status !== 'on') throw fail('优惠券不存在或已下架', 404)
  const left = Number(row.stock)
  return {
    coupon: Object.assign(mapCoupon(row, origin), {
      stockLeft: left < 0 ? -1 : Math.max(0, left - (Number(row.claimed_count) || 0)),
      claimModeLabel: row.claim_mode === 'random' ? '随机领取' : '直接领取'
    })
  }
}

async function claimCoupon(openid, id) {
  const user = String(openid || '').trim()
  if (!user) throw fail('缺少用户', 401)
  const row = await getCouponRow(id)
  if (!row || row.status !== 'on') throw fail('优惠券不存在或已下架')
  const owned = await q(
    'SELECT id, used, expire_at FROM bend_coupon_claim WHERE openid=? AND coupon_id=? LIMIT 1',
    [user, row.id]
  )
  if (owned[0] && !owned[0].used && Number(owned[0].expire_at) > Date.now()) {
    return { ok: false, message: '这张券还在卡包里' }
  }
  if (owned[0]) {
    await q('DELETE FROM bend_coupon_claim WHERE id=?', [owned[0].id])
  }
  const stock = Number(row.stock)
  const claimed = Number(row.claimed_count) || 0
  if (stock >= 0 && claimed >= stock) throw fail('已经领完了')

  if (row.claim_mode === 'random') {
    const rate = Math.max(0, Math.min(100, Number(row.random_rate) || 0))
    const hit = Math.random() * 100 < rate
    if (!hit) return { ok: false, message: '这次没领到，再扫一次试试', missed: true }
  }

  const now = Date.now()
  const expireAt = now + Math.max(1, Number(row.expire_hours) || 72) * 3600 * 1000
  const claimId = uid('cl')
  try {
    await q(
      `INSERT INTO bend_coupon_claim
       (id, coupon_id, openid, organization_id, off_points, min_points, expire_at, claimed_at, used, order_id)
       VALUES (?,?,?,?,?,?,?,?,0,'')`,
      [claimId, row.id, user, row.organization_id, row.off_points, row.min_points, expireAt, now]
    )
  } catch (err) {
    if (/Duplicate/i.test(err.message || '')) {
      return { ok: false, message: '已经领过这张券' }
    }
    throw err
  }
  await q('UPDATE bend_coupon SET claimed_count=claimed_count+1, updated_at=? WHERE id=?', [now, row.id])

  // 扫券也归因渠道（首次）
  try {
    const users = require('./users')
    await users.bindChannel(user, {
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      channel: row.organization_name
    })
  } catch (_) {}

  return {
    ok: true,
    message: '已放入卡包',
    claim: {
      id: claimId,
      couponId: row.id,
      name: row.name,
      off: Number(row.off_points) || 0,
      min: Number(row.min_points) || 0,
      expireAt,
      claimedAt: now,
      used: false,
      organizationName: row.organization_name || ''
    }
  }
}

async function myClaims(openid) {
  const rows = await q(
    `SELECT cl.*, c.name, c.scope_text, c.image, o.name AS organization_name
     FROM bend_coupon_claim cl
     LEFT JOIN bend_coupon c ON c.id=cl.coupon_id
     LEFT JOIN cms_organization o ON o.id=cl.organization_id
     WHERE cl.openid=?
     ORDER BY cl.claimed_at DESC`,
    [String(openid || '')]
  )
  const now = Date.now()
  return {
    list: rows.map((row) => ({
      id: row.id,
      couponId: row.coupon_id,
      name: row.name || '优惠券',
      off: Number(row.off_points) || 0,
      min: Number(row.min_points) || 0,
      scopeText: row.scope_text || '',
      image: row.image || '',
      organizationName: row.organization_name || '',
      expireAt: Number(row.expire_at) || 0,
      claimedAt: Number(row.claimed_at) || 0,
      used: !!row.used,
      expired: !row.used && Number(row.expire_at) > 0 && Number(row.expire_at) <= now
    }))
  }
}

async function ensureOrgChannel(orgId) {
  const rows = await q('SELECT * FROM cms_organization WHERE id=? LIMIT 1', [Number(orgId) || 0])
  const org = rows[0]
  if (!org) throw fail('组织不存在')
  if (Number(org.is_ops)) throw fail('运营组织不需要渠道码')
  let channelCode = String(org.channel_code || '').trim()
  if (!channelCode) {
    channelCode = String(org.code || `org${org.id}`).slice(0, 24)
    await q('UPDATE cms_organization SET channel_code=?, updated_at=? WHERE id=?', [channelCode, Date.now(), org.id])
  }
  return { org, channelCode }
}

async function saveQrToCos(key, buffer) {
  const put = await cos.putObject({
    key,
    buffer,
    mime: 'image/png',
    originalName: 'qrcode.png'
  })
  return put.path
}

async function makeOrgQr(admin, organizationId, origin = '') {
  const id = await assertOrgAccess(admin, organizationId || admin.organizationId)
  const { org, channelCode } = await ensureOrgChannel(id)
  const scene = `o=${channelCode}`.slice(0, 32)
  const page = 'pages/home/home'
  let qrPath = org.qr_path || ''
  let warning = ''
  try {
    const buf = await wxcode.getWxaCodeUnlimited({ scene, page })
    qrPath = await saveQrToCos(`qrcodes/org_${org.id}_${channelCode}.png`, buf)
    await q('UPDATE cms_organization SET qr_path=?, channel_code=?, updated_at=? WHERE id=?', [
      qrPath,
      channelCode,
      Date.now(),
      org.id
    ])
  } catch (err) {
    warning = err.message || '小程序码生成失败'
  }
  return {
    organizationId: org.id,
    organizationName: org.name,
    channelCode,
    scene,
    page,
    path: `${page}?scene=${encodeURIComponent(scene)}`,
    qrPath: cos.resolveDisplayUrl(qrPath, origin),
    warning
  }
}

async function makeCouponQr(admin, couponId, origin = '') {
  const row = await getCouponRow(couponId)
  if (!row) throw fail('优惠券不存在')
  await assertCouponAccess(admin, row)
  const scene = `q=${row.id}`.slice(0, 32)
  const page = 'pages/coupon-detail/coupon-detail'
  let qrPath = row.qr_path || ''
  let warning = ''
  try {
    const buf = await wxcode.getWxaCodeUnlimited({ scene, page })
    qrPath = await saveQrToCos(`qrcodes/coupon_${row.id}.png`, buf)
    await q('UPDATE bend_coupon SET qr_path=?, updated_at=? WHERE id=?', [qrPath, Date.now(), row.id])
  } catch (err) {
    warning = err.message || '小程序码生成失败'
  }
  return {
    couponId: row.id,
    scene,
    page,
    path: `${page}?id=${encodeURIComponent(row.id)}`,
    qrPath: cos.resolveDisplayUrl(qrPath, origin),
    warning
  }
}

module.exports = {
  listCoupons,
  getCoupon,
  createCoupon,
  updateCoupon,
  removeCoupon,
  publicCoupon,
  claimCoupon,
  myClaims,
  makeOrgQr,
  makeCouponQr,
  mapCoupon
}
