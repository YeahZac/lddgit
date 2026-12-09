const http = require('http')
const db = require('./db')
const logic = require('./logic')

const routes = {
  'GET /api/state': (openid) => logic.state(openid),
  'POST /api/checkin': (openid) => logic.checkin(openid),
  'POST /api/coupons/claim': (openid, body) => logic.claimCoupon(openid, body.id),
  'POST /api/exchange': (openid, body) => logic.exchange(openid, body),
  'POST /api/profile': (openid, body) => logic.saveProfile(openid, body),
  'POST /api/address': (openid, body) => logic.saveAddress(openid, body),
  'POST /api/notes/save': (openid, body) => logic.saveNote(openid, body),
  'POST /api/notes/remove': (openid, body) => logic.removeNote(openid, body.id),
  'POST /api/countdowns/save': (openid, body) => logic.saveCountdown(openid, body),
  'POST /api/countdowns/remove': (openid, body) => logic.removeCountdown(openid, body.id),
  'POST /api/posts/save': (openid, body) => logic.savePost(openid, body),
  'POST /api/posts/like': (openid, body) => logic.toggleLike(openid, body.id),
  'POST /api/posts/remove': (openid, body) => logic.removePost(openid, body.id)
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 262144) {
        reject(new Error('内容太大'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (err) {
        reject(new Error('请求格式不对'))
      }
    })
    req.on('error', reject)
  })
}

const server = http.createServer(async (req, res) => {
  const url = (req.url || '/').split('?')[0]
  if (req.method === 'GET' && (url === '/' || url === '/health')) {
    send(res, 200, { ok: true, service: 'leduo', database: db.isReady() })
    return
  }
  const handler = routes[`${req.method} ${url}`]
  if (!handler) {
    send(res, 404, { ok: false, message: '没有这个接口' })
    return
  }
  const openid = req.headers['x-wx-openid'] || req.headers['x-openid']
  if (!openid) {
    send(res, 401, { ok: false, message: '缺少用户身份' })
    return
  }
  try {
    const body = req.method === 'GET' ? {} : await readBody(req)
    const result = await handler(openid, body)
    send(res, 200, result)
  } catch (err) {
    const status = err.status || 500
    send(res, status, { ok: false, message: status === 503 ? '数据库还没连上' : '服务暂时不可用' })
    console.error(err)
  }
})

const port = Number(process.env.PORT) || 80
server.listen(port, '0.0.0.0', () => {
  console.log('leduo listening on ' + port)
  db.init()
})
