/**
 * 物料中心：对齐全民优享 product 主数据（乐豆版，无 channel_listing）。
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

function parseMeta(raw) {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {}
    return obj && typeof obj === 'object' ? obj : {}
  } catch (_) {
    return {}
  }
}

function normalizeKind(raw) {
  const k = String(raw || '').trim().toLowerCase()
  if (k === 'virtual') return 'virtual'
  if (k === 'seed') return 'seed'
  if (k === 'physical' || k === 'gift' || k === 'goods' || !k) return 'physical'
  return 'physical'
}

function mapRow(row, origin = '') {
  if (!row) return null
  const meta = parseMeta(row.meta_json)
  const kind = normalizeKind(row.kind)
  return {
    id: row.id,
    name: row.name || '',
    kind,
    kindLabel: { physical: '实物', virtual: '虚拟', seed: '种子' }[kind] || kind,
    category: row.category || '推荐',
    image: cos.resolveDisplayUrl(row.image, origin),
    imageRaw: row.image || '',
    spec: row.spec || '',
    stock: Number(row.stock) || 0,
    stockAlarm: Number(row.stock_alarm) || 10,
    costCent: Number(row.cost_cent) || 0,
    priceCent: Number(row.price_cent) || 0,
    costYuan: ((Number(row.cost_cent) || 0) / 100).toFixed(2),
    priceYuan: ((Number(row.price_cent) || 0) / 100).toFixed(2),
    points: Number(row.points) || 0,
    status: row.status === 'off' ? 'off' : 'on',
    sortOrder: Number(row.sort_order) || 0,
    meta,
    subtitle: meta.subtitle || '',
    tag: meta.tag || '',
    purchaseUrl: meta.purchaseUrl || '',
    detailHtml: meta.detailHtml || '',
    gallery: Array.isArray(meta.gallery) ? meta.gallery : [],
    updatedAt: Number(row.updated_at) || 0
  }
}

async function listMaterials(query = {}, origin = '') {
  const kw = String(query.q || '').trim()
  const status = String(query.status || '').trim()
  const kind = String(query.kind || '').trim()
  const where = ['1=1']
  const params = []
  if (kw) {
    where.push('(id LIKE ? OR name LIKE ? OR category LIKE ? OR spec LIKE ?)')
    const like = `%${kw}%`
    params.push(like, like, like, like)
  }
  if (status === 'on' || status === 'off') {
    where.push('status=?')
    params.push(status)
  }
  if (kind === 'physical' || kind === 'virtual' || kind === 'seed') {
    if (kind === 'physical') {
      where.push("(IFNULL(kind,'')='' OR kind IN ('physical','gift','goods'))")
    } else {
      where.push('kind=?')
      params.push(kind)
    }
  }
  const rows = await q(
    `SELECT * FROM ldd_material WHERE ${where.join(' AND ')} ORDER BY sort_order ASC, updated_at DESC LIMIT 500`,
    params
  )
  return { list: rows.map((row) => mapRow(row, origin)) }
}

async function picker(query = {}, origin = '') {
  const data = await listMaterials(
    { q: query.q || '', status: 'on', kind: query.kind || '' },
    origin
  )
  const minStock = Number(query.minStock)
  let list = data.list
  if (Number.isFinite(minStock) && minStock > 0) {
    list = list.filter((item) => Number(item.stock) >= minStock)
  }
  return {
    list: list.map((item) => ({
      id: item.id,
      name: item.name,
      image: item.image,
      spec: item.spec,
      stock: item.stock,
      points: item.points,
      category: item.category,
      kind: item.kind,
      kindLabel: item.kindLabel,
      costYuan: item.costYuan,
      priceYuan: item.priceYuan
    }))
  }
}

async function getMaterial(id, origin = '') {
  const rows = await q('SELECT * FROM ldd_material WHERE id=? LIMIT 1', [String(id || '')])
  if (!rows[0]) throw fail('物料不存在', 404)
  return mapRow(rows[0], origin)
}

async function saveMaterial(body = {}, origin = '') {
  const now = Date.now()
  const id = String(body.id || '').trim() || `m_${crypto.randomBytes(5).toString('hex')}`
  const name = String(body.name || '').trim().slice(0, 128)
  if (!name) throw fail('请填写物料名称')
  const existingRows = await q('SELECT * FROM ldd_material WHERE id=? LIMIT 1', [id])
  const existing = existingRows[0]
  const prevMeta = parseMeta(existing && existing.meta_json)
  const nextMeta = Object.assign({}, prevMeta)
  if (body.meta && typeof body.meta === 'object') Object.assign(nextMeta, body.meta)
  if (body.detailHtml != null) nextMeta.detailHtml = String(body.detailHtml)
  if (body.subtitle != null) nextMeta.subtitle = String(body.subtitle || '').trim().slice(0, 120)
  if (body.tag != null) nextMeta.tag = String(body.tag || '').trim().slice(0, 40)
  if (body.purchaseUrl != null || body.purchase_url != null) {
    nextMeta.purchaseUrl = String(body.purchaseUrl || body.purchase_url || '').trim().slice(0, 512)
  }
  if (body.gallery != null) {
    nextMeta.gallery = Array.isArray(body.gallery)
      ? body.gallery.map(String).filter(Boolean)
      : String(body.gallery || '')
          .split(/\n|,/)
          .map((s) => s.trim())
          .filter(Boolean)
  }
  if (Array.isArray(nextMeta.gallery)) {
    nextMeta.gallery = nextMeta.gallery.map((u) => cos.toStoragePath(u)).filter(Boolean)
  }
  const image = cos
    .toStoragePath(body.image != null ? body.image : body.imageRaw || (existing && existing.image) || '')
    .slice(0, 512)
  const kind = normalizeKind(body.kind || (existing && existing.kind) || 'physical')
  const category = String(body.category || (existing && existing.category) || '推荐').trim().slice(0, 64) || '推荐'
  const spec = String(body.spec != null ? body.spec : (existing && existing.spec) || '').trim().slice(0, 120)
  const stock = Math.max(0, Math.round(Number(body.stock != null ? body.stock : existing ? existing.stock : 0) || 0))
  const stockAlarm = Math.max(
    0,
    Math.round(Number(body.stockAlarm != null ? body.stockAlarm : existing ? existing.stock_alarm : 10) || 0)
  )
  let costCent = Math.max(
    0,
    Math.round(Number(body.costCent != null ? body.costCent : existing ? existing.cost_cent : 0) || 0)
  )
  let priceCent = Math.max(
    0,
    Math.round(Number(body.priceCent != null ? body.priceCent : existing ? existing.price_cent : 0) || 0)
  )
  if (body.costYuan != null || body.cost_yuan != null) {
    costCent = Math.max(0, Math.round(Number(body.costYuan != null ? body.costYuan : body.cost_yuan) * 100) || 0)
  }
  if (body.priceYuan != null || body.price_yuan != null) {
    priceCent = Math.max(0, Math.round(Number(body.priceYuan != null ? body.priceYuan : body.price_yuan) * 100) || 0)
  }
  const points = Math.max(0, Math.round(Number(body.points != null ? body.points : existing ? existing.points : 0) || 0))
  const status = (body.status || (existing && existing.status) || 'on') === 'off' ? 'off' : 'on'
  const sortOrder = Math.round(Number(body.sortOrder != null ? body.sortOrder : existing ? existing.sort_order : 0) || 0)
  const metaJson = JSON.stringify(nextMeta)
  if (existing) {
    await q(
      `UPDATE ldd_material SET name=?, kind=?, category=?, image=?, spec=?, stock=?, stock_alarm=?, cost_cent=?, price_cent=?, points=?, status=?, sort_order=?, meta_json=?, updated_at=? WHERE id=?`,
      [name, kind, category, image, spec, stock, stockAlarm, costCent, priceCent, points, status, sortOrder, metaJson, now, id]
    )
  } else {
    await q(
      `INSERT INTO ldd_material
       (id, name, kind, category, image, spec, stock, stock_alarm, cost_cent, price_cent, points, status, sort_order, meta_json, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, name, kind, category, image, spec, stock, stockAlarm, costCent, priceCent, points, status, sortOrder, metaJson, now]
    )
  }
  // 与兑换库存表对齐：有同 id 的 stock 行则同步数量
  try {
    await q('INSERT INTO stock (goods_id, left_count) VALUES (?, ?) ON DUPLICATE KEY UPDATE left_count=VALUES(left_count)', [
      id,
      stock
    ])
  } catch (_) {}
  return getMaterial(id, origin)
}

async function removeMaterial(id) {
  const key = String(id || '').trim()
  if (!key) throw fail('缺少物料 id')
  await q('DELETE FROM ldd_material WHERE id=?', [key])
  return { ok: true }
}

async function sortMaterial(id, direction = 'up') {
  const key = String(id || '').trim()
  if (!key) throw fail('缺少物料 id')
  const rows = await q('SELECT id, sort_order FROM ldd_material ORDER BY sort_order ASC, updated_at DESC LIMIT 500')
  const idx = rows.findIndex((r) => r.id === key)
  if (idx < 0) throw fail('物料不存在', 404)
  const swapWith = direction === 'down' ? idx + 1 : idx - 1
  if (swapWith < 0 || swapWith >= rows.length) return { ok: true, list: (await listMaterials()).list }
  const a = rows[idx]
  const b = rows[swapWith]
  const aOrder = Number(a.sort_order) || idx
  const bOrder = Number(b.sort_order) || swapWith
  await q('UPDATE ldd_material SET sort_order=?, updated_at=? WHERE id=?', [bOrder, Date.now(), a.id])
  await q('UPDATE ldd_material SET sort_order=?, updated_at=? WHERE id=?', [aOrder, Date.now(), b.id])
  return { ok: true }
}

async function syncStockFromMaterial(materialId, leftCount) {
  const id = String(materialId || '').trim()
  if (!id) return
  await q('UPDATE ldd_material SET stock=?, updated_at=? WHERE id=?', [
    Math.max(0, Math.round(Number(leftCount) || 0)),
    Date.now(),
    id
  ])
}

/** 抽奖/兑换：物料是否仍可发货（对齐全民优享 product.stock） */
async function stockOk(materialId) {
  const id = String(materialId || '').trim()
  if (!id) return true
  const rows = await q('SELECT stock, status FROM ldd_material WHERE id=? LIMIT 1', [id])
  if (!rows[0]) return false
  if (rows[0].status === 'off') return false
  return Number(rows[0].stock) > 0
}

/** 扣减物料库存；成功返回剩余库存，失败返回 -1 */
async function consumeStock(materialId, qty = 1) {
  const id = String(materialId || '').trim()
  const n = Math.max(1, Math.round(Number(qty) || 1))
  if (!id) return 0
  const result = await q(
    "UPDATE ldd_material SET stock = stock - ?, updated_at=? WHERE id=? AND status!='off' AND stock >= ?",
    [n, Date.now(), id, n]
  )
  const affected = Number(result && result.affectedRows) || 0
  if (!affected) return -1
  const rows = await q('SELECT stock FROM ldd_material WHERE id=? LIMIT 1', [id])
  return Number(rows[0] && rows[0].stock) || 0
}

module.exports = {
  listMaterials,
  picker,
  getMaterial,
  saveMaterial,
  removeMaterial,
  sortMaterial,
  syncStockFromMaterial,
  stockOk,
  consumeStock,
  mapRow,
  normalizeKind
}
