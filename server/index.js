const fs = require('fs')
const path = require('path')
const http = require('http')
const db = require('./db')
const logic = require('./logic')
const content = require('./content')
const rbac = require('./rbac')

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

function bearer(req) {
  const header = req.headers.authorization || ''
  return String(header).startsWith('Bearer ') ? String(header).slice(7).trim() : ''
}

function sendFile(res, filePath, type) {
  res.writeHead(200, { 'Content-Type': type })
  fs.createReadStream(filePath).pipe(res)
}

async function handleConsole(req, res, url) {
  if (req.method === 'GET' && (url === '/admin' || url === '/admin/')) {
    sendFile(res, path.join(__dirname, 'public/admin/index.html'), 'text/html; charset=utf-8')
    return true
  }
  if (req.method === 'GET' && url === '/api/catalog') {
    send(res, 200, { code: 0, data: content.publicDoc(await content.readDoc()) })
    return true
  }
  if (req.method === 'POST' && url === '/api/lottery/draw') {
    const result = await content.draw(await readBody(req))
    if (!result.ok) send(res, 400, { code: 400, msg: result.msg || '抽奖失败' })
    else send(res, 200, { code: 0, data: result })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/login') {
    const body = await readBody(req)
    const result = await rbac.login(body.username, body.password)
    if (!result.ok) send(res, 401, { code: 401, msg: result.msg })
    else send(res, 200, { code: 0, data: { token: result.token, admin: result.admin } })
    return true
  }
  if (!url.startsWith('/api/admin/')) return false
  if (req.method === 'POST' && url === '/api/admin/logout') {
    await rbac.logout(bearer(req))
    send(res, 200, { code: 0, data: { ok: true } })
    return true
  }
  const admin = await rbac.me(bearer(req))
  if (!admin) {
    send(res, 401, { code: 401, msg: '未登录或登录已过期' })
    return true
  }
  rbac.guard(req.method, url, admin)
  if (await handleAccounts(req, res, url, admin)) return true
  if (req.method === 'GET' && url === '/api/admin/catalog') {
    send(res, 200, { code: 0, data: { doc: await content.readDoc() } })
    return true
  }
  if (req.method === 'PUT' && url === '/api/admin/catalog') {
    const result = await content.saveDoc(await readBody(req))
    if (!result.ok) send(res, 400, { code: 400, msg: result.msg || '保存失败' })
    else send(res, 200, { code: 0, data: { doc: result.doc } })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/draws') {
    const limit = new URL(req.url, 'http://local').searchParams.get('limit')
    send(res, 200, { code: 0, data: { list: await content.listDraws(limit) } })
    return true
  }
  return false
}

async function handleAccounts(req, res, url, admin) {
  const sendOk = (data) => send(res, 200, { code: 0, data })
  if (req.method === 'GET' && url === '/api/admin/me') {
    sendOk({ admin, modules: rbac.MODULES })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/modules') {
    sendOk({ modules: rbac.MODULES, bendModules: rbac.BEND_DATA_MODULE_KEYS })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/organizations') {
    sendOk({ list: await rbac.listOrganizations(admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/organizations') {
    sendOk({ organization: await rbac.createOrganization(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/organizations/update') {
    const body = await readBody(req)
    sendOk({ organization: await rbac.updateOrganization(body.id, body, admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/organizations/remove') {
    const body = await readBody(req)
    sendOk(await rbac.deleteOrganization(body.id, admin))
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/roles') {
    sendOk({ list: await rbac.listRoles(admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/roles') {
    sendOk({ role: await rbac.createRole(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/roles/update') {
    const body = await readBody(req)
    sendOk({ role: await rbac.updateRole(body.id, body, admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/roles/remove') {
    const body = await readBody(req)
    sendOk(await rbac.deleteRole(body.id, admin))
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/staff') {
    const kind = new URL(req.url, 'http://local').searchParams.get('kind')
    sendOk({ list: await rbac.listAdmins(admin, kind) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/staff') {
    sendOk({ admin: await rbac.createAdmin(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/staff/update') {
    const body = await readBody(req)
    sendOk({ admin: await rbac.updateAdmin(body.id, body, admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/staff/remove') {
    const body = await readBody(req)
    sendOk(await rbac.deleteAdmin(body.id, admin))
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/password') {
    const result = await rbac.changePassword(admin, await readBody(req))
    sendOk(result)
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/bend-users') {
    sendOk({ list: await rbac.listBendUsers(admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/bend-users') {
    sendOk(await rbac.createBendUser(await readBody(req), admin))
    return true
  }
  return false
}

const server = http.createServer(async (req, res) => {
  let url = (req.url || '/').split('?')[0]
  if (url === '/ldd' || url === '/ldd/') url = '/admin/'
  else if (url.startsWith('/ldd/')) url = url.slice(4)
  if (req.method === 'GET' && (url === '/' || url === '/health')) {
    const dbStatus = db.status()
    send(res, 200, { ok: true, service: 'leduo', database: dbStatus.ready, db: dbStatus })
    return
  }
  try {
    if (await handleConsole(req, res, url)) return
  } catch (err) {
    const status = err.status || 500
    const msg = status >= 500 && status !== 503 ? '服务暂时不可用' : (err.message || '服务暂时不可用')
    send(res, status, { code: status, msg })
    console.error(err)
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
    const msg = status >= 500 && status !== 503 ? '服务暂时不可用' : (err.message || '服务暂时不可用')
    send(res, status, { ok: false, message: msg })
    console.error(err)
  }
})

const port = Number(process.env.PORT) || 80
server.listen(port, '0.0.0.0', () => {
  console.log('leduo listening on ' + port)
  db.init()
})
