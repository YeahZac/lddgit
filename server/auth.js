/**
 * 小程序用户登录：code → openid → 签发 Bearer token；手机号用 getuserphonenumber。
 */
const crypto = require('crypto')
const http = require('http')
const https = require('https')
const db = require('./db')
const wxcode = require('./wxcode')

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
const APPID = process.env.WX_APPID || process.env.WECHAT_APPID || wxcode.APPID || 'wx06a34299f6fe01e3'
const SECRET = process.env.WX_SECRET || process.env.WECHAT_SECRET || ''
const WX_OPEN_API_HOST = process.env.WX_OPEN_API_HOST || 'http://api.weixin.qq.com'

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

function requestJson(url, { method = 'GET', body = null, timeoutMs = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const lib = u.protocol === 'https:' ? https : http
    const payload = body == null ? null : Buffer.from(JSON.stringify(body))
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method,
        timeout: timeoutMs,
        family: 4,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': payload.length } : {})
        }
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
          } catch (err) {
            reject(err)
          }
        })
      }
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('微信接口超时'))
    })
    if (payload) req.write(payload)
    req.end()
  })
}

async function code2Session(jsCode) {
  const code = String(jsCode || '').trim()
  if (!code) throw fail('缺少登录 code')
  if (!SECRET) {
    throw fail(
      '云托管未配置 WX_SECRET（小程序 AppSecret）。请到微信公众平台 → 开发管理 → 开发设置复制 AppSecret，写入云托管环境变量 WX_APPID / WX_SECRET 后重启服务。',
      503
    )
  }
  const url =
    `${WX_OPEN_API_HOST}/sns/jscode2session` +
    `?appid=${encodeURIComponent(APPID)}` +
    `&secret=${encodeURIComponent(SECRET)}` +
    `&js_code=${encodeURIComponent(code)}` +
    '&grant_type=authorization_code'
  const data = await requestJson(url)
  if (!data.openid) {
    const msg = String(data.errmsg || '')
    if (/appsecret missing|invalid appsecret|secret/i.test(msg)) {
      throw fail(
        '微信返回 appsecret missing：请检查云托管 WX_SECRET 是否与公众平台 AppSecret 一致，并确认 WX_APPID 正确。',
        502
      )
    }
    throw fail(msg || '微信登录失败，请检查 WX_APPID / WX_SECRET', 502)
  }
  return {
    openid: String(data.openid),
    sessionKey: String(data.session_key || ''),
    unionid: String(data.unionid || '')
  }
}

async function ensureUserRow(openid) {
  const now = Date.now()
  const created = await q(
    'INSERT INTO users (openid, created_at, last_active_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE last_active_at = VALUES(last_active_at)',
    [openid, now, now]
  )
  if (created && created.affectedRows === 1) {
    await q(
      'INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?, ?, ?, ?, ?)',
      [
        `lg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        openid,
        '新用户见面礼',
        100,
        now
      ]
    )
  }
}

async function issueToken(openid) {
  const token = crypto.randomBytes(24).toString('hex')
  const now = Date.now()
  await q(
    'INSERT INTO user_token (token, openid, created_at, expires_at) VALUES (?,?,?,?)',
    [token, openid, now, now + TOKEN_TTL_MS]
  )
  return token
}

async function profileOf(openid, origin = '') {
  const cos = require('./cos')
  const rows = await q(
    'SELECT nick_name, signature, avatar, phone, points FROM users WHERE openid=? LIMIT 1',
    [openid]
  )
  const row = rows[0] || {}
  const nick = String(row.nick_name || '').trim() || '乐多多用户'
  const avatar = cos.resolveDisplayUrl(row.avatar || '', origin)
  return {
    openid,
    nickName: nick,
    signature: String(row.signature || '把今天过清楚'),
    avatar,
    phone: String(row.phone || ''),
    points: Number(row.points) || 0,
    profileComplete: !!(nick && nick !== '乐多多用户' && row.avatar),
    hasPhone: !!String(row.phone || '').trim()
  }
}

async function loginWithCode(jsCode, origin = '', opts = {}) {
  const session = await code2Session(jsCode)
  await ensureUserRow(session.openid)
  if (session.sessionKey) {
    try {
      await q('UPDATE users SET session_key=? WHERE openid=?', [session.sessionKey.slice(0, 128), session.openid])
    } catch (_) {}
  }
  // 测试登录：无真实手机号时写入占位号，方便 profile.hasPhone / 本地门禁
  if (opts && opts.devBypass && isDevLoginAllowed()) {
    try {
      const rows = await q('SELECT phone FROM users WHERE openid=? LIMIT 1', [session.openid])
      const phone = String((rows[0] && rows[0].phone) || '').trim()
      if (!/^1\d{10}$/.test(phone)) {
        await q('UPDATE users SET phone=? WHERE openid=?', ['19900000000', session.openid])
        console.warn('[auth] ALLOW_DEV_LOGIN：写入测试手机号占位', session.openid.slice(0, 8))
      }
    } catch (err) {
      console.warn('[auth] dev phone placeholder failed', err && err.message)
    }
  }
  const token = await issueToken(session.openid)
  return {
    ok: true,
    token,
    openid: session.openid,
    profile: await profileOf(session.openid, origin),
    devBypass: !!(opts && opts.devBypass && isDevLoginAllowed())
  }
}

/** 云托管已注入 openid 时，直接签发 token（无需再走 code） */
async function loginWithOpenid(openid, origin = '') {
  const id = String(openid || '').trim()
  if (!id) throw fail('缺少用户身份', 401)
  await ensureUserRow(id)
  const token = await issueToken(id)
  return {
    ok: true,
    token,
    openid: id,
    profile: await profileOf(id, origin)
  }
}

async function openidFromToken(token) {
  const value = String(token || '').trim()
  if (!value) return ''
  const rows = await q('SELECT openid, expires_at FROM user_token WHERE token=? LIMIT 1', [value])
  if (!rows[0]) return ''
  if (Number(rows[0].expires_at) < Date.now()) {
    await q('DELETE FROM user_token WHERE token=?', [value])
    return ''
  }
  return String(rows[0].openid || '')
}

function bearer(req) {
  const header = req.headers.authorization || ''
  return String(header).startsWith('Bearer ') ? String(header).slice(7).trim() : ''
}

/**
 * 解析小程序用户：Bearer token > 云托管 x-wx-openid > 兼容 x-openid
 */
async function resolveOpenid(req) {
  const token = bearer(req)
  if (token) {
    const openid = await openidFromToken(token)
    if (openid) return { openid, via: 'token' }
    throw fail('登录已过期，请重新进入小程序', 401)
  }
  const cloudOpenid = String(req.headers['x-wx-openid'] || '').trim()
  if (cloudOpenid) return { openid: cloudOpenid, via: 'cloud' }
  const legacy = String(req.headers['x-openid'] || '').trim()
  if (legacy && process.env.ALLOW_LEGACY_OPENID !== '0') {
    return { openid: legacy, via: 'legacy' }
  }
  throw fail('缺少用户身份，请先登录', 401)
}

/** 隐私审核期间临时放行；云托管设 ALLOW_DEV_LOGIN=0 可关闭 */
function isDevLoginAllowed() {
  const v = String(process.env.ALLOW_DEV_LOGIN || '1').trim().toLowerCase()
  return !(v === '0' || v === 'false' || v === 'off' || v === 'no')
}

async function assertHasPhone(openid) {
  const id = String(openid || '').trim()
  if (!id) throw fail('请先登录', 401)
  if (isDevLoginAllowed()) {
    console.warn('[auth] ALLOW_DEV_LOGIN：跳过手机号门禁', id.slice(0, 8))
    return 'dev'
  }
  const rows = await q('SELECT phone FROM users WHERE openid=? LIMIT 1', [id])
  const phone = String((rows[0] && rows[0].phone) || '').trim()
  if (!/^1\d{10}$/.test(phone)) {
    throw fail('请先授权手机号登录后再继续', 403)
  }
  return phone
}

async function bindPhone(openid, phoneCode) {
  const code = String(phoneCode || '').trim()
  if (!code) throw fail('缺少手机号授权 code')
  let accessToken = ''
  try {
    accessToken = await wxcode.getAccessToken()
  } catch (err) {
    throw fail(
      (err && err.message) ||
        '无法获取 access_token：请在云托管配置 WX_SECRET（小程序 AppSecret）',
      503
    )
  }
  const data = await requestJson(
    `${WX_OPEN_API_HOST}/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(accessToken)}`,
    { method: 'POST', body: { code } }
  )
  if (data.errcode && data.errcode !== 0) {
    const msg = String(data.errmsg || '')
    if (/appsecret missing|invalid appsecret/i.test(msg)) {
      throw fail('微信返回 appsecret missing：请配置正确的 WX_SECRET 后重试', 502)
    }
    throw fail(msg || `手机号授权失败(${data.errcode})`, 400)
  }
  const info = data.phone_info || data.phoneInfo || {}
  const phone = String(info.purePhoneNumber || info.phoneNumber || '').replace(/\s+/g, '')
  if (!/^1\d{10}$/.test(phone)) throw fail('未拿到有效手机号')
  await q('UPDATE users SET phone=?, last_active_at=? WHERE openid=?', [phone, Date.now(), openid])
  return { ok: true, phone }
}

/**
 * 手机号一键登录：wx.login code + getPhoneNumber code → openid + 绑定手机号 + 签发 token
 */
async function loginWithPhone({ loginCode, phoneCode }, origin = '') {
  const session = await code2Session(loginCode)
  await ensureUserRow(session.openid)
  if (session.sessionKey) {
    try {
      await q('UPDATE users SET session_key=? WHERE openid=?', [
        session.sessionKey.slice(0, 128),
        session.openid
      ])
    } catch (_) {}
  }
  const phoneRes = await bindPhone(session.openid, phoneCode)
  const token = await issueToken(session.openid)
  return {
    ok: true,
    token,
    openid: session.openid,
    phone: phoneRes.phone,
    profile: await profileOf(session.openid, origin)
  }
}

async function logout(token) {
  const value = String(token || '').trim()
  if (value) await q('DELETE FROM user_token WHERE token=?', [value])
  return { ok: true }
}

module.exports = {
  loginWithCode,
  loginWithOpenid,
  loginWithPhone,
  code2Session,
  resolveOpenid,
  assertHasPhone,
  isDevLoginAllowed,
  bindPhone,
  logout,
  bearer,
  profileOf,
  APPID
}
