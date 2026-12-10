const http = require('http')
const https = require('https')
const { URL } = require('url')

const UPSTREAM = process.env.QMYX_UPSTREAM || 'https://yx.linyio.com'
const PREFIXES = ['/qmyx', '/api/traffic', '/uploads', '/gala-admin', '/gala-screen']

function shouldProxy(pathname) {
  return PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

function rewriteLocation(location) {
  if (!location) return location
  try {
    const target = new URL(location, UPSTREAM)
    const upstream = new URL(UPSTREAM)
    if (target.host === upstream.host) return `${target.pathname}${target.search}`
  } catch (_) {}
  return location
}

function proxy(req, res) {
  const upstream = new URL(UPSTREAM)
  const lib = upstream.protocol === 'https:' ? https : http
  const headers = Object.assign({}, req.headers, { host: upstream.host })
  delete headers.connection
  delete headers['transfer-encoding']
  const proxyReq = lib.request(
    {
      protocol: upstream.protocol,
      hostname: upstream.hostname,
      port: upstream.port || (upstream.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: req.url,
      headers,
      timeout: 60000
    },
    (proxyRes) => {
      const out = Object.assign({}, proxyRes.headers)
      if (out.location) out.location = rewriteLocation(out.location)
      delete out['content-disposition']
      res.writeHead(proxyRes.statusCode || 502, out)
      proxyRes.pipe(res)
    }
  )
  proxyReq.on('timeout', () => proxyReq.destroy(new Error('upstream timeout')))
  proxyReq.on('error', () => {
    if (res.headersSent) return
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: false, message: '全民优享服务暂时不可用' }))
  })
  req.pipe(proxyReq)
}

module.exports = { shouldProxy, proxy }
