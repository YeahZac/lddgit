/**
 * 小程序统一请求层。
 * 1) 配置了 env → 云托管 callContainer（带真实 openid）
 * 2) 否则走 adminBase HTTPS
 * 登录后带 Authorization: Bearer <token>
 */
const config = require('./config')

const TOKEN_KEY = 'ldd_user_token'
const OPENID_KEY = 'ldd_openid'

function cloudEnabled() {
  return !!(config.env && config.service && wx.cloud && wx.cloud.callContainer)
}

function httpEnabled() {
  return !!(config.adminBase && String(config.adminBase).indexOf('http') === 0)
}

function enabled() {
  return cloudEnabled() || httpEnabled()
}

function getToken() {
  try {
    return String(wx.getStorageSync(TOKEN_KEY) || '')
  } catch (_) {
    return ''
  }
}

function setToken(token) {
  try {
    if (token) wx.setStorageSync(TOKEN_KEY, String(token))
    else wx.removeStorageSync(TOKEN_KEY)
  } catch (_) {}
}

function getOpenid() {
  try {
    return String(wx.getStorageSync(OPENID_KEY) || '')
  } catch (_) {
    return ''
  }
}

function setOpenid(openid) {
  try {
    if (openid) wx.setStorageSync(OPENID_KEY, String(openid))
    else wx.removeStorageSync(OPENID_KEY)
  } catch (_) {}
}

function clearOpenid() {
  setOpenid('')
}

function clientOpenid() {
  if (getOpenid()) return getOpenid()
  try {
    const data = wx.getStorageSync('ldd_v1') || {}
    if (data.openid) return String(data.openid)
    if (data.clientId) return String(data.clientId)
  } catch (_) {}
  return ''
}

function authHeaders() {
  const headers = { 'content-type': 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = 'Bearer ' + token
  const openid = clientOpenid()
  if (openid) headers['x-openid'] = openid
  return headers
}

function normalizeBody(raw) {
  if (raw == null) return {}
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw)
    } catch (_) {
      return { raw }
    }
  }
  return raw
}

function requestCloud(path, method, data) {
  return new Promise((resolve, reject) => {
    wx.cloud.callContainer({
      config: { env: config.env },
      path,
      method: method || 'GET',
      data: data || {},
      header: Object.assign(
        {
          'X-WX-SERVICE': config.service
        },
        authHeaders()
      ),
      success(res) {
        const body = normalizeBody(res.data)
        if (res.statusCode >= 500) {
          reject(new Error(body.message || body.msg || '服务暂时不可用'))
          return
        }
        resolve({ statusCode: res.statusCode, body, via: 'cloud' })
      },
      fail(err) {
        reject(err)
      }
    })
  })
}

function requestHttp(path, method, data) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${String(config.adminBase).replace(/\/$/, '')}${path}`,
      method: method || 'GET',
      data: data || {},
      timeout: 12000,
      header: authHeaders(),
      success(res) {
        const body = normalizeBody(res.data)
        if (res.statusCode >= 500) {
          reject(new Error(body.message || body.msg || '服务暂时不可用'))
          return
        }
        resolve({ statusCode: res.statusCode, body, via: 'http' })
      },
      fail(err) {
        const msg = (err && (err.errMsg || err.message)) || '网络失败'
        reject(new Error(msg))
      }
    })
  })
}

async function request(path, method, data) {
  if (!enabled()) {
    const err = new Error('未配置云环境或 adminBase')
    err.code = 'NO_REMOTE'
    throw err
  }
  if (cloudEnabled()) {
    try {
      return await requestCloud(path, method, data)
    } catch (err) {
      if (!httpEnabled()) throw err
      return requestHttp(path, method, data)
    }
  }
  return requestHttp(path, method, data)
}

/** 业务封装：兼容旧 store 对 { ok, data, message } 的用法 */
async function invoke(path, method, data) {
  const res = await request(path, method, data)
  const body = res.body || {}
  if (res.statusCode === 401) {
    setToken('')
    return { ok: false, message: body.message || body.msg || '请重新登录', via: res.via, status: 401 }
  }
  if (res.statusCode === 403) {
    return {
      ok: false,
      message: body.message || body.msg || '请先授权手机号登录',
      via: res.via,
      status: 403,
      code: body.code || 'NEED_PHONE'
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'code')) {
    if (body.code === 0) {
      return { ok: true, data: body.data, message: body.msg || '', via: res.via }
    }
    return { ok: false, message: body.msg || body.message || '请求失败', via: res.via }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'ok')) {
    return Object.assign({ via: res.via }, body)
  }
  return { ok: res.statusCode < 400, data: body.data != null ? body.data : body, via: res.via }
}

function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success: (res) => {
        if (res.code) resolve(res.code)
        else reject(new Error('wx.login 未返回 code'))
      },
      fail: (err) => reject(err || new Error('wx.login 失败'))
    })
  })
}

/**
 * 启动登录：wx.login → /api/auth/login 拿 token。
 * 云托管无 code 时用 openid 头换 token。
 */
async function ensureLogin(force = false, opts = {}) {
  if (!enabled()) return { ok: false, message: '未配置远端' }
  if (!force && getToken()) return { ok: true, token: getToken(), openid: getOpenid() }
  try {
    let payload = {}
    try {
      payload.code = await wxLoginCode()
    } catch (_) {
      payload = {}
    }
    if (opts && opts.devBypass) payload.devBypass = true
    const res = await invoke('/api/auth/login', 'POST', payload)
    const payloadBody = res && res.data && typeof res.data === 'object' ? res.data : res
    const token = (payloadBody && payloadBody.token) || (res && res.token) || ''
    const openid = (payloadBody && payloadBody.openid) || (res && res.openid) || ''
    if (!res || !res.ok || !token) {
      return { ok: false, message: (res && res.message) || '登录失败' }
    }
    setToken(token)
    if (openid) setOpenid(openid)
    try {
      const authSession = require('./authSession')
      if (payloadBody && payloadBody.profile) authSession.syncFromProfile(payloadBody.profile)
    } catch (_) {}
    return Object.assign({ ok: true }, payloadBody || {}, { token, openid })
  } catch (err) {
    return { ok: false, message: (err && err.message) || '登录失败' }
  }
}

async function bindPhone(phoneCode) {
  return invoke('/api/auth/phone', 'POST', { code: phoneCode })
}

/**
 * 授权手机号登录：隐私同意后，getPhoneNumber → 本接口。
 * 一次完成 openid 会话 + 绑定手机号。
 */
async function loginWithPhone(phoneCode) {
  if (!enabled()) return { ok: false, message: '未配置远端' }
  const code = String(phoneCode || '').trim()
  if (!code) return { ok: false, message: '缺少手机号授权码' }
  let loginCode = ''
  try {
    loginCode = await wxLoginCode()
  } catch (err) {
    return { ok: false, message: (err && err.message) || 'wx.login 失败' }
  }
  try {
    const res = await invoke('/api/auth/phone-login', 'POST', {
      loginCode,
      phoneCode: code
    })
    const payloadBody = res && res.data && typeof res.data === 'object' ? res.data : res
    const token = (payloadBody && payloadBody.token) || (res && res.token) || ''
    const openid = (payloadBody && payloadBody.openid) || (res && res.openid) || ''
    if (!res || res.ok === false || !token) {
      return { ok: false, message: (res && res.message) || '手机号登录失败' }
    }
    setToken(token)
    if (openid) setOpenid(openid)
    try {
      const authSession = require('./authSession')
      if (authSession.clearPhoneReauth) authSession.clearPhoneReauth()
      authSession.syncFromProfile(
        (payloadBody && payloadBody.profile) || { phone: payloadBody && payloadBody.phone, hasPhone: true }
      )
    } catch (_) {}
    return Object.assign({ ok: true }, payloadBody || {}, { token, openid })
  } catch (err) {
    return { ok: false, message: (err && err.message) || '手机号登录失败' }
  }
}

/** 退出登录：作废当前 Bearer；本地会话由 authSession.logout 清理 */
async function logout() {
  const token = getToken()
  if (token && enabled()) {
    try {
      await invoke('/api/auth/logout', 'POST', {})
    } catch (_) {}
  }
  setToken('')
  clearOpenid()
  return { ok: true }
}

async function uploadImageBase64({ data, filename, mime, folder }) {
  return invoke('/api/upload', 'POST', {
    data,
    filename: filename || 'avatar.jpg',
    mime: mime || 'image/jpeg',
    folder: folder || 'avatars'
  })
}

module.exports = {
  enabled,
  cloudEnabled,
  httpEnabled,
  request,
  invoke,
  clientOpenid,
  getToken,
  setToken,
  getOpenid,
  setOpenid,
  clearOpenid,
  ensureLogin,
  bindPhone,
  loginWithPhone,
  logout,
  uploadImageBase64
}
