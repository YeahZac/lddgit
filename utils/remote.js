/**
 * 小程序统一请求层。
 * 1) 配置了 env → 云托管 callContainer（带真实 openid）
 * 2) 否则走 adminBase HTTPS，并用本机 clientId 作为 x-openid
 * 目录配置与用户状态共用这一条链路，避免「后台改了前端不改」。
 */
const config = require('./config')

function cloudEnabled() {
  return !!(config.env && config.service && wx.cloud && wx.cloud.callContainer)
}

function httpEnabled() {
  return !!(config.adminBase && String(config.adminBase).indexOf('http') === 0)
}

function enabled() {
  return cloudEnabled() || httpEnabled()
}

function clientOpenid() {
  try {
    const data = wx.getStorageSync('ldd_v1') || {}
    if (data.openid) return String(data.openid)
    if (data.clientId) return String(data.clientId)
  } catch (_) {}
  return ''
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
      header: {
        'X-WX-SERVICE': config.service,
        'content-type': 'application/json'
      },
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
    const openid = clientOpenid()
    wx.request({
      url: `${String(config.adminBase).replace(/\/$/, '')}${path}`,
      method: method || 'GET',
      data: data || {},
      timeout: 12000,
      header: {
        'content-type': 'application/json',
        ...(openid ? { 'x-openid': openid } : {})
      },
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
        // 合法域名未配时微信会报 url not in domain list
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
      // 云调用失败时回落 HTTPS，保证目录配置仍能拉到
      return requestHttp(path, method, data)
    }
  }
  return requestHttp(path, method, data)
}

/** 业务封装：兼容旧 store 对 { ok, data, message } 的用法 */
async function invoke(path, method, data) {
  const res = await request(path, method, data)
  const body = res.body || {}
  // 管理台风格 { code:0, data }
  if (Object.prototype.hasOwnProperty.call(body, 'code')) {
    if (body.code === 0) {
      return { ok: true, data: body.data, message: body.msg || '', via: res.via }
    }
    return { ok: false, message: body.msg || body.message || '请求失败', via: res.via }
  }
  // 用户接口风格 { ok, data, message }
  if (Object.prototype.hasOwnProperty.call(body, 'ok')) {
    return Object.assign({ via: res.via }, body)
  }
  return { ok: res.statusCode < 400, data: body.data != null ? body.data : body, via: res.via }
}

module.exports = {
  enabled,
  cloudEnabled,
  httpEnabled,
  request,
  invoke,
  clientOpenid
}
