/**
 * 文章：后台 CRUD + 小程序/webview 阅读。
 * HTML 渲染对齐星河 html-render：完整文档原样输出，片段包 UTF-8 移动端壳，避免乱码。
 */
const crypto = require('crypto')
const db = require('./db')
const cos = require('./cos')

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

function isFullHtmlDocument(html) {
  const value = String(html || '').trim()
  if (!value) return false
  if (/<!DOCTYPE\s+html/i.test(value) || /<html[\s>]/i.test(value)) return true
  if (/<style[\s>]/i.test(value) && /<\/style>/i.test(value) && value.length > 600) return true
  if (/<head[\s>]/i.test(value) && /<body[\s>]/i.test(value)) return true
  return false
}

function ensureCharsetMeta(html) {
  let page = String(html || '')
  if (!/<meta[^>]+charset=/i.test(page)) {
    if (/<head[^>]*>/i.test(page)) {
      page = page.replace(/<head[^>]*>/i, (m) => `${m}\n  <meta charset="UTF-8" />`)
    } else {
      page = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8" /></head><body>${page}</body></html>`
    }
  }
  return page
}

/** 对齐星河 ensureHtmlDocument：完整页原样，片段加壳 */
function ensureHtmlDocument(html, title = '乐多多') {
  const value = String(html || '').trim()
  const safeTitle = String(title || '乐多多').replace(/</g, '&lt;')
  if (!value) {
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${safeTitle}</title></head><body><p style="padding:24px;color:#6b7280;">暂无内容</p></body></html>`
  }
  if (isFullHtmlDocument(value)) {
    return ensureCharsetMeta(value)
  }
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${safeTitle}</title>
  <style>
    html,body{margin:0;padding:0;background:#F5F6F8;color:#1A1D2E;
      font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;}
    img{max-width:100%;height:auto;display:block;}
    a{color:#E23B32;}
    .ldd-rich-root{padding:16px;box-sizing:border-box;line-height:1.7;font-size:15px;}
    .ldd-rich-root h1{font-size:22px;margin:0 0 12px}
  </style>
</head>
<body><div class="ldd-rich-root">${value}</div></body>
</html>`
}

function mapRow(row, origin = '') {
  if (!row) return null
  return {
    id: row.id,
    title: row.title || '',
    cover: cos.resolveDisplayUrl(row.cover, origin),
    coverRaw: row.cover || '',
    bodyHtml: row.body_html || '',
    externalUrl: row.external_url || '',
    status: row.status === 'off' ? 'off' : 'on',
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

async function listArticles(query = {}, origin = '') {
  const kw = String(query.q || '').trim()
  const status = String(query.status || '').trim()
  const where = ['1=1']
  const params = []
  if (kw) {
    where.push('title LIKE ?')
    params.push(`%${kw}%`)
  }
  if (status === 'on' || status === 'off') {
    where.push('status=?')
    params.push(status)
  }
  const rows = await q(
    `SELECT * FROM cms_article WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 200`,
    params
  )
  return { list: rows.map((row) => mapRow(row, origin)) }
}

async function getArticle(id, origin = '', { publishedOnly = false } = {}) {
  const rows = await q('SELECT * FROM cms_article WHERE id=? LIMIT 1', [String(id || '')])
  const row = rows[0]
  if (!row) throw fail('文章不存在', 404)
  if (publishedOnly && row.status !== 'on') throw fail('文章未发布', 404)
  return mapRow(row, origin)
}

async function saveArticle(body = {}, origin = '') {
  const now = Date.now()
  const id = String(body.id || '').trim() || `a_${crypto.randomBytes(6).toString('hex')}`
  const title = String(body.title || '').trim().slice(0, 120)
  if (!title) throw fail('请填写标题')
  const cover = cos.toStoragePath(body.cover || body.coverRaw || '').slice(0, 512)
  // 原样保存 HTML，禁止二次实体编码
  let bodyHtml = body.bodyHtml != null ? body.bodyHtml : body.body_html
  if (bodyHtml == null) bodyHtml = ''
  bodyHtml = String(bodyHtml)
  // 若前端误把实体编码后的 HTML 存进来，尽量还原一次
  if (/&lt;[a-z!/?]/i.test(bodyHtml) && !/<[a-z!/?]/i.test(bodyHtml.replace(/&lt;/gi, '<'))) {
    bodyHtml = bodyHtml
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
  }
  const externalUrl = String(body.externalUrl || body.external_url || '').trim().slice(0, 512)
  const status = body.status === 'off' ? 'off' : 'on'
  const existing = await q('SELECT id FROM cms_article WHERE id=? LIMIT 1', [id])
  if (existing[0]) {
    await q(
      `UPDATE cms_article SET title=?, cover=?, body_html=?, external_url=?, status=?, updated_at=? WHERE id=?`,
      [title, cover, bodyHtml, externalUrl, status, now, id]
    )
  } else {
    await q(
      `INSERT INTO cms_article (id, title, cover, body_html, external_url, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      [id, title, cover, bodyHtml, externalUrl, status, now, now]
    )
  }
  return getArticle(id, origin)
}

async function removeArticle(id) {
  const key = String(id || '').trim()
  if (!key) throw fail('缺少文章 id')
  await q('DELETE FROM cms_article WHERE id=?', [key])
  return { ok: true }
}

function renderHtmlPage(article) {
  const title = String(article.title || '文章')
  if (article.externalUrl) {
    const href = String(article.externalUrl).replace(/"/g, '&quot;')
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/><meta http-equiv="refresh" content="0;url=${href}" /><title>${title.replace(/</g, '&lt;')}</title></head><body>正在跳转…</body></html>`
  }
  const body = String(article.bodyHtml || '')
  // 完整 H5：原样输出（只补 charset）
  if (isFullHtmlDocument(body)) {
    return ensureCharsetMeta(body)
  }
  const cover = article.cover
    ? `<img src="${String(article.cover).replace(/"/g, '&quot;')}" alt="" style="width:100%;border-radius:12px;margin:0 0 16px" />`
    : ''
  const heading = `<h1>${title.replace(/</g, '&lt;')}</h1>`
  return ensureHtmlDocument(`${heading}${cover}${body}`, title)
}

module.exports = {
  listArticles,
  getArticle,
  saveArticle,
  removeArticle,
  renderHtmlPage,
  ensureHtmlDocument,
  isFullHtmlDocument,
  mapRow
}
