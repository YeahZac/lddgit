/**
 * 文章：后台 CRUD + 小程序/webview 阅读。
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
  const bodyHtml = String(body.bodyHtml != null ? body.bodyHtml : body.body_html || '')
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
  const title = String(article.title || '文章').replace(/</g, '&lt;')
  if (article.externalUrl) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${article.externalUrl}" /><title>${title}</title></head><body>正在跳转…</body></html>`
  }
  const cover = article.cover
    ? `<img src="${String(article.cover).replace(/"/g, '&quot;')}" style="width:100%;border-radius:12px;margin:12px 0" />`
    : ''
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif;background:#f7f7f8;color:#1f2329}
    .wrap{max-width:720px;margin:0 auto;padding:20px 16px 48px}
    h1{font-size:22px;line-height:1.35;margin:8px 0 12px}
    .content{background:#fff;border-radius:14px;padding:16px;line-height:1.7;font-size:15px}
    .content img{max-width:100%}
  </style>
</head>
<body>
  <div class="wrap">
    <h1>${title}</h1>
    ${cover}
    <div class="content">${article.bodyHtml || ''}</div>
  </div>
</body>
</html>`
}

module.exports = {
  listArticles,
  getArticle,
  saveArticle,
  removeArticle,
  renderHtmlPage,
  mapRow
}
