/**
 * 祝福模板（按前端分类）+ 使用/分享/保存统计。
 */
const crypto = require('crypto')
const db = require('./db')
const cos = require('./cos')

const CATS = ['早安', '晚安', '节日', '生日']
const THEMES = ['dawn', 'sun', 'night', 'rose', 'term', 'fest', 'birth', 'gift']
const ACTIONS = ['use', 'share_friend', 'share_group', 'share_btn', 'save']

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

function parseLines(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8)
  try {
    const arr = JSON.parse(raw || '[]')
    if (Array.isArray(arr)) return arr.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8)
  } catch (_) {}
  return String(raw || '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 8)
}

function mapRow(row, origin = '') {
  if (!row) return null
  return {
    id: row.id,
    cat: CATS.includes(row.cat) ? row.cat : '早安',
    kicker: row.kicker || '',
    title: row.title || '',
    theme: THEMES.includes(row.theme) ? row.theme : 'dawn',
    image: cos.resolveDisplayUrl(row.image, origin),
    imageRaw: row.image || '',
    lines: parseLines(row.lines_json),
    status: row.status === 'off' ? 'off' : 'on',
    useCount: Number(row.use_count) || 0,
    shareFriendCount: Number(row.share_friend_count) || 0,
    shareGroupCount: Number(row.share_group_count) || 0,
    shareBtnCount: Number(row.share_btn_count) || 0,
    saveCount: Number(row.save_count) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

async function ensureSeeded() {
  const rows = await q('SELECT COUNT(1) AS n FROM ldd_blessing_tpl')
  if (Number(rows[0] && rows[0].n) > 0) return
  let docBlessings = []
  try {
    const content = require('./content')
    const doc = await content.readDoc()
    docBlessings = Array.isArray(doc.blessings) ? doc.blessings : []
  } catch (_) {}
  const now = Date.now()
  for (const item of docBlessings) {
    const id = String(item.id || '').trim()
    if (!id) continue
    await q(
      `INSERT IGNORE INTO ldd_blessing_tpl
       (id, cat, kicker, title, theme, image, lines_json, status, use_count, share_friend_count, share_group_count, share_btn_count, save_count, updated_at)
       VALUES (?,?,?,?,?,?,?,?,0,0,0,0,0,?)`,
      [
        id,
        CATS.includes(item.cat) ? item.cat : '节日',
        String(item.kicker || '').slice(0, 40),
        String(item.title || '').slice(0, 40),
        THEMES.includes(item.theme) ? item.theme : 'dawn',
        cos.toStoragePath(item.image || '').slice(0, 512),
        JSON.stringify(parseLines(item.lines)),
        'on',
        now
      ]
    )
  }
}

async function listTemplates(query = {}, origin = '') {
  await ensureSeeded()
  const cat = String(query.cat || '').trim()
  const where = ['1=1']
  const params = []
  if (CATS.includes(cat)) {
    where.push('cat=?')
    params.push(cat)
  }
  if (query.status === 'on' || query.status === 'off') {
    where.push('status=?')
    params.push(query.status)
  }
  const rows = await q(
    `SELECT * FROM ldd_blessing_tpl WHERE ${where.join(' AND ')} ORDER BY FIELD(cat,'早安','晚安','节日','生日'), id ASC`,
    params
  )
  return { list: rows.map((row) => mapRow(row, origin)), cats: CATS }
}

async function catalogBlessings(origin = '') {
  await ensureSeeded()
  const rows = await q(`SELECT * FROM ldd_blessing_tpl WHERE status='on' ORDER BY FIELD(cat,'早安','晚安','节日','生日'), id ASC`)
  return rows.map((row) => {
    const item = mapRow(row, origin)
    return {
      id: item.id,
      cat: item.cat,
      kicker: item.kicker,
      title: item.title,
      theme: item.theme,
      image: item.image,
      lines: item.lines
    }
  })
}

async function saveTemplate(body = {}, origin = '') {
  await ensureSeeded()
  const now = Date.now()
  const id = String(body.id || '').trim() || `bl_${crypto.randomBytes(4).toString('hex')}`
  const title = String(body.title || '').trim().slice(0, 40)
  if (!title) throw fail('请填写标题')
  const cat = CATS.includes(body.cat) ? body.cat : '早安'
  const kicker = String(body.kicker || '').trim().slice(0, 40)
  const theme = THEMES.includes(body.theme) ? body.theme : 'dawn'
  const image = cos.toStoragePath(body.image || body.imageRaw || '').slice(0, 512)
  const lines = parseLines(body.lines)
  if (!lines.length) throw fail('请至少写一句祝福')
  const status = body.status === 'off' ? 'off' : 'on'
  const existing = await q('SELECT id FROM ldd_blessing_tpl WHERE id=? LIMIT 1', [id])
  if (existing[0]) {
    await q(
      `UPDATE ldd_blessing_tpl SET cat=?, kicker=?, title=?, theme=?, image=?, lines_json=?, status=?, updated_at=? WHERE id=?`,
      [cat, kicker, title, theme, image, JSON.stringify(lines), status, now, id]
    )
  } else {
    await q(
      `INSERT INTO ldd_blessing_tpl
       (id, cat, kicker, title, theme, image, lines_json, status, use_count, share_friend_count, share_group_count, share_btn_count, save_count, updated_at)
       VALUES (?,?,?,?,?,?,?,?,0,0,0,0,0,?)`,
      [id, cat, kicker, title, theme, image, JSON.stringify(lines), status, now]
    )
  }
  const rows = await q('SELECT * FROM ldd_blessing_tpl WHERE id=? LIMIT 1', [id])
  return mapRow(rows[0], origin)
}

async function removeTemplate(id) {
  const key = String(id || '').trim()
  if (!key) throw fail('缺少模板 id')
  await q('DELETE FROM ldd_blessing_tpl WHERE id=?', [key])
  return { ok: true }
}

async function track(openid, body = {}) {
  const user = String(openid || '').trim()
  const tplId = String(body.tplId || body.id || '').trim()
  const action = String(body.action || '').trim()
  if (!user) throw fail('缺少用户', 401)
  if (!tplId) throw fail('缺少模板')
  if (!ACTIONS.includes(action)) throw fail('无效行为')
  const tpl = await q('SELECT id FROM ldd_blessing_tpl WHERE id=? LIMIT 1', [tplId])
  if (!tpl[0]) throw fail('模板不存在', 404)
  const id = `be_${crypto.randomBytes(8).toString('hex')}`
  const now = Date.now()
  await q(`INSERT INTO ldd_blessing_event (id, openid, tpl_id, action, created_at) VALUES (?,?,?,?,?)`, [
    id,
    user,
    tplId,
    action,
    now
  ])
  const col =
    action === 'use'
      ? 'use_count'
      : action === 'share_friend'
        ? 'share_friend_count'
        : action === 'share_group'
          ? 'share_group_count'
          : action === 'share_btn'
            ? 'share_btn_count'
            : 'save_count'
  await q(`UPDATE ldd_blessing_tpl SET ${col}=${col}+1, updated_at=? WHERE id=?`, [now, tplId])
  return { ok: true }
}

async function eventsForUser(openid, limit = 50) {
  const rows = await q(
    `SELECT e.*, t.title AS tpl_title, t.cat AS tpl_cat
     FROM ldd_blessing_event e
     LEFT JOIN ldd_blessing_tpl t ON t.id=e.tpl_id
     WHERE e.openid=?
     ORDER BY e.created_at DESC
     LIMIT ?`,
    [String(openid || ''), Math.min(100, Math.max(1, Number(limit) || 50))]
  )
  return rows.map((row) => ({
    id: row.id,
    tplId: row.tpl_id,
    tplTitle: row.tpl_title || row.tpl_id,
    tplCat: row.tpl_cat || '',
    action: row.action,
    createdAt: Number(row.created_at) || 0
  }))
}

module.exports = {
  CATS,
  THEMES,
  ACTIONS,
  listTemplates,
  catalogBlessings,
  saveTemplate,
  removeTemplate,
  track,
  eventsForUser,
  ensureSeeded
}
