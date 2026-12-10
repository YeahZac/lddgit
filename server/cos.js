/**
 * 乐多多媒体存储。
 * COS_MODE=local 写到本机 uploads/ldd/
 * COS_MODE=tencent 走云托管开放接口临时密钥，或 COS_SECRET_ID / COS_SECRET_KEY
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const http = require('http')
const https = require('https')

const UPLOAD_ROOT = path.join(__dirname, 'uploads')
const MODE = process.env.COS_MODE || 'local'
const PREFIX = 'ldd'
const CDN_HOST = String(process.env.COS_PUBLIC_BASE || process.env.COS_CDN_HOST || '').replace(/\/$/, '')
const COS_BUCKET = process.env.COS_BUCKET || ''
const COS_REGION = process.env.COS_REGION || (COS_BUCKET.indexOf('7072-') === 0 ? 'ap-shanghai' : 'ap-guangzhou')
const USE_WX_GETAUTH = String(process.env.COS_USE_WX_GETAUTH || (MODE === 'tencent' ? '1' : '0')) !== '0'
const WX_OPEN_API_HOST = process.env.WX_OPEN_API_HOST || 'http://api.weixin.qq.com'

let CosSdk = null
try {
  CosSdk = require('cos-nodejs-sdk-v5')
} catch (_) {
  CosSdk = null
}

let authCache = null

function normalizeKey(input) {
  let key = String(input || '').replace(/^\/+/, '')
  if (key.indexOf('uploads/') === 0) key = key.slice(8)
  if (key.indexOf(`${PREFIX}/`) !== 0) key = `${PREFIX}/${key}`
  return key.replace(/\\/g, '/')
}

function relativeUrl(key) {
  return `/uploads/${normalizeKey(key)}`
}

function publicUrl(key) {
  const cosKey = normalizeKey(key)
  if (CDN_HOST) return `${CDN_HOST}/${cosKey}`
  return relativeUrl(cosKey)
}

function mediaProxyUrl(key, origin) {
  const cosKey = normalizeKey(key)
  const base = String(origin || '').replace(/\/$/, '')
  return `${base}/api/media?key=${encodeURIComponent(cosKey)}`
}

/** 把展示地址 / COS 地址收敛成库内相对路径，避免保存后丢图 */
function toStoragePath(value) {
  const raw = String(value || '').trim()
  if (!raw || raw.indexOf('data:') === 0) return ''
  const mediaKey = raw.match(/[?&]key=([^&]+)/i)
  if (mediaKey) return relativeUrl(decodeURIComponent(mediaKey[1]))
  const lddPath = raw.match(/\/(ldd\/[^\s?#]+)/i)
  if (lddPath) return relativeUrl(lddPath[1])
  if (
    raw.indexOf('/uploads/') === 0 ||
    raw.indexOf('uploads/') === 0 ||
    raw.indexOf('ldd/') === 0
  ) {
    return relativeUrl(raw)
  }
  if (/^https?:\/\//i.test(raw)) return raw.slice(0, 512)
  return ''
}

function resolveDisplayUrl(value, origin) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (raw.indexOf('data:') === 0) return raw
  if (/\/api\/media\?key=/i.test(raw)) {
    if (/^https?:\/\//i.test(raw)) return raw
    const base = String(origin || '').replace(/\/$/, '')
    return `${base}${raw.indexOf('/') === 0 ? raw : `/${raw}`}`
  }
  const storage = toStoragePath(raw)
  if (/^https?:\/\//i.test(storage)) return storage
  if (!storage) return ''
  const key = normalizeKey(storage)
  // 未配置 COS_PUBLIC_BASE 时一律走本服务代理，避免直连桶域名 403/裂图
  if (CDN_HOST) return `${CDN_HOST}/${key}`
  return mediaProxyUrl(key, origin || '')
}

function ensureParent(filePath) {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

function etagOf(buf) {
  return crypto.createHash('md5').update(buf).digest('hex')
}

function readEnvCreds() {
  const SecretId = process.env.TENCENTCLOUD_SECRETID || process.env.COS_SECRET_ID || process.env.QCLOUD_SECRET_ID || ''
  const SecretKey = process.env.TENCENTCLOUD_SECRETKEY || process.env.COS_SECRET_KEY || process.env.QCLOUD_SECRET_KEY || ''
  const SecurityToken = process.env.TENCENTCLOUD_SESSIONTOKEN || process.env.COS_TOKEN || process.env.QCLOUD_TOKEN || ''
  return { SecretId, SecretKey, SecurityToken }
}

function httpJson(url, { method = 'GET', body = null, timeoutMs = 8000 } = {}) {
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
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': payload.length } : {})
        }
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 180)}`))
            return
          }
          try {
            resolve(text ? JSON.parse(text) : {})
          } catch (err) {
            reject(new Error(`JSON 解析失败: ${text.slice(0, 180)}`))
          }
        })
      }
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('开放接口超时'))
    })
    if (payload) req.write(payload)
    req.end()
  })
}

async function fetchWxGetauth() {
  const info = await httpJson(`${WX_OPEN_API_HOST}/_/cos/getauth`)
  if (!info || !info.TmpSecretId || !info.TmpSecretKey) {
    throw new Error(`getauth 无效：${JSON.stringify(info).slice(0, 180)}`)
  }
  return {
    TmpSecretId: info.TmpSecretId,
    TmpSecretKey: info.TmpSecretKey,
    SecurityToken: info.Token || '',
    ExpiredTime: Number(info.ExpiredTime || 0)
  }
}

async function resolveAuth() {
  if (USE_WX_GETAUTH) {
    const now = Math.floor(Date.now() / 1000)
    if (authCache && authCache.ExpiredTime > now + 60) return authCache
    try {
      authCache = await fetchWxGetauth()
      return authCache
    } catch (err) {
      console.warn('[cos] getauth fail:', err.message)
    }
  }
  const env = readEnvCreds()
  if (!env.SecretId || !env.SecretKey) throw new Error('缺少 COS 凭证，请配置开放接口或 COS_SECRET_ID / COS_SECRET_KEY')
  return {
    TmpSecretId: env.SecretId,
    TmpSecretKey: env.SecretKey,
    SecurityToken: env.SecurityToken || '',
    ExpiredTime: Math.floor(Date.now() / 1000) + 3600
  }
}

function createClient() {
  if (!CosSdk) throw new Error('未安装 cos-nodejs-sdk-v5')
  if (!COS_BUCKET) throw new Error('缺少 COS_BUCKET')
  return new CosSdk({
    getAuthorization(_options, callback) {
      resolveAuth()
        .then((auth) => {
          callback({
            TmpSecretId: auth.TmpSecretId,
            TmpSecretKey: auth.TmpSecretKey,
            SecurityToken: auth.SecurityToken || undefined,
            ExpiredTime: auth.ExpiredTime
          })
        })
        .catch((err) => callback(err))
    }
  })
}

async function putLocal(cosKey, buffer, mime) {
  const abs = path.join(UPLOAD_ROOT, cosKey)
  ensureParent(abs)
  fs.writeFileSync(abs, buffer)
  return {
    cosKey,
    path: relativeUrl(cosKey),
    url: relativeUrl(cosKey),
    etag: etagOf(buffer),
    mime,
    bytes: buffer.length,
    mode: 'local'
  }
}

async function putTencent(cosKey, buffer, mime) {
  const cos = createClient()
  return new Promise((resolve, reject) => {
    cos.putObject(
      {
        Bucket: COS_BUCKET,
        Region: COS_REGION,
        Key: cosKey,
        Body: buffer,
        ContentType: mime || 'application/octet-stream'
      },
      (err, data) => {
        if (err) {
          reject(err)
          return
        }
        resolve({
          cosKey,
          path: relativeUrl(cosKey),
          url: publicUrl(cosKey),
          etag: (data && data.ETag) || etagOf(buffer),
          mime,
          bytes: buffer.length,
          mode: 'tencent'
        })
      }
    )
  })
}

async function putObject({ key, buffer, mime = 'application/octet-stream', originalName = '' }) {
  const safeName = String(originalName || 'bin').replace(/[^\w.\-]+/g, '_')
  const cosKey = normalizeKey(key || `misc/${Date.now()}_${safeName}`)
  if (MODE !== 'tencent') return putLocal(cosKey, buffer, mime)
  return putTencent(cosKey, buffer, mime)
}

async function deleteObject(key) {
  const cosKey = normalizeKey(key)
  if (MODE !== 'tencent') {
    const abs = path.join(UPLOAD_ROOT, cosKey)
    if (fs.existsSync(abs)) fs.unlinkSync(abs)
    return { ok: true, cosKey, mode: 'local' }
  }
  const cos = createClient()
  return new Promise((resolve, reject) => {
    cos.deleteObject(
      {
        Bucket: COS_BUCKET,
        Region: COS_REGION,
        Key: cosKey
      },
      (err) => {
        if (err) {
          reject(err)
          return
        }
        resolve({ ok: true, cosKey, mode: 'tencent' })
      }
    )
  })
}

async function getObject(key) {
  const cosKey = normalizeKey(key)
  if (MODE !== 'tencent') {
    const abs = path.join(UPLOAD_ROOT, cosKey)
    if (!fs.existsSync(abs)) {
      const error = new Error('文件不存在')
      error.status = 404
      throw error
    }
    return {
      buffer: fs.readFileSync(abs),
      mime: guessMime(cosKey),
      cosKey
    }
  }
  const cos = createClient()
  return new Promise((resolve, reject) => {
    cos.getObject(
      {
        Bucket: COS_BUCKET,
        Region: COS_REGION,
        Key: cosKey
      },
      (err, data) => {
        if (err) {
          reject(err)
          return
        }
        resolve({
          buffer: data.Body,
          mime: (data.headers && data.headers['content-type']) || guessMime(cosKey),
          cosKey
        })
      }
    )
  })
}

function guessMime(name) {
  const lower = String(name || '').toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  return 'application/octet-stream'
}

function status() {
  const env = readEnvCreds()
  return {
    mode: MODE,
    bucket: COS_BUCKET,
    region: COS_REGION,
    cdnHost: CDN_HOST,
    useWxGetauth: USE_WX_GETAUTH,
    hasSecret: !!(env.SecretId && env.SecretKey),
    sdk: !!CosSdk
  }
}

module.exports = {
  MODE,
  PREFIX,
  normalizeKey,
  relativeUrl,
  publicUrl,
  mediaProxyUrl,
  toStoragePath,
  resolveDisplayUrl,
  putObject,
  deleteObject,
  getObject,
  guessMime,
  status
}
