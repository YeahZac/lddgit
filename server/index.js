const fs = require('fs')
const path = require('path')
const http = require('http')
const db = require('./db')
const logic = require('./logic')
const content = require('./content')
const rbac = require('./rbac')
const cos = require('./cos')
const users = require('./users')
const bendCoupons = require('./bendCoupons')
const overview = require('./overview')
const articles = require('./articles')
const materials = require('./materials')
const blessings = require('./blessings')
const wxCoupons = require('./wxCoupons')
const wxpay = require('./wxpay')
const orgWallet = require('./orgWallet')
const auth = require('./auth')

const routes = {
  'GET /api/state': (openid, body, ctx) => logic.state(openid, body, ctx),
  'POST /api/checkin': (openid) => logic.checkin(openid),
  'POST /api/coupons/claim': (openid, body) => logic.claimCoupon(openid, body.id),
  'POST /api/exchange': (openid, body) => logic.exchange(openid, body),
  'POST /api/profile': (openid, body, ctx) => logic.saveProfile(openid, body, ctx),
  'POST /api/address': (openid, body) => logic.saveAddress(openid, body),
  'POST /api/notes/save': (openid, body) => logic.saveNote(openid, body),
  'POST /api/notes/remove': (openid, body) => logic.removeNote(openid, body.id),
  'POST /api/countdowns/save': (openid, body) => logic.saveCountdown(openid, body),
  'POST /api/countdowns/remove': (openid, body) => logic.removeCountdown(openid, body.id),
  'POST /api/posts/save': (openid, body) => logic.savePost(openid, body),
  'POST /api/posts/like': (openid, body) => logic.toggleLike(openid, body.id),
  'POST /api/posts/remove': (openid, body) => logic.removePost(openid, body.id),
  'POST /api/channel/bind': (openid, body) => users.bindChannel(openid, body),
  'GET /api/bend-coupons/mine': (openid) => bendCoupons.myClaims(openid),
  'POST /api/bend-coupons/claim': (openid, body) => bendCoupons.claimCoupon(openid, body.id || body.couponId),
  'POST /api/bless/track': (openid, body) => blessings.track(openid, body),
  'GET /api/wx-coupons/today': (openid) => wxCoupons.todayOffer(openid),
  'POST /api/wx-coupons/prepare': (openid, body) => wxCoupons.prepareClaim(openid, body),
  'POST /api/wx-coupons/confirm': (openid, body) => wxCoupons.confirmClaim(openid, body),
  'GET /api/wx-coupons/mine': (openid) => wxCoupons.myReceives(openid),
  'GET /api/wx-coupons/available-merchants': (openid, _body, ctx) =>
    wxCoupons.listAvailableCompanies(ctx && ctx.query ? ctx.query : {}),
  'POST /api/pay/jsapi': async (openid, body) => ({
    code: 0,
    data: await wxCoupons.prepareStallJsapiPay(openid, body)
  }),
  'POST /api/steps/prepare': (openid, body) => logic.prepareStepsSession(openid, body),
  'POST /api/steps/sync': (openid, body, ctx) => logic.syncSteps(openid, body, ctx),
  'POST /api/steps/claim': (openid, body, ctx) => logic.claimSteps(openid, body, ctx)
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function readBody(req, limit = 262144) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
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

function requestOrigin(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'ldd.linyio.com'
  const proto = req.headers['x-forwarded-proto'] || 'https'
  return `${proto}://${host}`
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
  // /admin 无尾斜杠时相对资源会解析成 /admin.css（404），强制跳到 /admin/
  if (req.method === 'GET' && url === '/admin') {
    res.writeHead(302, { Location: '/admin/' })
    res.end()
    return true
  }
  if (req.method === 'GET' && (url === '/privacy' || url === '/privacy.html' || url === '/privacy/')) {
    sendFile(res, path.join(__dirname, 'public/privacy.html'), 'text/html; charset=utf-8')
    return true
  }
  if (req.method === 'GET' && url === '/admin/') {
    sendFile(res, path.join(__dirname, 'public/admin/index.html'), 'text/html; charset=utf-8')
    return true
  }
  if (req.method === 'GET' && url === '/admin/admin.css') {
    sendFile(res, path.join(__dirname, 'public/admin/admin.css'), 'text/css; charset=utf-8')
    return true
  }
  if (req.method === 'GET' && url === '/admin/app.js') {
    sendFile(res, path.join(__dirname, 'public/admin/app.js'), 'application/javascript; charset=utf-8')
    return true
  }
  if (req.method === 'GET' && url === '/admin/rich-editor.js') {
    sendFile(res, path.join(__dirname, 'public/admin/rich-editor.js'), 'application/javascript; charset=utf-8')
    return true
  }
  if (req.method === 'GET' && url === '/admin/brand-logo.png') {
    sendFile(res, path.join(__dirname, 'public/admin/brand-logo.png'), 'image/png')
    return true
  }
  if (req.method === 'GET' && url === '/admin/assets/haichuan-wxpay-qr.jpg') {
    sendFile(res, path.join(__dirname, 'public/admin/assets/haichuan-wxpay-qr.jpg'), 'image/jpeg')
    return true
  }
  if (req.method === 'GET' && url === '/api/catalog') {
    send(res, 200, { code: 0, data: await content.publicDoc(await content.readDoc(), requestOrigin(req)) })
    return true
  }
  if (req.method === 'GET' && url.startsWith('/api/articles/')) {
    const id = decodeURIComponent(url.slice('/api/articles/'.length).split('/')[0] || '')
    send(res, 200, { code: 0, data: await articles.getArticle(id, requestOrigin(req), { publishedOnly: true }) })
    return true
  }
  if (req.method === 'GET' && url.startsWith('/article/')) {
    const id = decodeURIComponent(url.slice('/article/'.length).split('/')[0] || '')
    const article = await articles.getArticle(id, requestOrigin(req), { publishedOnly: true })
    const html = articles.renderHtmlPage(article)
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(html)
    return true
  }
  if (req.method === 'GET' && url.startsWith('/api/public/bend-coupons/')) {
    const id = decodeURIComponent(url.slice('/api/public/bend-coupons/'.length).split('/')[0] || '')
    send(res, 200, { code: 0, data: await bendCoupons.publicCoupon(id, requestOrigin(req)) })
    return true
  }
  if (req.method === 'GET' && url === '/api/public/wx-coupons') {
    send(res, 200, { code: 0, data: await wxCoupons.publicOfferList() })
    return true
  }
  if (req.method === 'GET' && url.startsWith('/api/public/stall-pay')) {
    const u = new URL(req.url, 'http://localhost')
    const mchid = u.searchParams.get('mchid') || u.searchParams.get('m') || ''
    send(res, 200, { code: 0, data: await wxCoupons.publicStallPayInfo(mchid, requestOrigin(req)) })
    return true
  }
  // 方形收款码落地页：生成正式 URL Scheme / URL Link 再唤起小程序（禁止手写无效 weixin://path）
  if (req.method === 'GET' && (url === '/r/stall-pay' || url.startsWith('/r/stall-pay?'))) {
    const u = new URL(req.url, 'http://localhost')
    const mchid = String(u.searchParams.get('m') || u.searchParams.get('mchid') || '').trim()
    const rawEnv = String(u.searchParams.get('env') || 'release').trim().toLowerCase()
    const env = ['release', 'trial', 'develop'].includes(rawEnv) ? rawEnv : 'release'
    const pagePath = 'pages/stall-pay/stall-pay'
    const pageQuery = mchid ? `m=${mchid}` : ''
    let openHref = ''
    let openErr = ''
    if (mchid) {
      try {
        const wxcode = require('./wxcode')
        try {
          openHref = await wxcode.generateScheme({
            path: pagePath,
            query: pageQuery,
            envVersion: env
          })
        } catch (schemeErr) {
          try {
            openHref = await wxcode.generateUrlLink({
              path: pagePath,
              query: pageQuery,
              envVersion: env
            })
          } catch (linkErr) {
            const raw =
              ((schemeErr && schemeErr.message) || 'Scheme 失败') +
              '；' +
              ((linkErr && linkErr.message) || 'URL Link 失败')
            if (/85079|no online release/i.test(raw)) {
              openErr =
                '小程序还没有正式版（微信错误 85079），无法用网页跳转打开。请到后台重新生成收款海报（会改用小程序码，微信扫码可直达），或先在微信公众平台发布一版小程序。'
            } else {
              openErr = raw
            }
          }
        }
      } catch (e) {
        openErr = (e && e.message) || '无法唤起小程序'
      }
    } else {
      openErr = '收款码无效：缺少商户号'
    }

    const envHint =
      env === 'trial'
        ? '当前指向体验版：扫码微信号须在小程序「体验成员」名单中。'
        : env === 'develop'
          ? '当前指向开发版：仅开发者可打开。'
          : '当前指向正式版：须已发布包含付款页的线上版本。'

    const safeHref = String(openHref || '').replace(/"/g, '&quot;')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>打开乐多多付款</title>
<style>body{font-family:-apple-system,sans-serif;background:#07C160;color:#fff;margin:0;padding:48px 24px;text-align:center}
h1{font-size:22px;font-weight:600}p{opacity:.9;line-height:1.6;font-size:14px}.btn{display:inline-block;margin-top:24px;padding:12px 28px;background:#fff;color:#07C160;border-radius:8px;text-decoration:none;font-weight:600}
.err{margin-top:16px;padding:12px;background:rgba(0,0,0,.12);border-radius:8px;font-size:13px;text-align:left;word-break:break-all}</style>
</head><body>
<h1>推荐使用微信支付</h1>
<p id="tip">请使用微信扫一扫打开本链接。<br/>若已在微信内打开，请点击下方进入付款。</p>
<p style="opacity:.75;font-size:12px">${envHint}</p>
${
  openHref
    ? `<a class="btn" id="openBtn" href="${safeHref}">打开付款页</a>`
    : `<p class="err">${String(openErr || '暂时无法打开付款页').replace(/</g, '&lt;')}</p>`
}
<script>
(function(){
  var href=${JSON.stringify(openHref || '')};
  if(!href) return;
  var ua=navigator.userAgent||'';
  if(/MicroMessenger/i.test(ua)){
    setTimeout(function(){ location.href = href; }, 80);
  }
})();
</script>
</body></html>`
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(html)
    return true
  }
  if (req.method === 'GET' && url === '/api/media') {
    const key = new URL(req.url, 'http://local').searchParams.get('key')
    const file = await cos.getObject(key)
    res.writeHead(200, {
      'Content-Type': file.mime,
      'Cache-Control': 'public, max-age=86400'
    })
    res.end(file.buffer)
    return true
  }
  if (req.method === 'GET' && url.startsWith('/api/lottery/rules')) {
    const u = new URL(req.url, 'http://localhost')
    const result = await content.lotteryRules({
      clientId: u.searchParams.get('clientId') || u.searchParams.get('client_id') || ''
    })
    send(res, 200, { code: 0, data: result })
    return true
  }
  if (req.method === 'POST' && url === '/api/lottery/draw') {
    const body = await readBody(req)
    let openid = String(body.openid || '').trim()
    if (!openid) {
      try {
        const identity = await auth.resolveOpenid(req)
        if (identity && identity.openid) openid = identity.openid
      } catch (_) {}
    }
    const result = await content.draw({
      clientId: body.clientId || body.client_id,
      actionId: body.actionId || body.action_id,
      openid
    })
    if (!result.ok) send(res, 400, { code: 400, msg: result.msg || '抽奖失败' })
    else send(res, 200, { code: 0, data: result })
    return true
  }
  if (req.method === 'POST' && url === '/api/auth/login') {
    const body = await readBody(req)
    const origin = requestOrigin(req)
    try {
      let result
      const devBypass = !!(body.devBypass || body.dev_bypass)
      if (body.code) result = await auth.loginWithCode(body.code, origin, { devBypass })
      else if (req.headers['x-wx-openid']) result = await auth.loginWithOpenid(req.headers['x-wx-openid'], origin)
      else {
        send(res, 400, { ok: false, message: '请先 wx.login 获取 code' })
        return true
      }
      send(res, 200, { ok: true, ...result })
    } catch (err) {
      send(res, err.status || 500, { ok: false, message: err.message || '登录失败' })
    }
    return true
  }
  if (req.method === 'POST' && url === '/api/auth/phone') {
    try {
      const identity = await auth.resolveOpenid(req)
      const body = await readBody(req)
      const result = await auth.bindPhone(identity.openid, body.code || body.phoneCode)
      send(res, 200, result)
    } catch (err) {
      send(res, err.status || 500, { ok: false, message: err.message || '绑定手机号失败' })
    }
    return true
  }
  if (req.method === 'POST' && url === '/api/auth/phone-login') {
    try {
      const body = await readBody(req)
      const result = await auth.loginWithPhone(
        {
          loginCode: body.loginCode || body.code || body.js_code,
          phoneCode: body.phoneCode || body.phone_code
        },
        requestOrigin(req)
      )
      send(res, 200, result)
    } catch (err) {
      send(res, err.status || 500, { ok: false, message: err.message || '手机号登录失败' })
    }
    return true
  }
  if (req.method === 'POST' && url === '/api/auth/logout') {
    await auth.logout(auth.bearer(req))
    send(res, 200, { ok: true })
    return true
  }
  if (req.method === 'POST' && url === '/api/upload') {
    try {
      const identity = await auth.resolveOpenid(req)
      const body = await readBody(req, 6 * 1024 * 1024)
      const folder = String(body.folder || 'avatars').replace(/[^a-z0-9_\-]/gi, '') || 'avatars'
      const filename = String(body.filename || 'image.jpg')
      const mime = String(body.mime || cos.guessMime(filename))
      if (!String(mime).startsWith('image/')) {
        send(res, 400, { ok: false, message: '只能上传图片' })
        return true
      }
      const raw = String(body.data || '')
      const base64 = raw.replace(/^data:[^;]+;base64,/, '')
      if (!base64) {
        send(res, 400, { ok: false, message: '没有图片数据' })
        return true
      }
      const buffer = Buffer.from(base64, 'base64')
      if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
        send(res, 400, { ok: false, message: '图片过大或为空' })
        return true
      }
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'jpg'
      const safe = `${identity.openid.slice(-8)}_${Date.now()}`
      const key = `${folder}/${safe}.${ext}`
      const put = await cos.putObject({ key, buffer, mime, originalName: `${safe}.${ext}` })
      const fileUrl = cos.resolveDisplayUrl(put.path, requestOrigin(req))
      send(res, 200, {
        ok: true,
        data: { path: put.path, key: put.cosKey, url: fileUrl, bytes: put.bytes }
      })
    } catch (err) {
      send(res, err.status || 500, { ok: false, message: err.message || '上传失败' })
    }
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
    // 后台列表用相对路径，由前端 displayImage 转成 /api/media，避免保存后换成不可用的桶直链
    send(res, 200, { code: 0, data: { doc: await content.readDoc(), cos: cos.status() } })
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
  if (req.method === 'POST' && url === '/api/admin/upload') {
    const canUpload =
      admin.isSuper ||
      admin.isOpsOrg ||
      (admin.permissions || []).includes('wxWallet') ||
      (admin.permissions || []).includes('wxBoard') ||
      (admin.permissions || []).includes('wxActs') ||
      (admin.permissions || []).includes('bendUsers')
    if (!canUpload) {
      send(res, 403, { code: 403, msg: '无权限上传' })
      return true
    }
    const body = await readBody(req, 6 * 1024 * 1024)
    const folder = String(body.folder || 'misc').replace(/[^a-z0-9_\-]/gi, '') || 'misc'
    const filename = String(body.filename || 'image.jpg')
    const mime = String(body.mime || cos.guessMime(filename))
    if (!String(mime).startsWith('image/')) {
      send(res, 400, { code: 400, msg: '只能上传图片' })
      return true
    }
    const raw = String(body.data || '')
    const base64 = raw.replace(/^data:[^;]+;base64,/, '')
    if (!base64) {
      send(res, 400, { code: 400, msg: '没有图片数据' })
      return true
    }
    const buffer = Buffer.from(base64, 'base64')
    if (!buffer.length) {
      send(res, 400, { code: 400, msg: '图片是空的' })
      return true
    }
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'jpg'
    const safe = filename.replace(/\.[^.]+$/, '').replace(/[^\w.\-]+/g, '_') || 'image'
    const key = `${folder}/${Date.now()}_${safe}.${ext}`
    const put = await cos.putObject({ key, buffer, mime, originalName: `${safe}.${ext}` })
    const url = cos.resolveDisplayUrl(put.path, requestOrigin(req))
    send(res, 200, {
      code: 0,
      data: {
        path: put.path,
        key: put.cosKey,
        url,
        bytes: put.bytes,
        mode: put.mode
      }
    })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/media/remove') {
    if (!admin.isSuper && !admin.isOpsOrg) {
      send(res, 403, { code: 403, msg: '公司账号不能删除全站图片' })
      return true
    }
    const body = await readBody(req)
    const key = body.key || body.path || ''
    if (!key) {
      send(res, 400, { code: 400, msg: '缺少图片路径' })
      return true
    }
    await cos.deleteObject(key)
    send(res, 200, { code: 0, data: { ok: true } })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/overview') {
    send(res, 200, { code: 0, data: await overview.overview(admin) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/users') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await users.listUsers(admin, query, requestOrigin(req)) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/users/update') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: { user: await users.updateUser(admin, body.openid, body) } })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/users/detail') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await users.userDetail(admin, query.openid, requestOrigin(req)) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/articles') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await articles.listArticles(query, requestOrigin(req)) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/articles') {
    // 文章 HTML 可能较大（完整 H5）
    send(res, 200, {
      code: 0,
      data: { article: await articles.saveArticle(await readBody(req, 2 * 1024 * 1024), requestOrigin(req)) }
    })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/articles/remove') {
    send(res, 200, { code: 0, data: await articles.removeArticle((await readBody(req)).id) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/materials') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await materials.listMaterials(query, requestOrigin(req)) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/materials/picker') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await materials.picker(query, requestOrigin(req)) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/materials') {
    send(res, 200, { code: 0, data: { material: await materials.saveMaterial(await readBody(req), requestOrigin(req)) } })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/materials/sort') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: await materials.sortMaterial(body.id, body.direction || body.dir || 'up') })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/materials/remove') {
    send(res, 200, { code: 0, data: await materials.removeMaterial((await readBody(req)).id) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/blessings') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await blessings.listTemplates(query, requestOrigin(req)) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/blessings') {
    send(res, 200, { code: 0, data: { item: await blessings.saveTemplate(await readBody(req), requestOrigin(req)) } })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/blessings/remove') {
    send(res, 200, { code: 0, data: await blessings.removeTemplate((await readBody(req)).id) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/bend-coupons') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await bendCoupons.listCoupons(admin, query, requestOrigin(req)) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/bend-coupons') {
    send(res, 200, { code: 0, data: { coupon: await bendCoupons.createCoupon(admin, await readBody(req), requestOrigin(req)) } })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/bend-coupons/update') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: { coupon: await bendCoupons.updateCoupon(admin, body.id, body, requestOrigin(req)) } })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/bend-coupons/remove') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: await bendCoupons.removeCoupon(admin, body.id) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/bend-coupons/qrcode') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: await bendCoupons.makeCouponQr(admin, body.id, requestOrigin(req)) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/org-qrcode') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: await bendCoupons.makeOrgQr(admin, body.organizationId || body.id, requestOrigin(req)) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/wx-coupons/dashboard') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await wxCoupons.dashboard(query, admin) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/wx-coupons/activities') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await wxCoupons.listActivities(query, admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/activities') {
    send(res, 200, { code: 0, data: { activity: await wxCoupons.saveActivity(await readBody(req), admin) } })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/activities/remove') {
    send(res, 200, { code: 0, data: await wxCoupons.removeActivity((await readBody(req)).id, admin) })
    return true
  }
  if (req.method === 'GET' && (url === '/api/admin/bend-merchants' || url === '/api/admin/wx-coupons/merchants')) {
    send(res, 200, { code: 0, data: await wxCoupons.listMerchants(admin) })
    return true
  }
  if (req.method === 'POST' && (url === '/api/admin/bend-merchants' || url === '/api/admin/wx-coupons/merchants')) {
    send(res, 200, { code: 0, data: { merchant: await wxCoupons.saveMerchant(await readBody(req), admin) } })
    return true
  }
  if (req.method === 'POST' && (url === '/api/admin/bend-merchants/bulk' || url === '/api/admin/wx-coupons/merchants/bulk')) {
    send(res, 200, { code: 0, data: await wxCoupons.saveMerchantsBulk(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && (url === '/api/admin/bend-merchants/remove' || url === '/api/admin/wx-coupons/merchants/remove')) {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: await wxCoupons.removeMerchant(body.mchid || body.subMchid || body.sub_mchid, admin) })
    return true
  }
  if (req.method === 'POST' && (url === '/api/admin/bend-merchants/pay-qrcode' || url === '/api/admin/wx-coupons/merchants/pay-qrcode')) {
    const body = await readBody(req)
    send(res, 200, {
      code: 0,
      data: await wxCoupons.makeMerchantPayQr(admin, body, requestOrigin(req))
    })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/reconcile') {
    send(res, 200, { code: 0, data: await wxCoupons.reconcile(await readBody(req, 4 * 1024 * 1024)) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/wx-coupons/wx-status') {
    send(res, 200, { code: 0, data: await wxCoupons.marketingRemoteStatus() })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/callback') {
    send(res, 200, { code: 0, data: await wxCoupons.setMarketingCallback() })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/create-today') {
    send(res, 200, { code: 0, data: await wxCoupons.createTodayStocks(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/create-stock') {
    send(res, 200, { code: 0, data: await wxCoupons.createStock(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/create-stocks') {
    send(res, 200, { code: 0, data: await wxCoupons.createStocks(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/activate') {
    const body = await readBody(req)
    send(res, 200, {
      code: 0,
      data: await wxCoupons.activateActivity(body.id || body.activityId, admin)
    })
    return true
  }
  if (req.method === 'GET' && url.startsWith('/api/admin/wx-coupons/diagnose')) {
    const u = new URL(req.url, 'http://localhost')
    const id = u.searchParams.get('id') || u.searchParams.get('activityId') || ''
    send(res, 200, { code: 0, data: await wxCoupons.diagnoseRedeem(id) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/activity-qrcode') {
    const body = await readBody(req)
    send(res, 200, {
      code: 0,
      data: await wxCoupons.makeActivityQr(admin, body.id || body.activityId, requestOrigin(req))
    })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/refresh-stat') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: await wxCoupons.refreshDailyStat(body.date) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wx-coupons/release-remain') {
    const body = await readBody(req)
    send(res, 200, { code: 0, data: await wxCoupons.releaseActivityRemain(body.id || body.activityId, admin) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/wallet') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await orgWallet.getWallet(admin, query) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/wallet/ledgers') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await orgWallet.listLedgers(admin, query) })
    return true
  }
  if (req.method === 'GET' && url === '/api/admin/wallet/recharges') {
    const query = Object.fromEntries(new URL(req.url, 'http://local').searchParams.entries())
    send(res, 200, { code: 0, data: await orgWallet.listRecharges(admin, query) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wallet/recharges') {
    send(res, 200, { code: 0, data: await orgWallet.applyRecharge(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wallet/recharges/sync') {
    send(res, 200, { code: 0, data: await orgWallet.syncRecharge(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wallet/recharges/confirm') {
    send(res, 200, { code: 0, data: await orgWallet.confirmRecharge(await readBody(req), admin) })
    return true
  }
  if (req.method === 'POST' && url === '/api/admin/wallet/recharges/reject') {
    send(res, 200, { code: 0, data: await orgWallet.rejectRecharge(await readBody(req), admin) })
    return true
  }
  return false
}

async function handleAccounts(req, res, url, admin) {
  const sendOk = (data) => send(res, 200, { code: 0, data })
  if (req.method === 'GET' && url === '/api/admin/me') {
    sendOk({ admin, modules: rbac.MODULES, bendModules: rbac.BEND_DATA_MODULE_KEYS })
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
    send(res, 200, {
      ok: true,
      service: 'leduo',
      database: dbStatus.ready,
      db: dbStatus,
      cos: cos.status(),
      wxpay: wxpay.status()
    })
    return
  }
  if (req.method === 'POST' && (url === '/api/wxpay/notify' || url === '/api/wx-coupons/notify')) {
    try {
      const body = await readBody(req, 1024 * 1024)
      const result = await wxCoupons.handlePayNotify(body, req.headers || {})
      send(res, 200, { code: 'SUCCESS', message: '成功', data: result })
    } catch (err) {
      console.error(err)
      const status = err.status || 500
      send(res, status >= 400 && status < 600 ? status : 500, {
        code: 'FAIL',
        message: err.message || '处理失败'
      })
    }
    return
  }
  if (req.method === 'POST' && url === '/api/wxpay/pay-notify') {
    try {
      await readBody(req, 1024 * 1024)
      send(res, 200, wxpay.acknowledgePayNotify())
    } catch (err) {
      console.error(err)
      send(res, 500, { code: 'FAIL', message: err.message || '处理失败' })
    }
    return
  }
  try {
    if (await handleConsole(req, res, url)) return
  } catch (err) {
    const status = err.status || 500
    const detail = String(err.sqlMessage || err.message || '').slice(0, 180)
    const msg =
      status === 503
        ? detail || '数据库还没连上'
        : status >= 500
          ? detail || '服务暂时不可用'
          : detail || '请求失败'
    send(res, status, { code: status, msg })
    console.error(err)
    return
  }
  const handler = routes[`${req.method} ${url}`]
  if (!handler) {
    send(res, 404, { ok: false, message: '没有这个接口' })
    return
  }
  // 核心写操作：必须已绑定手机号（领券/签到/兑换/步数兑豆等）
  const NEED_PHONE = new Set([
    'POST /api/checkin',
    'POST /api/coupons/claim',
    'POST /api/exchange',
    'POST /api/wx-coupons/prepare',
    'POST /api/wx-coupons/confirm',
    'POST /api/steps/prepare',
    'POST /api/steps/sync',
    'POST /api/steps/claim',
    'POST /api/bend-coupons/claim',
    'POST /api/notes/save',
    'POST /api/notes/remove'
  ])
  try {
    const identity = await auth.resolveOpenid(req)
    if (NEED_PHONE.has(`${req.method} ${url}`)) {
      await auth.assertHasPhone(identity.openid)
    }
    const body = req.method === 'GET' ? {} : await readBody(req)
    const query = Object.fromEntries(new URL(req.url || '/', 'http://local').searchParams.entries())
    const ctx = { origin: requestOrigin(req), via: identity.via, query }
    const result = await handler(identity.openid, body, ctx)
    send(res, 200, result)
  } catch (err) {
    const status = err.status || 500
    const msg = status >= 500 && status !== 503 ? '服务暂时不可用' : (err.message || '服务暂时不可用')
    send(res, status, { ok: false, message: msg, code: status === 403 ? 'NEED_PHONE' : undefined })
    console.error(err)
  }
})

const port = Number(process.env.PORT) || 80
server.listen(port, '0.0.0.0', () => {
  console.log('leduo listening on ' + port)
  db.init()
})
