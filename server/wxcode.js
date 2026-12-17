/**
 * 生成小程序码。云托管内走开放接口旁路；失败时仍返回 scene/page 供后台展示。
 */
const http = require('http')
const https = require('https')

const WX_OPEN_API_HOST = process.env.WX_OPEN_API_HOST || 'http://api.weixin.qq.com'
const APPID = process.env.WX_APPID || process.env.WECHAT_APPID || 'wx06a34299f6fe01e3'
const SECRET = process.env.WX_SECRET || process.env.WECHAT_SECRET || ''

let tokenCache = null

function requestRaw(url, { method = 'GET', body = null, timeoutMs = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const lib = u.protocol === 'https:' ? https : http
    const payload = body == null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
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
          Accept: '*/*',
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': payload.length } : {})
        }
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 200,
            headers: res.headers || {},
            buffer: Buffer.concat(chunks)
          })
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

async function getAccessToken(force = false) {
  const now = Date.now()
  if (!force && tokenCache && tokenCache.expireAt > now) return tokenCache.value
  if (SECRET) {
    const url = `${WX_OPEN_API_HOST}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(APPID)}&secret=${encodeURIComponent(SECRET)}`
    const raw = await requestRaw(url)
    const data = JSON.parse(raw.buffer.toString('utf8') || '{}')
    if (!data.access_token) throw new Error(data.errmsg || '拿不到 access_token')
    tokenCache = {
      value: data.access_token,
      expireAt: now + Math.max(60, Number(data.expires_in || 7200) - 120) * 1000
    }
    return tokenCache.value
  }
  // 云托管开放接口：无 query 也可拿 token 的场景较少，优先直接打 getwxacodeunlimit 时带空 token 会失败
  // 这里尝试容器内旁路
  const raw = await requestRaw(`${WX_OPEN_API_HOST}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(APPID)}&secret=`)
  const data = JSON.parse(raw.buffer.toString('utf8') || '{}')
  if (!data.access_token) {
    throw new Error(
      data.errmsg ||
        '缺少 WX_SECRET（小程序 AppSecret）。请到微信公众平台 → 开发管理 → 开发设置复制 AppSecret，写入云托管环境变量后重启。'
    )
  }
  tokenCache = {
    value: data.access_token,
    expireAt: now + Math.max(60, Number(data.expires_in || 7200) - 120) * 1000
  }
  return tokenCache.value
}

async function getWxaCodeUnlimited({ scene, page, envVersion = '' } = {}) {
  const sc = String(scene || '').slice(0, 32)
  if (!sc) throw new Error('缺少 scene')
  const token = await getAccessToken()
  const rawEnv = String(envVersion || process.env.WX_QR_ENV_VERSION || 'release').trim().toLowerCase()
  const env = ['release', 'trial', 'develop'].includes(rawEnv) ? rawEnv : 'release'
  const body = {
    scene: sc,
    page: String(page || 'pages/home/home'),
    check_path: false,
    env_version: env,
    width: 430
  }
  const url = `${WX_OPEN_API_HOST}/wxa/getwxacodeunlimit?access_token=${encodeURIComponent(token)}`
  const raw = await requestRaw(url, { method: 'POST', body, timeoutMs: 15000 })
  const ctype = String((raw.headers && (raw.headers['content-type'] || raw.headers['Content-Type'])) || '')
  if (ctype.includes('application/json') || raw.buffer[0] === 0x7b) {
    let err = {}
    try {
      err = JSON.parse(raw.buffer.toString('utf8') || '{}')
    } catch (_) {}
    throw new Error(`生成小程序码失败: ${err.errcode ? `[${err.errcode}] ${err.errmsg || ''}` : JSON.stringify(err)}`)
  }
  return raw.buffer
}

/**
 * 生成小程序 URL Link，可做成方形二维码供微信扫一扫打开指定页。
 * @see https://developers.weixin.qq.com/miniprogram/dev/OpenApiDoc/qrcode-link/url-link/generateUrlLink.html
 */
async function generateUrlLink({ path, query = '', envVersion = 'release', expireDays = 30 } = {}) {
  const token = await getAccessToken()
  const rawEnv = String(envVersion || 'release').trim().toLowerCase()
  const env = ['release', 'trial', 'develop'].includes(rawEnv) ? rawEnv : 'release'
  const body = {
    path: String(path || 'pages/home/home').replace(/^\//, ''),
    query: String(query || '').replace(/^\?/, ''),
    expire_type: 1,
    expire_interval: Math.min(30, Math.max(1, Number(expireDays) || 30)),
    env_version: env
  }
  const url = `${WX_OPEN_API_HOST}/wxa/generate_urllink?access_token=${encodeURIComponent(token)}`
  const raw = await requestRaw(url, { method: 'POST', body, timeoutMs: 12000 })
  let data = {}
  try {
    data = JSON.parse(raw.buffer.toString('utf8') || '{}')
  } catch (_) {}
  if (!data.url_link) {
    throw new Error(
      `生成 URL Link 失败: ${data.errcode ? `[${data.errcode}] ${data.errmsg || ''}` : JSON.stringify(data)}`
    )
  }
  return String(data.url_link)
}

/**
 * 生成小程序 URL Scheme（openlink），供落地页一键唤起小程序。
 * @see https://developers.weixin.qq.com/miniprogram/dev/OpenApiDoc/qrcode-link/url-scheme/generateScheme.html
 */
async function generateScheme({ path, query = '', envVersion = 'release', expireDays = 30 } = {}) {
  const token = await getAccessToken()
  const rawEnv = String(envVersion || 'release').trim().toLowerCase()
  const env = ['release', 'trial', 'develop'].includes(rawEnv) ? rawEnv : 'release'
  const body = {
    jump_wxa: {
      path: String(path || 'pages/home/home').replace(/^\//, ''),
      query: String(query || '').replace(/^\?/, ''),
      env_version: env
    },
    is_expire: true,
    expire_type: 1,
    expire_interval: Math.min(30, Math.max(1, Number(expireDays) || 30))
  }
  const url = `${WX_OPEN_API_HOST}/wxa/generatescheme?access_token=${encodeURIComponent(token)}`
  const raw = await requestRaw(url, { method: 'POST', body, timeoutMs: 12000 })
  let data = {}
  try {
    data = JSON.parse(raw.buffer.toString('utf8') || '{}')
  } catch (_) {}
  if (!data.openlink) {
    throw new Error(
      `生成 URL Scheme 失败: ${data.errcode ? `[${data.errcode}] ${data.errmsg || ''}` : JSON.stringify(data)}`
    )
  }
  return String(data.openlink)
}

module.exports = {
  getWxaCodeUnlimited,
  generateUrlLink,
  generateScheme,
  getAccessToken,
  APPID,
  requestRaw
}
