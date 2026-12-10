/**
 * 微信支付代金券双链路：
 * - 发券：概率抽档 → 插件签名参数 → 官方弹窗 → 记领取流水
 * - 核销：支付回调 promotion_detail → 幂等落库（补贴用 other_contribute）
 * 微信批次是真值源；本模块不做过期/额度裁决，只做配置映射 + 看板 + 熔断展示。
 */
const crypto = require('crypto')
const db = require('./db')
const wxpay = require('./wxpay')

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

function parseJson(raw, fallback) {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw || 'null') : raw
    return obj == null ? fallback : obj
  } catch (_) {
    return fallback
  }
}

function parseStallList(raw) {
  if (Array.isArray(raw)) return raw.map(String).map((s) => s.trim()).filter(Boolean)
  const fromJson = parseJson(raw, null)
  if (Array.isArray(fromJson)) return fromJson.map(String).map((s) => s.trim()).filter(Boolean)
  return String(raw || '')
    .split(/[\n,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function todayYmd(ts = Date.now()) {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function dayBounds(ts = Date.now()) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  const start = d.getTime()
  return { start, end: start + 24 * 60 * 60 * 1000 - 1, ymd: todayYmd(start) }
}

function hmToMinutes(hm) {
  const m = String(hm || '00:00').match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return 0
  return Number(m[1]) * 60 + Number(m[2])
}

function inOpenWindow(act, ts = Date.now()) {
  const d = new Date(ts)
  const nowMin = d.getHours() * 60 + d.getMinutes()
  const begin = hmToMinutes(act.openBeginHm)
  const end = hmToMinutes(act.openEndHm)
  if (begin <= end) return nowMin >= begin && nowMin <= end
  return nowMin >= begin || nowMin <= end
}

function mapActivity(row) {
  if (!row) return null
  const meta = parseJson(row.meta_json, {})
  return {
    id: row.id,
    name: row.name || '',
    stockId: row.stock_id || '',
    faceAmount: Number(row.face_amount) || 0,
    faceYuan: (Number(row.face_amount) || 0) / 100,
    threshold: Number(row.threshold) || 0,
    thresholdYuan: (Number(row.threshold) || 0) / 100,
    probabilityWeight: Number(row.probability_weight) || 0,
    availableBeginTime: Number(row.available_begin_time) || 0,
    availableEndTime: Number(row.available_end_time) || 0,
    openBeginHm: row.open_begin_hm || '00:00',
    openEndHm: row.open_end_hm || '23:59',
    maxCoupons: Number(row.max_coupons) || 0,
    maxAmount: Number(row.max_amount) || 0,
    maxAmountByDay: Number(row.max_amount_by_day) || 0,
    perUserLimit: Number(row.per_user_limit) || 1,
    budgetFuseCent: Number(row.budget_fuse_cent) || 0,
    stallMchids: parseStallList(row.stall_mchids),
    displayTitle: row.display_title || '',
    displayHint: row.display_hint || '',
    wxStatus: row.wx_status || 'running',
    status: row.status === 'off' ? 'off' : 'on',
    sortOrder: Number(row.sort_order) || 0,
    meta,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

async function listActivities(query = {}) {
  const where = ['1=1']
  const params = []
  if (query.status === 'on' || query.status === 'off') {
    where.push('status=?')
    params.push(query.status)
  }
  const rows = await q(
    `SELECT * FROM wx_coupon_activity WHERE ${where.join(' AND ')} ORDER BY sort_order ASC, updated_at DESC LIMIT 200`,
    params
  )
  return { list: rows.map(mapActivity), pay: wxpay.status() }
}

async function saveActivity(body = {}) {
  const now = Date.now()
  const id = String(body.id || '').trim() || `wa_${crypto.randomBytes(5).toString('hex')}`
  const name = String(body.name || '').trim().slice(0, 80)
  const stockId = String(body.stockId || body.stock_id || '').trim().slice(0, 32)
  if (!name) throw fail('请填写活动名')
  if (!stockId) throw fail('请填写微信批次 stock_id（商户平台建批后回填）')

  let faceAmount = Number(body.faceAmount != null ? body.faceAmount : body.face_amount)
  if (!Number.isFinite(faceAmount) || faceAmount <= 0) {
    if (body.faceYuan != null) faceAmount = wxpay.yuanToFen(body.faceYuan)
  }
  faceAmount = Math.max(0, Math.round(faceAmount || 0))

  let threshold = Number(body.threshold != null ? body.threshold : 0)
  if (body.thresholdYuan != null) threshold = wxpay.yuanToFen(body.thresholdYuan)
  threshold = Math.max(0, Math.round(threshold || 0))

  const weight = Math.max(0, Math.round(Number(body.probabilityWeight != null ? body.probabilityWeight : body.probability_weight) || 0))
  const stalls = parseStallList(body.stallMchids != null ? body.stallMchids : body.stall_mchids)
  const meta = Object.assign({}, parseJson(body.meta, {}), typeof body.meta === 'object' && body.meta ? body.meta : {})

  const existing = await q('SELECT id FROM wx_coupon_activity WHERE id=? LIMIT 1', [id])
  const fields = [
    name,
    stockId,
    faceAmount,
    threshold,
    weight,
    Number(body.availableBeginTime || body.available_begin_time) || 0,
    Number(body.availableEndTime || body.available_end_time) || 0,
    String(body.openBeginHm || body.open_begin_hm || '00:00').slice(0, 8),
    String(body.openEndHm || body.open_end_hm || '23:59').slice(0, 8),
    Math.max(0, Math.round(Number(body.maxCoupons || body.max_coupons) || 0)),
    Math.max(0, Math.round(Number(body.maxAmount || body.max_amount) || 0)),
    Math.max(0, Math.round(Number(body.maxAmountByDay || body.max_amount_by_day) || 0)),
    Math.max(1, Math.round(Number(body.perUserLimit || body.per_user_limit) || 1)),
    Math.max(0, Math.round(Number(body.budgetFuseCent || body.budget_fuse_cent) || 0)),
    JSON.stringify(stalls),
    String(body.displayTitle || body.display_title || name).slice(0, 80),
    String(body.displayHint || body.display_hint || '').slice(0, 160),
    String(body.wxStatus || body.wx_status || 'running').slice(0, 24),
    body.status === 'off' ? 'off' : 'on',
    Math.round(Number(body.sortOrder || body.sort_order) || 0),
    JSON.stringify(meta),
    now
  ]

  if (existing[0]) {
    await q(
      `UPDATE wx_coupon_activity SET
        name=?, stock_id=?, face_amount=?, threshold=?, probability_weight=?,
        available_begin_time=?, available_end_time=?, open_begin_hm=?, open_end_hm=?,
        max_coupons=?, max_amount=?, max_amount_by_day=?, per_user_limit=?, budget_fuse_cent=?,
        stall_mchids=?, display_title=?, display_hint=?, wx_status=?, status=?, sort_order=?,
        meta_json=?, updated_at=?
       WHERE id=?`,
      fields.concat([id])
    )
  } else {
    await q(
      `INSERT INTO wx_coupon_activity
       (id, name, stock_id, face_amount, threshold, probability_weight,
        available_begin_time, available_end_time, open_begin_hm, open_end_hm,
        max_coupons, max_amount, max_amount_by_day, per_user_limit, budget_fuse_cent,
        stall_mchids, display_title, display_hint, wx_status, status, sort_order,
        meta_json, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id].concat(fields.slice(0, -1)).concat([now, now])
    )
  }
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [id])
  return mapActivity(rows[0])
}

async function removeActivity(id) {
  const aid = String(id || '').trim()
  if (!aid) throw fail('缺少活动 id')
  await q('DELETE FROM wx_coupon_activity WHERE id=?', [aid])
  return { ok: true }
}

async function listMerchants() {
  const rows = await q('SELECT * FROM wx_coupon_merchant ORDER BY updated_at DESC LIMIT 500')
  return {
    list: rows.map((row) => ({
      subMchid: row.sub_mchid,
      name: row.name || '',
      stallName: row.stall_name || '',
      status: row.status === 'off' ? 'off' : 'on',
      note: row.note || '',
      updatedAt: Number(row.updated_at) || 0
    }))
  }
}

async function saveMerchant(body = {}) {
  const subMchid = String(body.subMchid || body.sub_mchid || '').trim()
  if (!subMchid) throw fail('请填写特约商户号 sub_mchid')
  const now = Date.now()
  await q(
    `INSERT INTO wx_coupon_merchant (sub_mchid, name, stall_name, status, note, updated_at)
     VALUES (?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE name=VALUES(name), stall_name=VALUES(stall_name),
       status=VALUES(status), note=VALUES(note), updated_at=VALUES(updated_at)`,
    [
      subMchid,
      String(body.name || '').slice(0, 80),
      String(body.stallName || body.stall_name || '').slice(0, 80),
      body.status === 'off' ? 'off' : 'on',
      String(body.note || '').slice(0, 160),
      now
    ]
  )
  return (await listMerchants()).list.find((item) => item.subMchid === subMchid)
}

async function removeMerchant(subMchid) {
  const id = String(subMchid || '').trim()
  if (!id) throw fail('缺少商户号')
  await q('DELETE FROM wx_coupon_merchant WHERE sub_mchid=?', [id])
  return { ok: true }
}

function pickByWeight(list) {
  const pool = (list || []).filter((item) => item.probabilityWeight > 0)
  if (!pool.length) return null
  const total = pool.reduce((sum, item) => sum + item.probabilityWeight, 0)
  let r = Math.random() * total
  for (const item of pool) {
    r -= item.probabilityWeight
    if (r <= 0) return item
  }
  return pool[pool.length - 1]
}

async function userReceivedToday(openid, stockId) {
  const { start, end } = dayBounds()
  const rows = await q(
    `SELECT COUNT(1) AS n FROM wx_coupon_receive
     WHERE openid=? AND stock_id=? AND receive_time>=? AND receive_time<=?
       AND send_result IN ('SUCCESS','PENDING','')`,
    [openid, stockId, start, end]
  )
  return Number(rows[0] && rows[0].n) || 0
}

async function todaySubsidyCent() {
  const { start, end } = dayBounds()
  const rows = await q(
    `SELECT IFNULL(SUM(other_contribute),0) AS n FROM wx_coupon_redeem WHERE redeem_time>=? AND redeem_time<=?`,
    [start, end]
  )
  return Number(rows[0] && rows[0].n) || 0
}

/** 小程序今日领券页：活动态 + 是否可领 */
async function todayOffer(openid) {
  const pay = wxpay.status()
  const acts = (await listActivities({ status: 'on' })).list.filter(
    (item) => item.wxStatus === 'running' || item.wxStatus === 'paused'
  )
  const now = Date.now()
  const fuseLines = acts.map((a) => a.budgetFuseCent).filter((n) => n > 0)
  const fuse = fuseLines.length ? Math.min(...fuseLines) : 0
  const subsidy = await todaySubsidyCent()
  const fused = fuse > 0 && subsidy >= fuse

  const tiers = []
  for (const act of acts) {
    const inWindow = inOpenWindow(act, now)
    const inBatch =
      (!act.availableBeginTime || now >= act.availableBeginTime) &&
      (!act.availableEndTime || now <= act.availableEndTime)
    const got = openid ? await userReceivedToday(openid, act.stockId) : 0
    const hitLimit = got >= (act.perUserLimit || 1)
    tiers.push({
      id: act.id,
      name: act.name,
      stockId: act.stockId,
      faceYuan: act.faceYuan,
      thresholdYuan: act.thresholdYuan,
      displayTitle: act.displayTitle || act.name,
      displayHint: act.displayHint,
      probabilityWeight: act.probabilityWeight,
      openBeginHm: act.openBeginHm,
      openEndHm: act.openEndHm,
      claimedToday: got,
      perUserLimit: act.perUserLimit,
      canDraw: inWindow && inBatch && !hitLimit && !fused && act.wxStatus === 'running' && act.status === 'on',
      reason: fused
        ? '今日补贴已触达熔断线'
        : !inWindow
          ? '不在今日开放时段'
          : !inBatch
            ? '不在批次有效日'
            : hitLimit
              ? '今日已领过该档'
              : act.wxStatus !== 'running'
                ? '批次未在运行'
                : ''
    })
  }

  const drawable = tiers.filter((t) => t.canDraw && t.probabilityWeight > 0)
  return {
    ok: true,
    title: '领取今日券',
    hint: fused
      ? '今日优惠已达上限，明天再来'
      : '扫摊位收款码结账时自动抵扣，金额在领取时锁定',
    pluginReady: pay.pluginReady,
    payHint: pay.hint,
    fused,
    subsidyYuan: subsidy / 100,
    fuseYuan: fuse / 100,
    open: drawable.length > 0,
    tiers,
    ymd: todayYmd()
  }
}

/**
 * 抽档并签发插件参数（不直接发券；用户点官方组件后才真正入账）。
 * 返回 send_coupon_params / sign / send_coupon_merchant。
 */
async function prepareClaim(openid, body = {}) {
  if (!openid) throw fail('缺少用户身份', 401)
  const offer = await todayOffer(openid)
  if (!offer.open) {
    return { ok: false, message: offer.fused ? '今日优惠已达上限' : '今日暂无可领优惠', offer }
  }
  const drawable = offer.tiers.filter((t) => t.canDraw && t.probabilityWeight > 0)
  let picked = null
  if (body.activityId || body.stockId) {
    picked = drawable.find(
      (t) => t.id === body.activityId || t.stockId === String(body.stockId || '')
    )
  }
  if (!picked) picked = pickByWeight(drawable)
  if (!picked) return { ok: false, message: '没有可抽的档位', offer }

  const actRows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [picked.id])
  const act = mapActivity(actRows[0])
  if (!act) return { ok: false, message: '活动不存在' }

  const outRequestNo = `ldd${todayYmd().replace(/-/g, '')}${crypto.randomBytes(8).toString('hex')}`.slice(0, 64)
  const createMch = wxpay.createCouponMerchant()
  const param = {
    stock_id: act.stockId,
    out_request_no: outRequestNo,
    create_coupon_merchant: createMch
  }
  const signed = wxpay.signSendCouponParams([param])
  const now = Date.now()
  const recvId = `wr_${crypto.randomBytes(6).toString('hex')}`
  const dayEnd = dayBounds(now).end

  await q(
    `INSERT INTO wx_coupon_receive
     (id, coupon_id, openid, stock_id, activity_id, face_amount, out_request_no,
      receive_time, effective_time, expire_time, scene, send_result, raw_json)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      recvId,
      null,
      openid,
      act.stockId,
      act.id,
      act.faceAmount,
      outRequestNo,
      now,
      now,
      act.availableEndTime || dayEnd,
      String(body.scene || 'today').slice(0, 32),
      'PENDING',
      JSON.stringify({ prepare: true, faceYuan: act.faceYuan })
    ]
  )

  return {
    ok: true,
    message: `抽中 ${act.faceYuan} 元券`,
    activity: {
      id: act.id,
      name: act.name,
      stockId: act.stockId,
      faceYuan: act.faceYuan,
      thresholdYuan: act.thresholdYuan,
      displayTitle: act.displayTitle,
      displayHint: act.displayHint
    },
    outRequestNo,
    send_coupon_merchant: signed.send_coupon_merchant,
    sign: signed.sign,
    send_coupon_params: [
      {
        stock_id: act.stockId,
        out_request_no: outRequestNo,
        create_coupon_merchant: createMch
      }
    ],
    suggest_immediate_use: false,
    offer
  }
}

/** 插件 bind:sendcoupon 结果回写 */
async function confirmClaim(openid, body = {}) {
  if (!openid) throw fail('缺少用户身份', 401)
  const outRequestNo = String(body.outRequestNo || body.out_request_no || '').trim()
  const results = [].concat(body.send_coupon_result || body.results || []).filter(Boolean)
  const detail = body.detail || body
  const list = results.length
    ? results
    : [].concat((detail && detail.send_coupon_result) || []).filter(Boolean)

  if (!outRequestNo && !list.length) throw fail('缺少发券结果')

  const now = Date.now()
  let updated = 0
  for (const item of list.length ? list : [{ out_request_no: outRequestNo, code: body.code || body.send_result || '' }]) {
    const orn = String(item.out_request_no || outRequestNo || '').trim()
    if (!orn) continue
    const code = String(item.code || item.send_result || '').toUpperCase()
    const couponId = String(item.coupon_code || item.coupon_id || '').trim()
    const ok = code === 'SUCCESS' || code === 'OK' || (!!couponId && !code)
    const rows = await q(
      'SELECT * FROM wx_coupon_receive WHERE out_request_no=? AND openid=? LIMIT 1',
      [orn, openid]
    )
    if (!rows[0]) continue
    await q(
      `UPDATE wx_coupon_receive SET coupon_id=?, send_result=?, receive_time=?, effective_time=?, raw_json=?
       WHERE id=?`,
      [
        couponId || rows[0].coupon_id || null,
        ok ? 'SUCCESS' : code || 'FAIL',
        now,
        now,
        JSON.stringify(item),
        rows[0].id
      ]
    )
    updated += 1
  }

  // 兼容只回 out_request_no + SUCCESS
  if (!list.length && outRequestNo && String(body.code || body.send_result || '').toUpperCase() === 'SUCCESS') {
    await q(
      `UPDATE wx_coupon_receive SET send_result='SUCCESS', coupon_id=IFNULL(NULLIF(coupon_id,''),?), raw_json=?
       WHERE out_request_no=? AND openid=?`,
      [String(body.coupon_id || body.coupon_code || ''), JSON.stringify(body), outRequestNo, openid]
    )
    updated += 1
  }

  await refreshDailyStat(todayYmd())
  return { ok: true, updated }
}

async function myReceives(openid) {
  const rows = await q(
    `SELECT r.*, a.name AS activity_name, a.display_title, a.threshold
     FROM wx_coupon_receive r
     LEFT JOIN wx_coupon_activity a ON a.id=r.activity_id
     WHERE r.openid=? AND r.send_result='SUCCESS'
     ORDER BY r.receive_time DESC LIMIT 50`,
    [openid]
  )
  return {
    list: rows.map((row) => ({
      id: row.id,
      couponId: row.coupon_id,
      stockId: row.stock_id,
      faceYuan: (Number(row.face_amount) || 0) / 100,
      thresholdYuan: (Number(row.threshold) || 0) / 100,
      name: row.display_title || row.activity_name || '',
      receiveTime: Number(row.receive_time) || 0,
      effectiveTime: Number(row.effective_time) || 0,
      expireTime: Number(row.expire_time) || 0,
      scene: row.scene || ''
    }))
  }
}

async function ingestRedeems(items, source = 'notify') {
  const now = Date.now()
  let inserted = 0
  let skipped = 0
  for (const item of items || []) {
    const couponId = String(item.couponId || '').trim()
    const transactionId = String(item.transactionId || '').trim()
    if (!couponId || !transactionId) {
      skipped += 1
      continue
    }
    const id = `wxr_${crypto.createHash('sha1').update(`${couponId}|${transactionId}`).digest('hex').slice(0, 20)}`
    try {
      await q(
        `INSERT INTO wx_coupon_redeem
         (id, coupon_id, transaction_id, openid, sub_mchid, stock_id,
          order_amount, discount_amount, other_contribute, wxpay_contribute, merchant_contribute,
          payer_total, redeem_time, source, raw_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id,
          couponId,
          transactionId,
          String(item.openid || ''),
          String(item.subMchid || ''),
          String(item.stockId || ''),
          Number(item.orderAmount) || 0,
          Number(item.discountAmount) || 0,
          Number(item.otherContribute) || 0,
          Number(item.wxpayContribute) || 0,
          Number(item.merchantContribute) || 0,
          Number(item.payerTotal) || 0,
          Number(item.redeemTime) || now,
          source,
          JSON.stringify(item.raw || item)
        ]
      )
      inserted += 1
    } catch (err) {
      if (err && (err.code === 'ER_DUP_ENTRY' || String(err.message || '').indexOf('Duplicate') >= 0)) {
        skipped += 1
        continue
      }
      throw err
    }
  }
  if (inserted) await refreshDailyStat(todayYmd())
  return { ok: true, inserted, skipped }
}

/** 支付成功回调入口（服务商需确保能收到子商户支付通知） */
async function handlePayNotify(body) {
  const redeems = wxpay.extractCouponRedeems(body)
  if (!redeems.length) return { ok: true, inserted: 0, skipped: 0, message: '无代金券核销明细' }
  // 只统计我们活动里的 stock_id，避免商户自发券污染
  const stocks = new Set((await listActivities()).list.map((a) => a.stockId).filter(Boolean))
  const filtered = redeems.filter((item) => !item.stockId || stocks.has(item.stockId) || stocks.size === 0)
  return ingestRedeems(filtered, 'notify')
}

async function refreshDailyStat(statDate) {
  const ymd = String(statDate || todayYmd())
  const dayStart = new Date(`${ymd}T00:00:00+08:00`).getTime()
  const dayEnd = dayStart + 24 * 60 * 60 * 1000 - 1
  const acts = (await listActivities()).list
  const stockIds = [...new Set(acts.map((a) => a.stockId).filter(Boolean))]
  if (!stockIds.length) {
    // 仍按实际流水聚合
    const recvStocks = await q(
      `SELECT DISTINCT stock_id FROM wx_coupon_receive WHERE receive_time>=? AND receive_time<=?`,
      [dayStart, dayEnd]
    )
    recvStocks.forEach((r) => stockIds.push(r.stock_id))
  }
  const now = Date.now()
  for (const stockId of [...new Set(stockIds)]) {
    const recv = await q(
      `SELECT COUNT(1) AS cnt, COUNT(DISTINCT openid) AS users
       FROM wx_coupon_receive
       WHERE stock_id=? AND receive_time>=? AND receive_time<=? AND send_result='SUCCESS'`,
      [stockId, dayStart, dayEnd]
    )
    const redeem = await q(
      `SELECT COUNT(1) AS cnt, COUNT(DISTINCT openid) AS users,
              IFNULL(SUM(discount_amount),0) AS discount,
              IFNULL(SUM(other_contribute),0) AS subsidy
       FROM wx_coupon_redeem
       WHERE stock_id=? AND redeem_time>=? AND redeem_time<=?`,
      [stockId, dayStart, dayEnd]
    )
    const receiveCnt = Number(recv[0] && recv[0].cnt) || 0
    const receiveUsers = Number(recv[0] && recv[0].users) || 0
    const redeemCnt = Number(redeem[0] && redeem[0].cnt) || 0
    const redeemUsers = Number(redeem[0] && redeem[0].users) || 0
    const redeemAmount = Number(redeem[0] && redeem[0].discount) || 0
    const subsidyAmount = Number(redeem[0] && redeem[0].subsidy) || 0
    const redeemRate = receiveUsers > 0 ? redeemUsers / receiveUsers : 0
    await q(
      `INSERT INTO wx_coupon_daily_stat
       (stat_date, stock_id, receive_cnt, receive_users, redeem_cnt, redeem_users,
        redeem_amount, subsidy_amount, redeem_rate, budget_used, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         receive_cnt=VALUES(receive_cnt), receive_users=VALUES(receive_users),
         redeem_cnt=VALUES(redeem_cnt), redeem_users=VALUES(redeem_users),
         redeem_amount=VALUES(redeem_amount), subsidy_amount=VALUES(subsidy_amount),
         redeem_rate=VALUES(redeem_rate), budget_used=VALUES(budget_used), updated_at=VALUES(updated_at)`,
      [
        ymd,
        stockId,
        receiveCnt,
        receiveUsers,
        redeemCnt,
        redeemUsers,
        redeemAmount,
        subsidyAmount,
        redeemRate,
        subsidyAmount,
        now
      ]
    )
  }
  return { ok: true, statDate: ymd }
}

async function dashboard(query = {}) {
  const ymd = String(query.date || todayYmd())
  await refreshDailyStat(ymd)
  const stats = await q(
    `SELECT s.*, a.name AS activity_name, a.face_amount, a.probability_weight, a.status AS act_status
     FROM wx_coupon_daily_stat s
     LEFT JOIN wx_coupon_activity a ON a.stock_id=s.stock_id
     WHERE s.stat_date=?
     ORDER BY s.subsidy_amount DESC`,
    [ymd]
  )
  const recentRecv = await q(
    `SELECT r.*, a.name AS activity_name FROM wx_coupon_receive r
     LEFT JOIN wx_coupon_activity a ON a.id=r.activity_id
     WHERE r.send_result='SUCCESS'
     ORDER BY r.receive_time DESC LIMIT 30`
  )
  const recentRedeem = await q(
    `SELECT * FROM wx_coupon_redeem ORDER BY redeem_time DESC LIMIT 30`
  )
  const sum = stats.reduce(
    (acc, row) => {
      acc.receiveCnt += Number(row.receive_cnt) || 0
      acc.receiveUsers += Number(row.receive_users) || 0
      acc.redeemCnt += Number(row.redeem_cnt) || 0
      acc.redeemUsers += Number(row.redeem_users) || 0
      acc.subsidy += Number(row.subsidy_amount) || 0
      return acc
    },
    { receiveCnt: 0, receiveUsers: 0, redeemCnt: 0, redeemUsers: 0, subsidy: 0 }
  )
  return {
    date: ymd,
    pay: wxpay.status(),
    summary: {
      receiveCnt: sum.receiveCnt,
      receiveUsers: sum.receiveUsers,
      redeemCnt: sum.redeemCnt,
      redeemUsers: sum.redeemUsers,
      subsidyYuan: sum.subsidy / 100,
      redeemRate: sum.receiveUsers > 0 ? Number((sum.redeemUsers / sum.receiveUsers).toFixed(4)) : 0
    },
    byStock: stats.map((row) => ({
      stockId: row.stock_id,
      name: row.activity_name || row.stock_id,
      faceYuan: (Number(row.face_amount) || 0) / 100,
      receiveCnt: Number(row.receive_cnt) || 0,
      receiveUsers: Number(row.receive_users) || 0,
      redeemCnt: Number(row.redeem_cnt) || 0,
      redeemUsers: Number(row.redeem_users) || 0,
      subsidyYuan: (Number(row.subsidy_amount) || 0) / 100,
      redeemRate: Number(row.redeem_rate) || 0
    })),
    recentReceives: recentRecv.map((row) => ({
      openid: row.openid,
      stockId: row.stock_id,
      name: row.activity_name || '',
      faceYuan: (Number(row.face_amount) || 0) / 100,
      couponId: row.coupon_id,
      receiveTime: Number(row.receive_time) || 0
    })),
    recentRedeems: recentRedeem.map((row) => ({
      couponId: row.coupon_id,
      transactionId: row.transaction_id,
      subMchid: row.sub_mchid,
      stockId: row.stock_id,
      otherContributeYuan: (Number(row.other_contribute) || 0) / 100,
      orderAmountYuan: (Number(row.order_amount) || 0) / 100,
      redeemTime: Number(row.redeem_time) || 0,
      source: row.source
    })),
    setupChecklist: setupChecklist()
  }
}

function setupChecklist() {
  const pay = wxpay.status()
  return [
    {
      key: 'sp_onboard',
      label: '服务商进件特约商户（可核销代金券，非小微）',
      done: false,
      owner: '你（微信服务商后台）'
    },
    {
      key: 'stocks',
      label: '商户平台建 3 档批次（当天有效 + 四道额度 + 绑可用商户）并激活',
      done: false,
      owner: '你（微信支付商户平台网页）'
    },
    {
      key: 'plugin',
      label: '公众平台添加「微信支付券」插件并审核通过',
      done: false,
      owner: '你（微信公众平台 → 设置 → 第三方服务 → 添加插件）'
    },
    {
      key: 'mch_env',
      label: '云托管配置 WX_PAY_MCH_ID + WX_PAY_APIV2_KEY',
      done: pay.pluginReady,
      owner: '你（ldd 服务环境变量）'
    },
    {
      key: 'notify',
      label: '配置子商户支付结果通知到本服务 /api/wxpay/notify',
      done: pay.notifyConfigured,
      owner: '你（服务商支付回调 / APIv3）'
    },
    {
      key: 'map_stocks',
      label: '后台「营销代金券」回填 stock_id 与三档概率',
      done: false,
      owner: '运营（本后台）'
    }
  ]
}

/**
 * T+1 对账入口：当前无微信明细下载密钥时返回待办说明；
 * 有明细数组时可人工/定时灌入，结算以明细为准。
 */
async function reconcile(body = {}) {
  const date = String(body.date || todayYmd())
  const rows = [].concat(body.rows || body.items || []).filter(Boolean)
  if (!rows.length) {
    return {
      ok: true,
      date,
      mode: 'manual',
      message:
        '请从微信营销中心 → 管理代金券 → 下载领用/核销明细（T+1）后，把行数据 POST 到本接口。实时回调仅供看板，补贴结算以明细为准。',
      expectedColumns: [
        'coupon_id',
        'transaction_id',
        'openid',
        'stock_id',
        'sub_mchid',
        'order_amount',
        'other_contribute',
        'redeem_time'
      ]
    }
  }
  const mapped = rows.map((row) => ({
    couponId: row.coupon_id || row.couponId,
    transactionId: row.transaction_id || row.transactionId,
    openid: row.openid || '',
    stockId: row.stock_id || row.stockId || '',
    subMchid: row.sub_mchid || row.subMchid || '',
    orderAmount: Number(row.order_amount || row.orderAmount) || 0,
    discountAmount: Number(row.discount_amount || row.discountAmount || row.amount) || 0,
    otherContribute: Number(row.other_contribute != null ? row.other_contribute : row.otherContribute) || 0,
    payerTotal: Number(row.payer_total || row.payerTotal) || 0,
    redeemTime: Number(row.redeem_time || row.redeemTime) || Date.now(),
    raw: row
  }))
  const result = await ingestRedeems(mapped, 'reconcile')
  await refreshDailyStat(date)
  return Object.assign({ date, mode: 'import' }, result)
}

module.exports = {
  listActivities,
  saveActivity,
  removeActivity,
  listMerchants,
  saveMerchant,
  removeMerchant,
  todayOffer,
  prepareClaim,
  confirmClaim,
  myReceives,
  handlePayNotify,
  ingestRedeems,
  refreshDailyStat,
  dashboard,
  reconcile,
  setupChecklist
}
