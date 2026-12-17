/**
 * 直连普通商户代金券（制券方 1118007658）：
 * - 发券：登录后指定活动（或按权重选档）→ 插件签名 → 官方弹窗 → 记领取
 * - 核销：营销事件 COUPON.USE → 幂等落库。补贴记 other_contribute，微信直接结算给核销商户
 * 参加活动的市场经营户须先开通微信支付商户号；只登记为「可用商户」，不进件、不建父子关系。本模块不碰资金。
 */
const crypto = require('crypto')
const db = require('./db')
const wxpay = require('./wxpay')
const rbac = require('./rbac')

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

function shanghaiParts(ts = Date.now()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  })
  return Object.fromEntries(fmt.formatToParts(new Date(ts)).map((part) => [part.type, part.value]))
}

function todayYmd(ts = Date.now()) {
  const p = shanghaiParts(ts)
  return `${p.year}-${p.month}-${p.day}`
}

function dayBounds(ts = Date.now()) {
  const ymd = todayYmd(ts)
  const start = Date.parse(`${ymd}T00:00:00+08:00`)
  const end = Date.parse(`${ymd}T23:59:59.999+08:00`)
  return { start, end, ymd }
}

function hmToMinutes(hm) {
  const m = String(hm || '00:00').match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return 0
  return Number(m[1]) * 60 + Number(m[2])
}

function inOpenWindow(act, ts = Date.now()) {
  const p = shanghaiParts(ts)
  const nowMin = Number(p.hour) * 60 + Number(p.minute)
  const begin = hmToMinutes(act.openBeginHm)
  const end = hmToMinutes(act.openEndHm)
  if (begin <= end) return nowMin >= begin && nowMin <= end
  return nowMin >= begin || nowMin <= end
}

/**
 * 双时段（对齐微信官方手册）：
 * - 领取时间 claim*：控制小程序是否展示可领、是否允许发券（官方允许批次可用开始前发放）
 * - 可用时间 available*：写入微信 available_begin/end，控制支付核销；未到开始卡包显示「有效期未开始」，过期不可用
 * API 的 coupon_available_time（次日生效/领后 N 天）文档标注「暂未开放」，本系统用本地领取窗 + 微信可用窗实现。
 */
function enrichActivity(act, now = Date.now()) {
  if (!act) return null
  const useBegin = Number(act.availableBeginTime) || 0
  const useEnd = Number(act.availableEndTime) || 0
  const claimBegin = Number(act.claimBeginTime) || useBegin
  const claimEnd = Number(act.claimEndTime) || useEnd
  const useNotStarted = useBegin > 0 && now < useBegin
  const useEnded = useEnd > 0 && now > useEnd
  const claimNotStarted = claimBegin > 0 && now < claimBegin
  const claimEnded = claimEnd > 0 && now > claimEnd
  const inClaimWindow = !claimNotStarted && !claimEnded
  const inUseWindow = !useNotStarted && !useEnded
  const wxRaw = String(act.wxStatus || '').toLowerCase()
  const shelfOn = act.status !== 'off'
  let statusEffective = shelfOn ? 'on' : 'off'
  let wxStatusEffective = wxRaw || 'unknown'
  if (useEnded) {
    statusEffective = 'expired'
    wxStatusEffective = 'expired'
  } else if (wxRaw === 'stoped' || wxRaw === 'stopped') {
    wxStatusEffective = 'stoped'
    if (shelfOn) statusEffective = 'off'
  } else if (claimNotStarted && shelfOn) {
    statusEffective = 'pending'
  }
  // 发券：在领取窗内 + 微信运营中 + 支付可用期未整批结束
  const canIssue = shelfOn && wxRaw === 'running' && inClaimWindow && !useEnded
  return Object.assign(act, {
    claimBeginTime: claimBegin,
    claimEndTime: claimEnd,
    availableBeginTime: useBegin,
    availableEndTime: useEnd,
    claimWindow: claimEnded ? 'ended' : claimNotStarted ? 'not_started' : 'active',
    useWindow: useEnded ? 'ended' : useNotStarted ? 'not_started' : 'active',
    // window 兼容旧字段：以支付可用结束为批次总结束
    window: useEnded ? 'ended' : claimNotStarted ? 'not_started' : 'active',
    inClaimWindow,
    inUseWindow,
    useNotStarted,
    statusEffective,
    wxStatusEffective,
    canIssue
  })
}

function mapActivity(row) {
  if (!row) return null
  const meta = parseJson(row.meta_json, {})
  const availableBeginTime = Number(row.available_begin_time) || 0
  const availableEndTime = Number(row.available_end_time) || 0
  return enrichActivity({
    id: row.id,
    name: row.name || '',
    stockId: row.stock_id || '',
    faceAmount: Number(row.face_amount) || 0,
    faceYuan: (Number(row.face_amount) || 0) / 100,
    threshold: Number(row.threshold) || 0,
    thresholdYuan: (Number(row.threshold) || 0) / 100,
    probabilityWeight: Number(row.probability_weight) || 0,
    availableBeginTime,
    availableEndTime,
    claimBeginTime: Number(meta.claimBeginTime) || availableBeginTime,
    claimEndTime: Number(meta.claimEndTime) || availableEndTime,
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
    organizationId: Number(row.organization_id) || 0,
    frozenCent: Number(row.frozen_cent) || 0,
    consumedCent: Number(row.consumed_cent) || 0,
    qrPath: row.qr_path || '',
    meta,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  })
}

/** 可用时间已过仍标启用/运营中的批次：落库纠正为停用+已停止（展示与发券一致） */
async function reconcileExpiredActivities() {
  const now = Date.now()
  try {
    await q(
      `UPDATE wx_coupon_activity
       SET wx_status='stoped', status='off', updated_at=?
       WHERE available_end_time>0 AND available_end_time<?
         AND (status!='off' OR LOWER(IFNULL(wx_status,'')) NOT IN ('stoped','stopped','expired'))`,
      [now, now]
    )
  } catch (err) {
    console.error('[wx-coupon] reconcileExpiredActivities', err && err.message)
  }
}

async function listActivities(query = {}, admin) {
  if (admin) await reconcileExpiredActivities()
  const where = ['1=1']
  const params = []
  if (query.status === 'on' || query.status === 'off') {
    where.push('status=?')
    params.push(query.status)
  }
  const orgFilter = Number(query.organizationId || query.organization_id) || 0
  if (admin) {
    const scope = rbac.resolveDataScope(admin)
    if (!scope.all) {
      where.push('organization_id=?')
      params.push(scope.organizationId)
      if (scope.createdBy) {
        where.push('created_by=?')
        params.push(scope.createdBy)
      }
    } else if (orgFilter) {
      where.push('organization_id=?')
      params.push(orgFilter)
    }
  } else if (orgFilter) {
    where.push('organization_id=?')
    params.push(orgFilter)
  }
  const rows = await q(
    `SELECT * FROM wx_coupon_activity WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT 200`,
    params
  )
  const list = rows.map(mapActivity)
  if (admin) await attachCouponUsageStats(list)
  return { list, pay: wxpay.status() }
}

async function saveActivity(body = {}, admin = null) {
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
  if (threshold > 0 && faceAmount > 0 && threshold <= faceAmount) {
    throw fail('支付门槛必须大于优惠面额')
  }

  const weight = Math.max(0, Math.round(Number(body.probabilityWeight != null ? body.probabilityWeight : body.probability_weight) || 0))
  const stalls = parseStallList(body.stallMchids != null ? body.stallMchids : body.stall_mchids)
  const existing = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [id])
  const meta = Object.assign(
    {},
    parseJson(existing[0] && existing[0].meta_json, {}),
    parseJson(body.meta, {}),
    typeof body.meta === 'object' && body.meta ? body.meta : {}
  )
  if (body.claimBeginTime != null || body.claim_begin_time != null) {
    meta.claimBeginTime = Number(body.claimBeginTime != null ? body.claimBeginTime : body.claim_begin_time) || 0
  }
  if (body.claimEndTime != null || body.claim_end_time != null) {
    meta.claimEndTime = Number(body.claimEndTime != null ? body.claimEndTime : body.claim_end_time) || 0
  }
  if (existing[0]) {
    if (!admin) throw fail('未登录', 401)
    rbac.assertOwnedRow(admin, existing[0], '活动')
  }

  // 公司隔离：B 端强制本公司；禁止通过编辑改写冻结/已核销（只走建批/核销/释放）
  let organizationId = Math.max(0, Math.round(Number(body.organizationId || body.organization_id) || 0))
  if (admin && !isOpsAdmin(admin)) {
    const scope = rbac.resolveDataScope(admin)
    organizationId = scope.organizationId
  } else if (existing[0] && body.organizationId == null && body.organization_id == null) {
    organizationId = Number(existing[0].organization_id) || 0
  }
  if (!organizationId) throw fail('活动必须归属公司')

  const frozenCent = existing[0]
    ? Number(existing[0].frozen_cent) || 0
    : Math.max(0, Math.round(Number(body.frozenCent || body.frozen_cent) || 0))
  const consumedCent = existing[0]
    ? Number(existing[0].consumed_cent) || 0
    : Math.max(0, Math.round(Number(body.consumedCent || body.consumed_cent) || 0))
  const createdBy = existing[0]
    ? Number(existing[0].created_by) || 0
    : Number(body.createdBy || body.created_by || (admin && admin.id)) || 0
  const keep = existing[0] || {}
  const pickNum = (bodyKey, snakeKey, col, fallback = 0) => {
    if (body[bodyKey] != null && body[bodyKey] !== '') return Number(body[bodyKey]) || 0
    if (body[snakeKey] != null && body[snakeKey] !== '') return Number(body[snakeKey]) || 0
    if (keep[col] != null) return Number(keep[col]) || 0
    return fallback
  }
  const availableBeginTime = pickNum('availableBeginTime', 'available_begin_time', 'available_begin_time', 0)
  const availableEndTime = pickNum('availableEndTime', 'available_end_time', 'available_end_time', 0)
  const claimBeginCheck = Number(meta.claimBeginTime) || availableBeginTime
  const claimEndCheck = Number(meta.claimEndTime) || availableEndTime
  if (claimBeginCheck && claimEndCheck && claimEndCheck <= claimBeginCheck) {
    throw fail('领取结束时间必须晚于领取开始时间')
  }
  if (claimEndCheck && availableEndTime && claimEndCheck > availableEndTime) {
    throw fail('领取结束不能晚于支付可用结束')
  }
  meta.claimBeginTime = claimBeginCheck
  meta.claimEndTime = claimEndCheck

  const fields = [
    name,
    stockId,
    organizationId,
    faceAmount,
    threshold,
    weight,
    availableBeginTime,
    availableEndTime,
    String(
      body.openBeginHm != null || body.open_begin_hm != null
        ? body.openBeginHm || body.open_begin_hm
        : keep.open_begin_hm || '00:00'
    ).slice(0, 8),
    String(
      body.openEndHm != null || body.open_end_hm != null
        ? body.openEndHm || body.open_end_hm
        : keep.open_end_hm || '23:59'
    ).slice(0, 8),
    Math.max(0, Math.round(pickNum('maxCoupons', 'max_coupons', 'max_coupons', 0))),
    Math.max(0, Math.round(pickNum('maxAmount', 'max_amount', 'max_amount', 0))),
    Math.max(0, Math.round(pickNum('maxAmountByDay', 'max_amount_by_day', 'max_amount_by_day', 0))),
    Math.max(1, Math.round(pickNum('perUserLimit', 'per_user_limit', 'per_user_limit', 1) || 1)),
    Math.max(0, Math.round(pickNum('budgetFuseCent', 'budget_fuse_cent', 'budget_fuse_cent', 0))),
    frozenCent,
    consumedCent,
    JSON.stringify(stalls),
    String(body.displayTitle || body.display_title || name).slice(0, 80),
    String(body.displayHint || body.display_hint || '').slice(0, 160),
    String(
      body.wxStatus != null || body.wx_status != null
        ? body.wxStatus || body.wx_status
        : keep.wx_status || 'running'
    ).slice(0, 24),
    body.status === 'off' ? 'off' : 'on',
    Math.round(Number(body.sortOrder != null ? body.sortOrder : body.sort_order != null ? body.sort_order : keep.sort_order) || 0),
    JSON.stringify(meta),
    now
  ]

  if (existing[0]) {
    await q(
      `UPDATE wx_coupon_activity SET
        name=?, stock_id=?, organization_id=?, face_amount=?, threshold=?, probability_weight=?,
        available_begin_time=?, available_end_time=?, open_begin_hm=?, open_end_hm=?,
        max_coupons=?, max_amount=?, max_amount_by_day=?, per_user_limit=?, budget_fuse_cent=?,
        frozen_cent=?, consumed_cent=?,
        stall_mchids=?, display_title=?, display_hint=?, wx_status=?, status=?, sort_order=?,
        meta_json=?, updated_at=?
       WHERE id=?`,
      fields.concat([id])
    )
  } else {
    await q(
      `INSERT INTO wx_coupon_activity
       (id, name, stock_id, organization_id, face_amount, threshold, probability_weight,
        available_begin_time, available_end_time, open_begin_hm, open_end_hm,
        max_coupons, max_amount, max_amount_by_day, per_user_limit, budget_fuse_cent,
        frozen_cent, consumed_cent,
        stall_mchids, display_title, display_hint, wx_status, status, sort_order,
        meta_json, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id].concat(fields.slice(0, -1)).concat([createdBy, now, now])
    )
  }
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [id])
  return mapActivity(rows[0])
}

async function removeActivity(id, admin = null) {
  const aid = String(id || '').trim()
  if (!aid) throw fail('缺少活动 id')
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [aid])
  if (!rows[0]) throw fail('活动不存在')
  if (!admin) throw fail('未登录', 401)
  rbac.assertOwnedRow(admin, rows[0], '活动')
  const remain = Number(rows[0].frozen_cent) || 0
  const outstanding = await outstandingClaimCent(rows[0].stock_id)
  const outstandingCount = Number(outstanding.count) || 0
  const outstandingCent = Number(outstanding.cent) || 0
  if (outstandingCount > 0 || outstandingCent > 0) {
    throw fail(
      `仍有 ${outstandingCount} 张已领取未核销（占用约 ¥${(outstandingCent / 100).toFixed(
        2
      )}）。请先「释放未用预留」或等核销/过期后再删除，避免公司预留预算卡住无法回收。`
    )
  }
  let releasedYuan = 0
  if (remain > 0) {
    const orgWallet = require('./orgWallet')
    await orgWallet.releaseStockRemain(
      rows[0].organization_id,
      remain,
      rows[0].stock_id || rows[0].id,
      admin.id
    )
    releasedYuan = remain / 100
    await q('UPDATE wx_coupon_activity SET frozen_cent=0, updated_at=? WHERE id=?', [Date.now(), aid])
  }
  // 尽量暂停微信批次（失败不阻断删除本地映射；API 券本就不会出现在商户平台列表）
  const stockId = String(rows[0].stock_id || '').trim()
  let wxPause = null
  if (stockId) {
    try {
      const pay = wxpay.status()
      if (pay.apiReady) {
        await wxpay.apiV3('POST', `/v3/marketing/favor/stocks/${encodeURIComponent(stockId)}/pause`, {
          stock_creator_mchid: pay.mchId
        })
        wxPause = 'paused'
      }
    } catch (err) {
      wxPause = (err && err.message) || 'pause_failed'
    }
  }
  await q('DELETE FROM wx_coupon_activity WHERE id=?', [aid])
  return {
    ok: true,
    releasedYuan,
    stockId,
    wxPause,
    tip:
      (releasedYuan > 0 ? `已退回预留 ¥${releasedYuan.toFixed(2)}。` : '') +
      `本地活动已删除。` +
      (wxPause === 'paused'
        ? `微信批次 ${stockId} 已暂停发放。`
        : stockId
          ? `微信批次 ${stockId} 仍可能存在（API 券通常不在商户平台「管理代金券」显示），请用「同步微信状态」核对。`
          : '')
  }
}

function isOpsAdmin(admin) {
  return !!(admin && (admin.isSuper || admin.isOpsOrg))
}

const ENTRY_TYPES = {
  biz_version: '存量商业版',
  formal_mch: '新开正式商户'
}
const PAY_MODES = {
  official_qr: '官方门店码',
  leduo_jsapi: '乐多多付款码',
  both: '双码并行'
}
const FORMAL_CHANNELS = {
  merchant_assistant: '微信支付商家助手',
  pay_platform: '商户平台 pay.weixin.qq.com',
  other: '其他'
}

function mapMerchant(row) {
  const entryType = row.entry_type === 'biz_version' ? 'biz_version' : 'formal_mch'
  const payMode = ['official_qr', 'leduo_jsapi', 'both'].includes(row.pay_mode) ? row.pay_mode : 'leduo_jsapi'
  const formalOpenChannel = FORMAL_CHANNELS[row.formal_open_channel]
    ? row.formal_open_channel
    : 'merchant_assistant'
  return {
    subMchid: row.sub_mchid,
    name: row.name || '',
    stallName: row.stall_name || '',
    contact: row.contact || '',
    phone: row.phone || '',
    organizationId: Number(row.organization_id) || 0,
    organizationName: row.organization_name || '',
    entryType,
    entryTypeLabel: ENTRY_TYPES[entryType] || entryType,
    payMode,
    payModeLabel: PAY_MODES[payMode] || payMode,
    bizAdminWechat: row.biz_admin_wechat || '',
    storeQrReady: !!Number(row.store_qr_ready),
    formalOpenChannel,
    formalOpenChannelLabel: FORMAL_CHANNELS[formalOpenChannel] || formalOpenChannel,
    logo: row.logo || '',
    status: row.status === 'off' ? 'off' : 'on',
    note: row.note || '',
    updatedAt: Number(row.updated_at) || 0,
    canMakeLeduoPayQr: payMode === 'leduo_jsapi' || payMode === 'both'
  }
}

function merchantInput(body = {}, opts = {}) {
  const mchid = String(body.mchid || body.subMchid || body.sub_mchid || '').trim()
  if (!/^\d{8,20}$/.test(mchid)) {
    throw fail('请填写微信支付商户号（8到20位数字）。个人收款码没有商户号，不能参加发券活动')
  }
  const name = String(body.name || '').trim()
  if (!name) throw fail('请填写商户名称')
  const stallName = String(body.stallName || body.stall_name || '').trim()
  const contact = String(body.contact || '').trim()
  const phone = String(body.phone || '').replace(/\s+/g, '')
  if (phone && !/^1\d{10}$/.test(phone)) throw fail('手机号须为11位，或不填')

  const entryType = String(body.entryType || body.entry_type || 'formal_mch').trim()
  if (!ENTRY_TYPES[entryType]) throw fail('请选择入驻方式：存量商业版 或 新开正式商户')

  let payMode = String(body.payMode || body.pay_mode || '').trim()
  if (!PAY_MODES[payMode]) {
    payMode = entryType === 'biz_version' ? 'official_qr' : 'leduo_jsapi'
  }

  const bizAdminWechat = String(body.bizAdminWechat || body.biz_admin_wechat || '').trim().slice(0, 40)
  const storeQrReady =
    body.storeQrReady === true ||
    body.store_qr_ready === true ||
    body.storeQrReady === 1 ||
    body.store_qr_ready === 1 ||
    body.storeQrReady === '1' ||
    body.store_qr_ready === '1'

  let formalOpenChannel = String(body.formalOpenChannel || body.formal_open_channel || 'merchant_assistant').trim()
  if (!FORMAL_CHANNELS[formalOpenChannel]) formalOpenChannel = 'merchant_assistant'

  if (entryType === 'biz_version') {
    if ((payMode === 'official_qr' || payMode === 'both') && opts.requireConfirm && !storeQrReady) {
      throw fail('商业版档口请确认已下载并张贴官方门店收款码')
    }
  }
  if (opts.requireConfirm) {
    const ok = body.confirmMerchantReady === true || body.confirm_merchant_ready === true || body.confirmMerchantReady === 'true'
    if (!ok) throw fail('请确认该商家已开通微信支付商户号（非个人收款码）后才能登记参加活动')
  }
  return {
    mchid,
    name: name.slice(0, 80),
    stallName: stallName.slice(0, 80),
    contact: contact.slice(0, 40),
    phone,
    entryType,
    payMode,
    bizAdminWechat,
    storeQrReady: storeQrReady ? 1 : 0,
    formalOpenChannel: entryType === 'formal_mch' ? formalOpenChannel : '',
    logo: (() => {
      const cos = require('./cos')
      const raw = String(body.logo || body.logoUrl || body.logo_url || '').trim()
      if (!raw) return ''
      return (cos.toStoragePath(raw) || raw).slice(0, 512)
    })(),
    status: body.status === 'off' ? 'off' : 'on',
    note: String(body.note || '').trim().slice(0, 160)
  }
}

async function organizationForMerchant(admin, body) {
  if (!isOpsAdmin(admin)) {
    const id = Number(admin && admin.organizationId) || 0
    if (!id) throw fail('当前账号没有所属公司')
    return { id, name: String((admin && admin.organizationName) || '').slice(0, 80) }
  }
  const id = Number(body.organizationId || body.organization_id) || 0
  if (!id) throw fail('请选择所属公司')
  const rows = await q('SELECT id, name, is_ops FROM cms_organization WHERE id=? LIMIT 1', [id])
  if (!rows[0] || Number(rows[0].is_ops)) throw fail('请选择 B 端公司')
  return { id: Number(rows[0].id), name: String(rows[0].name || '').slice(0, 80) }
}

async function assertMerchantAccess(admin, mchid) {
  if (!admin || isOpsAdmin(admin)) return
  const rows = await q('SELECT organization_id, created_by FROM wx_coupon_merchant WHERE sub_mchid=? LIMIT 1', [mchid])
  if (!rows[0]) return
  rbac.assertOwnedRow(admin, rows[0], '商户')
}

async function listMerchants(admin) {
  const params = []
  let sql = 'SELECT * FROM wx_coupon_merchant'
  const where = []
  if (admin) {
    const scope = rbac.resolveDataScope(admin)
    if (!scope.all) {
      where.push('organization_id=?')
      params.push(scope.organizationId)
      if (scope.createdBy) {
        where.push('created_by=?')
        params.push(scope.createdBy)
      }
    }
  }
  if (where.length) sql += ` WHERE ${where.join(' AND ')}`
  sql += ' ORDER BY updated_at DESC LIMIT 500'
  const rows = await q(sql, params)
  let organizations = []
  if (!admin || isOpsAdmin(admin)) {
    organizations = await q(
      'SELECT id, name FROM cms_organization WHERE is_ops=0 AND status=? ORDER BY id ASC',
      ['active']
    )
  }
  return {
    list: rows.map(mapMerchant),
    organizations: organizations.map((row) => ({ id: Number(row.id), name: row.name || '' }))
  }
}

async function saveMerchant(body = {}, admin) {
  const existingMch = await q('SELECT created_by FROM wx_coupon_merchant WHERE sub_mchid=? LIMIT 1', [
    String(body.mchid || body.subMchid || body.sub_mchid || '').trim()
  ])
  const input = merchantInput(body, { requireConfirm: !existingMch[0] })
  await assertMerchantAccess(admin, input.mchid)
  const org = await organizationForMerchant(admin, body)
  const now = Date.now()
  const createdBy = existingMch[0]
    ? (Number(existingMch[0].created_by) || Number(admin && admin.id) || 0)
    : (Number(admin && admin.id) || 0)
  await q(
    `INSERT INTO wx_coupon_merchant
       (sub_mchid, name, stall_name, contact, phone, organization_id, organization_name,
        entry_type, pay_mode, biz_admin_wechat, store_qr_ready, formal_open_channel, logo,
        status, note, created_by, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE name=VALUES(name), stall_name=VALUES(stall_name),
       contact=VALUES(contact), phone=VALUES(phone), organization_id=VALUES(organization_id),
       organization_name=VALUES(organization_name),
       entry_type=VALUES(entry_type), pay_mode=VALUES(pay_mode),
       biz_admin_wechat=VALUES(biz_admin_wechat), store_qr_ready=VALUES(store_qr_ready),
       formal_open_channel=VALUES(formal_open_channel), logo=VALUES(logo),
       status=VALUES(status), note=VALUES(note),
       created_by=IF(created_by=0, VALUES(created_by), created_by),
       updated_at=VALUES(updated_at)`,
    [
      input.mchid, input.name, input.stallName, input.contact, input.phone,
      org.id, org.name,
      input.entryType, input.payMode, input.bizAdminWechat, input.storeQrReady, input.formalOpenChannel,
      input.logo,
      input.status, input.note, createdBy, now
    ]
  )
  const rows = await q('SELECT * FROM wx_coupon_merchant WHERE sub_mchid=? LIMIT 1', [input.mchid])
  return mapMerchant(rows[0])
}

async function removeMerchant(subMchid, admin) {
  const id = String(subMchid || '').trim()
  if (!id) throw fail('缺少商户号')
  await assertMerchantAccess(admin, id)
  if (admin && !isOpsAdmin(admin)) {
    const rows = await q('SELECT organization_id FROM wx_coupon_merchant WHERE sub_mchid=? LIMIT 1', [id])
    if (!rows[0]) throw fail('商户不存在', 404)
  }
  await q('DELETE FROM wx_coupon_merchant WHERE sub_mchid=?', [id])
  return { ok: true }
}

/** 一行一个：商户号,商户名称,档口名称,联系人,手机[,备注]。五项都必填。须为已开通的微信支付商户号。 */
async function saveMerchantsBulk(body = {}, admin) {
  const confirmed = body.confirmMerchantReady === true || body.confirm_merchant_ready === true || body.confirmMerchantReady === 'true'
  if (!confirmed) throw fail('请确认名单内商家均已开通微信支付商户号（非个人收款码）')
  const text = String(body.text || body.raw || '')
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (!lines.length) throw fail('请粘贴商户资料，一行一个')
  let saved = 0
  let skipped = 0
  for (const line of lines) {
    if (/^商户号/.test(line) || /^mchid/i.test(line)) {
      skipped += 1
      continue
    }
    const parts = line.split(/[,，\t]/).map((part) => part.trim())
    if (parts.length < 5) {
      skipped += 1
      continue
    }
    try {
      await saveMerchant({
        mchid: parts[0],
        name: parts[1],
        stallName: parts[2],
        contact: parts[3],
        phone: parts[4],
        note: parts[5] || '',
        organizationId: body.organizationId,
        entryType: body.entryType || body.entry_type || 'formal_mch',
        payMode: body.payMode || body.pay_mode || '',
        storeQrReady: body.storeQrReady === true || body.store_qr_ready === true || body.storeQrReady === 1 || body.storeQrReady === '1',
        formalOpenChannel: body.formalOpenChannel || body.formal_open_channel || 'merchant_assistant',
        confirmMerchantReady: true
      }, admin)
      saved += 1
    } catch (err) {
      if (err && err.status === 403) throw err
      skipped += 1
    }
  }
  if (!saved) throw fail('没有读到完整商户。每行：商户号,商户名称,档口名称,联系人,手机')
  return { ok: true, saved, skipped }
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

async function expireStalePendingReceives(openid, stockId) {
  const staleBefore = Date.now() - 15 * 60 * 1000
  await q(
    `UPDATE wx_coupon_receive SET send_result='EXPIRED', raw_json=CONCAT(IFNULL(raw_json,''),'')
     WHERE openid=? AND stock_id=? AND send_result IN ('PENDING','') AND receive_time<?`,
    [openid, stockId, staleBefore]
  )
}

async function userReceivedToday(openid, stockId) {
  const { start, end } = dayBounds()
  // 仅 SUCCESS 计入今日已领；放弃插件弹窗的 PENDING 不占名额（超时自动 EXPIRED）
  await expireStalePendingReceives(openid, stockId)
  const rows = await q(
    `SELECT COUNT(1) AS n FROM wx_coupon_receive
     WHERE openid=? AND stock_id=? AND receive_time>=? AND receive_time<=?
       AND send_result='SUCCESS'`,
    [openid, stockId, start, end]
  )
  return Number(rows[0] && rows[0].n) || 0
}

/** 同一微信用户 + 同一批次：历史成功领取次数（终身限领） */
async function userReceivedStock(openid, stockId) {
  const oid = String(openid || '').trim()
  const sid = String(stockId || '').trim()
  if (!oid || !sid) return 0
  await expireStalePendingReceives(oid, sid)
  const rows = await q(
    `SELECT COUNT(1) AS n FROM wx_coupon_receive
     WHERE openid=? AND stock_id=? AND send_result='SUCCESS'`,
    [oid, sid]
  )
  return Number(rows[0] && rows[0].n) || 0
}

function formatShanghaiTime(ms) {
  const n = Number(ms) || 0
  if (!n) return ''
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  })
  const p = Object.fromEntries(fmt.formatToParts(new Date(n)).map((part) => [part.type, part.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`
}

/** 批次累计成功领取数（用于判断是否发完） */
async function stockClaimedTotal(stockId) {
  const id = String(stockId || '').trim()
  if (!id) return 0
  const rows = await q(
    `SELECT COUNT(1) AS n FROM wx_coupon_receive WHERE stock_id=? AND send_result='SUCCESS'`,
    [id]
  )
  return Number(rows[0] && rows[0].n) || 0
}

/**
 * 本活动可计入「已核销」的商户号：优先批次 stall_mchids，空则回落公司下启用核销商户。
 * 只统计这些商户上的消费，避免非本后台档口核销进 B 端账。
 */
async function allowedRedeemMchids(act) {
  const stalls = Array.isArray(act && act.stallMchids)
    ? act.stallMchids
    : parseStallList(act && (act.stall_mchids || act.stallMchids))
  if (stalls.length) return [...new Set(stalls.map(String))]
  const orgId = Number(act && (act.organizationId || act.organization_id)) || 0
  return activeMerchantIds(orgId)
}

/**
 * 领券页「查看可用商户」：按活动可用档口归属，列出 B 端公司名称（去重）。
 * 无 activityId 时汇总今日可领活动的可用公司。
 */
async function listAvailableCompanies(query = {}) {
  const activityId = String(query.activityId || query.id || query.a || '').trim()
  let acts = []
  if (activityId) {
    const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [activityId])
    const act = mapActivity(rows[0])
    if (act) acts = [act]
  } else {
    acts = (await listActivities({ status: 'on' })).list.filter((item) => {
      const st = String(item.wxStatus || '').toLowerCase()
      return item.window !== 'ended' && (st === 'running' || st === 'paused' || st === 'stoped' || st === 'stopped')
    })
  }
  const companyMap = new Map()
  const needOrgIds = new Set()
  const pendingRows = []
  for (const act of acts) {
    const mchids = await allowedRedeemMchids(act)
    if (mchids.length) {
      const ph = mchids.map(() => '?').join(',')
      const rows = await q(
        `SELECT sub_mchid, name, stall_name, organization_id, organization_name, status
         FROM wx_coupon_merchant WHERE sub_mchid IN (${ph})`,
        mchids
      )
      for (const row of rows) {
        if (row.status === 'off') continue
        pendingRows.push({ row, act })
        const orgId = Number(row.organization_id) || Number(act.organizationId) || 0
        if (orgId && !String(row.organization_name || '').trim()) needOrgIds.add(orgId)
      }
    }
    const orgId = Number(act.organizationId) || 0
    if (orgId) needOrgIds.add(orgId)
  }
  const orgNameMap = {}
  if (needOrgIds.size) {
    const ids = [...needOrgIds]
    const ph = ids.map(() => '?').join(',')
    const orgs = await q(`SELECT id, name FROM cms_organization WHERE id IN (${ph})`, ids)
    for (const org of orgs) orgNameMap[Number(org.id)] = String(org.name || '').trim()
  }
  for (const { row, act } of pendingRows) {
    const orgId = Number(row.organization_id) || Number(act.organizationId) || 0
    let name = String(row.organization_name || '').trim() || orgNameMap[orgId] || ''
    if (!name) name = String(row.name || row.stall_name || '').trim()
    if (!name) continue
    const key = orgId ? `org_${orgId}` : `name_${name}`
    if (!companyMap.has(key)) {
      companyMap.set(key, { id: key, name, organizationId: orgId, merchantCount: 1 })
    } else {
      companyMap.get(key).merchantCount += 1
    }
  }
  for (const act of acts) {
    const orgId = Number(act.organizationId) || 0
    if (!orgId || companyMap.has(`org_${orgId}`)) continue
    const name = orgNameMap[orgId]
    if (!name) continue
    companyMap.set(`org_${orgId}`, { id: `org_${orgId}`, name, organizationId: orgId, merchantCount: 0 })
  }
  const list = [...companyMap.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-CN'))
  return {
    ok: true,
    title: '可用商户',
    tip: '本券仅可在以下指定商户付款时自动抵扣',
    list,
    count: list.length
  }
}

/** 已领取未核销、仍在有效期内的面额合计（占用预留，释放时不可全退） */
async function outstandingClaimCent(stockId, now = Date.now()) {
  const id = String(stockId || '').trim()
  if (!id) return { count: 0, cent: 0 }
  const rows = await q(
    `SELECT COUNT(1) AS n, IFNULL(SUM(r.face_amount),0) AS cent
     FROM wx_coupon_receive r
     LEFT JOIN wx_coupon_redeem d ON d.coupon_id = r.coupon_id
     WHERE r.stock_id=? AND r.send_result='SUCCESS' AND d.id IS NULL
       AND (IFNULL(r.expire_time,0)=0 OR r.expire_time>?)`,
    [id, now]
  )
  return {
    count: Number(rows[0] && rows[0].n) || 0,
    cent: Number(rows[0] && rows[0].cent) || 0
  }
}

/** 仅本活动绑定商户上的核销补贴合计 */
async function boundConsumedCent(stockId, mchids) {
  const id = String(stockId || '').trim()
  if (!id) return 0
  const list = (mchids || []).map(String).filter(Boolean)
  if (!list.length) {
    const rows = await q(
      `SELECT IFNULL(SUM(other_contribute),0) AS n FROM wx_coupon_redeem
       WHERE stock_id=? AND IFNULL(budget_counted,1)=1`,
      [id]
    )
    return Number(rows[0] && rows[0].n) || 0
  }
  const ph = list.map(() => '?').join(',')
  const rows = await q(
    `SELECT IFNULL(SUM(other_contribute),0) AS n FROM wx_coupon_redeem
     WHERE stock_id=? AND sub_mchid IN (${ph}) AND IFNULL(budget_counted,1)=1`,
    [id, ...list]
  )
  return Number(rows[0] && rows[0].n) || 0
}

/** 列表附加：已领取 / 绑定商户已核销 / 未核销占用 */
async function attachCouponUsageStats(list) {
  const acts = (list || []).filter((a) => a && a.stockId)
  if (!acts.length) return list
  const stockIds = [...new Set(acts.map((a) => a.stockId))]
  const ph = stockIds.map(() => '?').join(',')
  const now = Date.now()
  const [claimRows, outstandingRows, redeemRows] = await Promise.all([
    q(
      `SELECT stock_id, COUNT(1) AS n, IFNULL(SUM(face_amount),0) AS cent
       FROM wx_coupon_receive WHERE stock_id IN (${ph}) AND send_result='SUCCESS' GROUP BY stock_id`,
      stockIds
    ),
    q(
      `SELECT r.stock_id, COUNT(1) AS n, IFNULL(SUM(r.face_amount),0) AS cent
       FROM wx_coupon_receive r
       LEFT JOIN wx_coupon_redeem d ON d.coupon_id = r.coupon_id
       WHERE r.stock_id IN (${ph}) AND r.send_result='SUCCESS' AND d.id IS NULL
         AND (IFNULL(r.expire_time,0)=0 OR r.expire_time>?)
       GROUP BY r.stock_id`,
      [...stockIds, now]
    ),
    q(
      `SELECT stock_id, sub_mchid, IFNULL(SUM(other_contribute),0) AS cent
       FROM wx_coupon_redeem
       WHERE stock_id IN (${ph}) AND IFNULL(budget_counted,1)=1
       GROUP BY stock_id, sub_mchid`,
      stockIds
    )
  ])
  const claimMap = Object.fromEntries(
    (claimRows || []).map((r) => [r.stock_id, { count: Number(r.n) || 0, cent: Number(r.cent) || 0 }])
  )
  const outMap = Object.fromEntries(
    (outstandingRows || []).map((r) => [r.stock_id, { count: Number(r.n) || 0, cent: Number(r.cent) || 0 }])
  )
  const redeemByStock = {}
  for (const r of redeemRows || []) {
    if (!redeemByStock[r.stock_id]) redeemByStock[r.stock_id] = []
    redeemByStock[r.stock_id].push({ mchid: String(r.sub_mchid || ''), cent: Number(r.cent) || 0 })
  }
  const orgMchidCache = {}
  for (const act of acts) {
    let mchids = Array.isArray(act.stallMchids) ? act.stallMchids.map(String).filter(Boolean) : []
    if (!mchids.length) {
      const orgId = Number(act.organizationId) || 0
      if (!orgMchidCache[orgId]) orgMchidCache[orgId] = await activeMerchantIds(orgId)
      mchids = orgMchidCache[orgId] || []
    }
    const allowed = new Set(mchids)
    const parts = redeemByStock[act.stockId] || []
    const bound = parts.reduce((sum, row) => {
      if (!allowed.size || allowed.has(row.mchid)) return sum + row.cent
      return sum
    }, 0)
    const claimed = claimMap[act.stockId] || { count: 0, cent: 0 }
    const outstanding = outMap[act.stockId] || { count: 0, cent: 0 }
    act.claimedCount = claimed.count
    act.claimedCent = claimed.cent
    act.outstandingClaimCount = outstanding.count
    act.outstandingClaimCent = outstanding.cent
    act.boundConsumedCent = bound
    act.consumedCent = bound
    try {
      await q('UPDATE wx_coupon_activity SET consumed_cent=?, updated_at=? WHERE id=? AND consumed_cent<>?', [
        bound,
        Date.now(),
        act.id,
        bound
      ])
    } catch (_) {}
  }
  return list
}

function stockSoldOut(act, claimedTotal) {
  const st = String((act && act.wxStatus) || '').toLowerCase()
  if (st === 'stoped' || st === 'stopped') return true
  const max = Number(act && act.maxCoupons) || 0
  if (max > 0 && Number(claimedTotal) >= max) return true
  return false
}

async function todaySubsidyCent(organizationId = 0) {
  const { start, end } = dayBounds()
  const orgId = Number(organizationId) || 0
  if (orgId) {
    const rows = await q(
      `SELECT IFNULL(SUM(r.other_contribute),0) AS n
       FROM wx_coupon_redeem r
       INNER JOIN wx_coupon_activity a ON a.stock_id=r.stock_id
       WHERE a.organization_id=? AND r.redeem_time>=? AND r.redeem_time<=?
         AND IFNULL(r.budget_counted,1)=1`,
      [orgId, start, end]
    )
    return Number(rows[0] && rows[0].n) || 0
  }
  const rows = await q(
    `SELECT IFNULL(SUM(other_contribute),0) AS n FROM wx_coupon_redeem
     WHERE redeem_time>=? AND redeem_time<=? AND IFNULL(budget_counted,1)=1`,
    [start, end]
  )
  return Number(rows[0] && rows[0].n) || 0
}

async function userOrganizationId(openid) {
  if (!openid) return 0
  const rows = await q('SELECT organization_id FROM users WHERE openid=? LIMIT 1', [String(openid)])
  return Number(rows[0] && rows[0].organization_id) || 0
}

/**
 * 首页「可领的券」公开列表：启用且微信运营中的现金券（不必登录）。
 * 真正发券仍走 prepare/confirm，扫活动码会绑定公司。
 * 展示不因「开始时间晚几分钟」被挡空：未开始仍展示，canDraw=false。
 */
async function publicOfferList() {
  const pay = wxpay.status()
  const now = Date.now()
  const acts = (await listActivities({ status: 'on' })).list.filter((item) => {
    if (item.window === 'ended') return false
    const st = String(item.wxStatus || '').toLowerCase()
    return st === 'running' || st === 'paused' || st === 'stoped' || st === 'stopped'
  })
  const list = []
  for (const act of acts) {
    const claimStarted = act.claimWindow !== 'not_started'
    const running = String(act.wxStatus || '').toLowerCase() === 'running'
    const claimedTotal = await stockClaimedTotal(act.stockId)
    const soldOut = stockSoldOut(act, claimedTotal)
    const claimBegin = Number(act.claimBeginTime) || Number(act.availableBeginTime) || 0
    list.push({
      id: act.id,
      name: act.name,
      stockId: act.stockId,
      faceYuan: act.faceYuan,
      thresholdYuan: act.thresholdYuan,
      displayTitle: act.displayTitle || act.name,
      displayHint: soldOut
        ? '今日已发完，明天再来'
        : !claimStarted
          ? (() => {
              const mins = Math.max(1, Math.ceil((claimBegin - now) / 60000))
              return mins <= 60 ? `即将开始（约 ${mins} 分钟）` : '即将开始领取'
            })()
          : !running
            ? '批次暂停发放中'
            : act.useNotStarted
              ? '可先领，到可用时间后支付抵扣'
              : act.displayHint || '扫码结账抵现',
      organizationId: act.organizationId,
      canDraw: !soldOut && !!act.canIssue,
      soldOut,
      claimedTotal,
      maxCoupons: Number(act.maxCoupons) || 0,
      claimBeginTime: claimBegin,
      claimEndTime: Number(act.claimEndTime) || Number(act.availableEndTime) || 0,
      availableBeginTime: act.availableBeginTime || 0,
      availableEndTime: act.availableEndTime || 0,
      useNotStarted: !!act.useNotStarted,
      statusEffective: act.statusEffective,
      wxStatusEffective: act.wxStatusEffective
    })
  }
  return {
    ok: true,
    title: '可领现金券',
    hint: '扫档口收款码付款时自动抵扣；订单金额须满门槛，每笔仅用 1 张券',
    pluginReady: pay.pluginReady,
    list,
    count: list.length,
    ymd: todayYmd()
  }
}

/**
 * 小程序领券页可领列表：与首页 /api/public/wx-coupons 同一批活动（启用 + 微信运营态、未整批过期）。
 * 登录后额外叠加每人限领 / 熔断，导致 canDraw 差异，但条数应对齐首页与后台启用中批次。
 */
async function todayOffer(openid) {
  const pay = wxpay.status()
  const organizationId = await userOrganizationId(openid)
  const aliveWx = (item) => {
    const st = String(item.wxStatus || '').toLowerCase()
    return st === 'running' || st === 'paused' || st === 'stoped' || st === 'stopped'
  }
  // 与 publicOfferList 一致：不按用户公司收窄，避免首页数量 ≠ 详情数量
  const acts = (await listActivities({ status: 'on' })).list.filter(
    (item) => aliveWx(item) && item.window !== 'ended'
  )
  const now = Date.now()
  const fuseLines = acts.map((a) => a.budgetFuseCent).filter((n) => n > 0)
  const fuse = fuseLines.length ? Math.min(...fuseLines) : 0
  const subsidy = organizationId ? await todaySubsidyCent(organizationId) : 0
  const fused = organizationId > 0 && fuse > 0 && subsidy >= fuse

  const tiers = []
  for (const act of acts) {
    const useBegin = Number(act.availableBeginTime) || 0
    const useEnd = Number(act.availableEndTime) || 0
    const claimBegin = Number(act.claimBeginTime) || useBegin
    const claimEnd = Number(act.claimEndTime) || useEnd
    const claimNotStarted = act.claimWindow === 'not_started'
    const claimEnded = act.claimWindow === 'ended'
    const useEnded = act.useWindow === 'ended'
    const got = openid ? await userReceivedStock(openid, act.stockId) : 0
    const perUser = Math.max(1, Number(act.perUserLimit) || 1)
    const hitLimit = got >= perUser
    const claimedTotal = await stockClaimedTotal(act.stockId)
    const soldOut = fused || stockSoldOut(act, claimedTotal)
    const wxRunning = String(act.wxStatus || '').toLowerCase() === 'running'
    const canDraw = !soldOut && !!act.canIssue && !hitLimit
    let reason = ''
    if (soldOut) reason = '已领完'
    else if (useEnded || act.statusEffective === 'expired') reason = '批次已过期'
    else if (claimNotStarted) {
      const mins = Math.max(1, Math.ceil((claimBegin - now) / 60000))
      reason = mins <= 60 ? `即将开始（约 ${mins} 分钟）` : '即将开始领取'
    } else if (claimEnded) reason = '领取已结束'
    else if (hitLimit) reason = '已领取'
    else if (act.status === 'off') reason = '活动已停用'
    else if (!wxRunning) reason = '批次未在运行'
    else if (canDraw && act.useNotStarted) reason = '可先领，到可用时间后支付抵扣'
    tiers.push({
      id: act.id,
      name: act.name,
      stockId: act.stockId,
      faceYuan: act.faceYuan,
      thresholdYuan: act.thresholdYuan,
      displayTitle: act.displayTitle || act.name,
      displayHint: act.displayHint,
      organizationId: act.organizationId || 0,
      probabilityWeight: 100,
      claimedByMe: got,
      claimedToday: got,
      claimedTotal,
      maxCoupons: Number(act.maxCoupons) || 0,
      perUserLimit: act.perUserLimit,
      canDraw,
      soldOut,
      claimBeginTime: claimBegin,
      claimEndTime: claimEnd,
      availableBeginTime: useBegin,
      availableEndTime: useEnd,
      useNotStarted: !!act.useNotStarted,
      statusEffective: act.statusEffective,
      wxStatusEffective: act.wxStatusEffective,
      reason
    })
  }

  const drawable = tiers.filter((t) => t.canDraw)
  return {
    ok: true,
    title: '领取现金券',
    hint: fused
      ? '今日优惠已达上限，明天再来'
      : !tiers.length
        ? '暂无可领现金券，请稍后再来或联系市场工作人员'
        : '扫档口收款码付款时自动抵扣；订单金额须满门槛，每笔支付仅用 1 张券',
    pluginReady: pay.pluginReady,
    payHint: pay.hint,
    fused,
    subsidyYuan: subsidy / 100,
    fuseYuan: fuse / 100,
    open: drawable.length > 0,
    tiers,
    count: tiers.length,
    organizationId: organizationId || 0,
    ymd: todayYmd()
  }
}

/**
 * 抽档并签发插件参数（不直接发券；用户点官方组件后才真正入账）。
 * 返回 send_coupon_params / sign / send_coupon_merchant。
 */
async function prepareClaim(openid, body = {}) {
  if (!openid) throw fail('请先登录后再领取', 401)
  // 扫活动码进入：无渠道则绑定活动公司；已有错误渠道给出可行动提示
  const wantActivityId = String(body.activityId || body.activity_id || '').trim()
  const fromQr = String(body.scene || '') === 'qr' || !!wantActivityId
  if (wantActivityId) {
    const wantRows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [wantActivityId])
    const wantAct = mapActivity(wantRows[0])
    if (wantAct && wantAct.organizationId) {
      const userOrgId0 = await userOrganizationId(openid)
      if (!userOrgId0) {
        const users = require('./users')
        await users.bindChannel(openid, {
          organizationId: wantAct.organizationId,
          force: false
        })
      } else if (Number(userOrgId0) !== Number(wantAct.organizationId) && fromQr) {
        return {
          ok: false,
          message: '当前账号已绑定其他市场渠道，请用未绑定过渠道的微信扫该公司领取码，或联系工作人员处理',
          offer: await todayOffer(openid)
        }
      }
    }
  }

  const offer = await todayOffer(openid)
  if (!offer.open) {
    const anySold = (offer.tiers || []).some((t) => t.soldOut)
    return {
      ok: false,
      message: offer.fused || anySold ? '明天再来' : '今日暂无可领优惠',
      offer
    }
  }
  const drawable = offer.tiers.filter((t) => t.canDraw)
  let picked = null
  if (wantActivityId || body.stockId) {
    picked = drawable.find(
      (t) => t.id === wantActivityId || t.stockId === String(body.stockId || '')
    )
    if (!picked) {
      const wanted = (offer.tiers || []).find(
        (t) => t.id === wantActivityId || t.stockId === String(body.stockId || '')
      )
      if (wanted && wanted.soldOut) {
        return { ok: false, message: '明天再来', offer }
      }
      return { ok: false, message: '该活动暂不可领（未启用、已领过或不在有效期）', offer }
    }
  }
  if (!picked) picked = pickByWeight(drawable)
  if (!picked) return { ok: false, message: '当前没有可领取的优惠券', offer }

  const actRows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [picked.id])
  const act = mapActivity(actRows[0])
  if (!act) return { ok: false, message: '活动不存在' }
  if (act.window === 'ended' || act.statusEffective === 'expired') {
    return { ok: false, message: '该批次已过期，请领取其它优惠券', offer }
  }
  if (act.status === 'off') return { ok: false, message: '活动已停用，暂不可领取' }
  if (!act.canIssue) {
    return {
      ok: false,
      message:
        act.claimWindow === 'not_started'
          ? '还未到领取时间'
          : act.claimWindow === 'ended'
            ? '领取时间已结束'
            : act.useWindow === 'ended'
              ? '批次已过期'
              : '该活动暂不可领（未启用或微信未运营）',
      offer
    }
  }
  const already = await userReceivedStock(openid, act.stockId)
  const perUser = Math.max(1, Number(act.perUserLimit) || 1)
  if (already >= perUser) {
    return { ok: false, message: '您已领取过该优惠券', offer: await todayOffer(openid) }
  }
  const userOrgId = await userOrganizationId(openid)
  if (!userOrgId || Number(act.organizationId) !== userOrgId) {
    return { ok: false, message: '当前渠道无此优惠，请扫描该公司领取码进入', offer }
  }

  await expireStalePendingReceives(openid, act.stockId)
  const pendingRows = await q(
    `SELECT * FROM wx_coupon_receive
     WHERE openid=? AND stock_id=? AND send_result='PENDING'
     ORDER BY receive_time DESC LIMIT 1`,
    [openid, act.stockId]
  )
  if (pendingRows[0] && pendingRows[0].out_request_no) {
    const createMch = wxpay.createCouponMerchant()
    const outRequestNo = pendingRows[0].out_request_no
    const signed = wxpay.signSendCouponParams([
      { stock_id: act.stockId, out_request_no: outRequestNo, create_coupon_merchant: createMch }
    ])
    return {
      ok: true,
      message: `可领取 ${act.faceYuan} 元券`,
      reusedPending: true,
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
    message: `可领取 ${act.faceYuan} 元券`,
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
    // DUPREQUEST：官方已用该 out_request_no 发过券，按成功落库
    const ok =
      code === 'SUCCESS' ||
      code === 'OK' ||
      code === 'DUPREQUEST' ||
      (!!couponId && !code)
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
  const now = Date.now()
  const rows = await q(
    `SELECT r.*, a.name AS activity_name, a.display_title, a.threshold, a.stall_mchids,
            a.available_end_time AS activity_end_time
     FROM wx_coupon_receive r
     LEFT JOIN wx_coupon_activity a ON a.id=r.activity_id
     WHERE r.openid=? AND r.send_result='SUCCESS'
     ORDER BY r.receive_time DESC LIMIT 80`,
    [openid]
  )
  // activity_id 缺失时按 stock 补活动截止时间
  const needStock = [
    ...new Set(
      rows
        .filter((r) => !(Number(r.activity_end_time) || Number(r.expire_time)) && r.stock_id)
        .map((r) => String(r.stock_id))
    )
  ]
  const endByStock = {}
  const nameByStock = {}
  const thByStock = {}
  if (needStock.length) {
    const ph = needStock.map(() => '?').join(',')
    try {
      const acts = await q(
        `SELECT stock_id, name, display_title, threshold, available_end_time
         FROM wx_coupon_activity WHERE stock_id IN (${ph}) ORDER BY updated_at DESC`,
        needStock
      )
      for (const act of acts) {
        const sid = String(act.stock_id || '')
        if (!sid || endByStock[sid] != null) continue
        endByStock[sid] = Number(act.available_end_time) || 0
        nameByStock[sid] = act.display_title || act.name || ''
        thByStock[sid] = Number(act.threshold) || 0
      }
    } catch (_) {}
  }

  // 若核销表有记录但 receive.use_status 未写上，补成已使用
  const couponIds = rows.map((r) => String(r.coupon_id || '').trim()).filter(Boolean)
  const usedSet = new Set()
  if (couponIds.length) {
    const ph = couponIds.map(() => '?').join(',')
    try {
      const redeemed = await q(
        `SELECT DISTINCT coupon_id FROM wx_coupon_redeem WHERE coupon_id IN (${ph})`,
        couponIds
      )
      for (const item of redeemed) {
        if (item && item.coupon_id) usedSet.add(String(item.coupon_id))
      }
    } catch (_) {}
  }

  const list = []
  for (const row of rows) {
    const sid = String(row.stock_id || '')
    const couponId = String(row.coupon_id || '').trim()
    const expireTime =
      Number(row.expire_time) || Number(row.activity_end_time) || Number(endByStock[sid]) || 0
    const rawUse = String(row.use_status || '').toLowerCase()
    let status = 'claimed'
    let statusText = '已领取'
    if (rawUse === 'used' || (couponId && usedSet.has(couponId))) {
      status = 'used'
      statusText = '已使用'
    } else if (rawUse === 'expired' || (expireTime > 0 && now > expireTime)) {
      status = 'expired'
      statusText = '已过期'
      if (rawUse !== 'expired' && rawUse !== 'used') {
        try {
          await q(`UPDATE wx_coupon_receive SET use_status='expired' WHERE id=? AND IFNULL(use_status,'')=''`, [
            row.id
          ])
        } catch (_) {}
      }
    }
    const thresholdYuan = (Number(row.threshold) || Number(thByStock[sid]) || 0) / 100
    list.push({
      id: row.id,
      activityId: row.activity_id || '',
      couponId,
      stockId: row.stock_id,
      faceYuan: (Number(row.face_amount) || 0) / 100,
      thresholdYuan,
      name: row.display_title || row.activity_name || nameByStock[sid] || '',
      receiveTime: Number(row.receive_time) || 0,
      receiveText: formatShanghaiTime(row.receive_time),
      effectiveTime: Number(row.effective_time) || 0,
      expireTime,
      expireText: formatShanghaiTime(expireTime),
      scene: row.scene || '',
      useStatus: status,
      status,
      statusText,
      redeemTip: `满 ${thresholdYuan} 元，扫档口商家收款码自动抵扣`
    })
  }

  const claimed = list.filter((item) => item.status === 'claimed')
  const used = list.filter((item) => item.status === 'used')
  const expired = list.filter((item) => item.status === 'expired')
  return {
    // 官方：商户不能主动核销；付款码被扫时系统自动选最优券抵扣
    redeemGuide: {
      auto: true,
      title: '付款自动抵扣',
      steps: [
        '到已登记档口扫「微信支付商家收款码」（勿用个人收款码）',
        '订单金额须 ≥ 券门槛；系统自动抵扣，一般无需手动选券',
        '须用领券的同一微信账号付款；每笔仅用 1 张'
      ]
    },
    list,
    claimed,
    used,
    expired,
    count: list.length,
    claimedCount: claimed.length,
    usedCount: used.length,
    expiredCount: expired.length
  }
}

/**
 * 核销自查：对照微信批次可用商户 vs 本地登记，解释为何付款不出现券。
 * 官方：仅 available_merchants 内商户的交易才能自动核销；商户无法主动核销。
 */
async function diagnoseRedeem(activityId) {
  const id = String(activityId || '').trim()
  if (!id) throw fail('缺少活动 id')
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [id])
  const act = mapActivity(rows[0])
  if (!act) throw fail('活动不存在', 404)
  const pay = wxpay.status()
  const localMerchants = act.stallMchids || []
  let wxMerchants = []
  let wxError = ''
  let stockDetail = null
  if (act.stockId && pay.apiReady) {
    try {
      stockDetail = await fetchWxStock(pay, act.stockId)
    } catch (err) {
      wxError = (err && err.message) || '查询批次失败'
    }
    try {
      const page = await wxpay.apiV3(
        'GET',
        `/v3/marketing/favor/stocks/${encodeURIComponent(act.stockId)}/merchants?offset=0&limit=50&stock_creator_mchid=${encodeURIComponent(pay.mchId)}`
      )
      wxMerchants = [].concat((page && page.data) || []).map(String)
    } catch (err) {
      if (!wxError) wxError = (err && err.message) || '查询可用商户失败'
    }
  }
  const missingOnWx = localMerchants.filter((m) => wxMerchants.length && wxMerchants.indexOf(m) < 0)
  const onlyLocal = localMerchants.filter((m) => wxMerchants.indexOf(String(m)) < 0)
  const tips = [
    '重要：付款时小程序/本后台不会调用「卡包券」接口；抵扣完全由微信支付在收银环节自动匹配。支付页没出现优惠，说明微信侧未命中本批次。',
    '官方规则：用户领券入账后，仅当收款商户号 ∈ 该批次 available_merchants，且订单金额 ≥ 门槛、同一微信账号、券在有效期内时，才会自动核销。',
    '可用商户必须是微信支付「商户号」（约 8～10 位数字）。「经营收款码 / 经营账户」不是商户号，不能写入 available_merchants，扫经营码付款时代金券不会自动抵扣。',
    '「微信收款商业版」已暂停新增；若档口只有经营收款码、没有商户号，请改走：微信搜「微信支付商家助手」或 pay.weixin.qq.com 注册正式商户号，再用该号下的商家静态收款码收款。',
    '静态商家码可以核销：官方代金券就是「领券进卡包 → 扫可用商户号下的收款码 → 支付时自动抵扣」。关键：码背后的商户号必须已在本批次可用名单里。',
    '后台「编辑」改可核销商户只改本地库，不会回写微信；名单不对请重建活动，或在微信侧给该批次补可用商户后再测。'
  ]
  if (missingOnWx.length || (localMerchants.length && wxMerchants.length && onlyLocal.length)) {
    tips.unshift(
      `本地有但微信批次名单缺失的商户：${(missingOnWx.length ? missingOnWx : onlyLocal).join('、')}。支付到这些商户时必然原价，不会出现优惠。`
    )
  }
  if (!localMerchants.length) {
    tips.unshift('本活动未登记可核销商户，付款时必然无法用券。')
  }
  if (wxMerchants.length && !localMerchants.length) {
    tips.unshift('微信批次已有可用商户，但本地未登记；请以微信名单为准核对实际收款商户号。')
  }
  return {
    ok: true,
    activityId: act.id,
    stockId: act.stockId,
    faceYuan: act.faceYuan,
    thresholdYuan: act.thresholdYuan,
    localMerchants,
    wxMerchants,
    missingOnWx,
    note:
      '支付过程不经过本服务钱包接口；请用「微信批次可用商户」对比实际收款商户号（微信收款商业版商家信息里的商户号）。',
    wxStatus: (stockDetail && (stockDetail.status || stockDetail.stock_status)) || act.wxStatus,
    wxError: wxError || undefined,
    tips
  }
}

async function ingestRedeems(items, source = 'notify') {
  const now = Date.now()
  let inserted = 0
  let skipped = 0
  let ignoredOffStall = 0
  for (const item of items || []) {
    const couponId = String(item.couponId || '').trim()
    const transactionId = String(item.transactionId || '').trim()
    if (!couponId || !transactionId) {
      skipped += 1
      continue
    }
    const stockId = String(item.stockId || '')
    const subMchid = String(item.subMchid || '').trim()
    let budgetCounted = 1
    let actRow = null
    if (stockId) {
      const acts = await q('SELECT * FROM wx_coupon_activity WHERE stock_id=? LIMIT 1', [stockId])
      actRow = acts[0] || null
      if (actRow) {
        const mapped = mapActivity(actRow)
        const allowed = await allowedRedeemMchids(mapped)
        if (allowed.length && subMchid && !allowed.includes(subMchid)) {
          budgetCounted = 0
          ignoredOffStall += 1
        }
      }
    }
    let subsidy = Number(item.otherContribute) || 0
    if (subsidy <= 0 && Number(item.discountAmount) > 0 && budgetCounted) {
      // 制券方出资场景：other_contribute 偶发为 0 时用面额计入本后台已核销
      subsidy = Number(item.discountAmount) || 0
    }
    const id = `wxr_${crypto.createHash('sha1').update(`${couponId}|${transactionId}`).digest('hex').slice(0, 20)}`
    try {
      await q(
        `INSERT INTO wx_coupon_redeem
         (id, coupon_id, transaction_id, openid, sub_mchid, stock_id,
          order_amount, discount_amount, other_contribute, wxpay_contribute, merchant_contribute,
          payer_total, redeem_time, source, raw_json, budget_counted)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          id,
          couponId,
          transactionId,
          String(item.openid || ''),
          subMchid,
          stockId,
          Number(item.orderAmount) || 0,
          Number(item.discountAmount) || 0,
          subsidy,
          Number(item.wxpayContribute) || 0,
          Number(item.merchantContribute) || 0,
          Number(item.payerTotal) || 0,
          Number(item.redeemTime) || now,
          source,
          JSON.stringify(item.raw || item),
          budgetCounted
        ]
      )
      inserted += 1
      try {
        await q(`UPDATE wx_coupon_receive SET use_status='used', use_sub_mchid=? WHERE coupon_id=?`, [
          subMchid,
          couponId
        ])
      } catch (_) {}
      if (budgetCounted && subsidy > 0 && stockId && actRow && Number(actRow.organization_id)) {
        try {
          const orgWallet = require('./orgWallet')
          await orgWallet.consumeFromFrozen(actRow.organization_id, subsidy, id, '核销补贴（本后台绑定商户）')
          const nextFrozen = Math.max(0, (Number(actRow.frozen_cent) || 0) - subsidy)
          const nextConsumed = (Number(actRow.consumed_cent) || 0) + subsidy
          await q('UPDATE wx_coupon_activity SET frozen_cent=?, consumed_cent=?, updated_at=? WHERE id=?', [
            nextFrozen,
            nextConsumed,
            Date.now(),
            actRow.id
          ])
        } catch (walletErr) {
          console.error('[wx-coupon] redeem wallet sync failed', id, walletErr && walletErr.message)
        }
      } else if (!budgetCounted) {
        console.warn('[wx-coupon] redeem off-stall ignored for budget', stockId, subMchid, id)
      }
    } catch (err) {
      if (err && (err.code === 'ER_DUP_ENTRY' || String(err.message || '').indexOf('Duplicate') >= 0)) {
        skipped += 1
        continue
      }
      throw err
    }
  }
  if (inserted) await refreshDailyStat(todayYmd())
  return { ok: true, inserted, skipped, ignoredOffStall }
}

/** 营销事件核销回调。openid 缺失时用领券流水回填，保证能统计实际使用人数。 */
async function handlePayNotify(body, headers = {}) {
  // 最小防护：要求微信回调头 + 加密 resource（解密需 APIv3 密钥，无法伪造密文）
  const sig = String(headers['wechatpay-signature'] || headers['Wechatpay-Signature'] || '')
  const ts = String(headers['wechatpay-timestamp'] || headers['Wechatpay-Timestamp'] || '')
  const nonce = String(headers['wechatpay-nonce'] || headers['Wechatpay-Nonce'] || '')
  const hasCipher = !!(body && body.resource && body.resource.ciphertext)
  if (!hasCipher) {
    throw fail('核销回调缺少加密资源，已拒绝', 400)
  }
  if (!sig || !ts || !nonce) {
    throw fail('核销回调缺少微信签名头，已拒绝', 401)
  }
  const redeems = wxpay.extractCouponRedeems(body)
  if (!redeems.length) return { ok: true, inserted: 0, skipped: 0, message: '无代金券核销明细' }
  const stocks = new Set((await listActivities()).list.map((a) => a.stockId).filter(Boolean))
  if (!stocks.size) {
    console.error('[wx-coupon] notify rejected: no mapped activities')
    return { ok: false, inserted: 0, skipped: redeems.length, message: '系统未配置活动映射，已拒绝入账' }
  }
  const filtered = redeems.filter((item) => item.stockId && stocks.has(item.stockId))
  for (const item of filtered) {
    if (item.openid || !item.couponId) continue
    const rows = await q(
      'SELECT openid FROM wx_coupon_receive WHERE coupon_id=? AND send_result=? LIMIT 1',
      [item.couponId, 'SUCCESS']
    )
    if (rows[0]) item.openid = rows[0].openid
  }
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
              IFNULL(SUM(CASE WHEN IFNULL(budget_counted,1)=1 THEN other_contribute ELSE 0 END),0) AS subsidy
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

async function dashboard(query = {}, admin) {
  const ymd = String(query.date || todayYmd())
  await refreshDailyStat(ymd)
  const orgFilter = Number(query.organizationId || query.organization_id) || 0
  const scope = admin ? rbac.resolveDataScope(admin) : { all: true, organizationId: 0, createdBy: 0 }
  const scopedOrg = !scope.all ? scope.organizationId : orgFilter
  const orgClause = scopedOrg ? ' AND a.organization_id=?' : ''
  const creatorClause = !scope.all && scope.createdBy ? ' AND a.created_by=?' : ''
  const orgParams = scopedOrg ? [scopedOrg] : []
  if (!scope.all && scope.createdBy) orgParams.push(scope.createdBy)
  const stats = await q(
    `SELECT s.*, a.name AS activity_name, a.face_amount, a.probability_weight, a.status AS act_status,
            a.organization_id, a.available_begin_time, a.available_end_time, a.created_at AS activity_created_at
     FROM wx_coupon_daily_stat s
     LEFT JOIN wx_coupon_activity a ON a.stock_id=s.stock_id
     WHERE s.stat_date=?${orgClause}${creatorClause}
     ORDER BY s.subsidy_amount DESC`,
    [ymd].concat(orgParams)
  )
  const recentRecv = await q(
    `SELECT r.*, a.name AS activity_name FROM wx_coupon_receive r
     LEFT JOIN wx_coupon_activity a ON a.id=r.activity_id
     WHERE r.send_result='SUCCESS'${orgClause}${creatorClause}
     ORDER BY r.receive_time DESC LIMIT 30`,
    orgParams
  )
  const recentRedeem = scopedOrg
    ? await q(
      `SELECT r.* FROM wx_coupon_redeem r
       INNER JOIN wx_coupon_activity a ON a.stock_id=r.stock_id
       WHERE a.organization_id=?${scope.createdBy ? ' AND a.created_by=?' : ''}
       ORDER BY r.redeem_time DESC LIMIT 30`,
      scope.createdBy ? [scopedOrg, scope.createdBy] : [scopedOrg]
    )
    : await q(`SELECT * FROM wx_coupon_redeem ORDER BY redeem_time DESC LIMIT 30`)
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
      redeemRate: Number(row.redeem_rate) || 0,
      availableBeginTime: Number(row.available_begin_time) || 0,
      availableEndTime: Number(row.available_end_time) || 0,
      createdAt: Number(row.activity_created_at) || 0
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
    setupChecklist: setupChecklist(),
    organizationId: scopedOrg || 0
  }
}

async function releaseActivityRemain(activityId, admin) {
  if (!admin) throw fail('未登录', 401)
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [String(activityId || '')])
  const act = rows[0]
  if (!act) throw fail('批次不存在')
  rbac.assertOwnedRow(admin, act, '活动')
  const remain = Number(act.frozen_cent) || 0
  if (remain <= 0) {
    return { ok: true, releasedYuan: 0, withheldYuan: 0, outstandingClaimCount: 0 }
  }
  const outstanding = await outstandingClaimCent(act.stock_id)
  // 已领取未核销仍占微信侧责任，本地预留不可全额退回
  const releasable = Math.max(0, remain - (Number(outstanding.cent) || 0))
  const withheld = remain - releasable
  const orgWallet = require('./orgWallet')
  if (releasable > 0) {
    await orgWallet.releaseStockRemain(act.organization_id, releasable, act.stock_id || act.id, admin.id)
  }
  await q('UPDATE wx_coupon_activity SET frozen_cent=?, updated_at=? WHERE id=?', [
    withheld,
    Date.now(),
    act.id
  ])
  return {
    ok: true,
    releasedYuan: releasable / 100,
    withheldYuan: withheld / 100,
    outstandingClaimCount: outstanding.count,
    outstandingClaimYuan: (outstanding.cent || 0) / 100,
    organizationId: Number(act.organization_id) || 0,
    tip:
      withheld > 0
        ? `已退回可释放预留 ¥${(releasable / 100).toFixed(2)}；另有 ${outstanding.count} 张已领取未核销占用 ¥${(
            withheld / 100
          ).toFixed(2)}，待核销或过期后再释放。`
        : `已退回预留 ¥${(releasable / 100).toFixed(2)}。`
  }
}

function setupChecklist() {
  const pay = wxpay.status()
  return [
    {
      key: 'maker',
      label: `制券方 ${wxpay.MAKER_MCH_ID}（普通商户直连，登录号即商户号）`,
      done: pay.mchId === wxpay.MAKER_MCH_ID,
      owner: '商户平台账户中心已坐实'
    },
    {
      key: 'ops_account',
      label: '产品中心开通运营账户和预充值代金券，交易中心充值到运营账户',
      done: false,
      owner: '你（pay.weixin.qq.com，户名须为公司名）'
    },
    {
      key: 'stocks',
      label: '在营销代金券里创建并激活今日三档。可用商户取商户管理中已启用的商户',
      done: false,
      owner: '本后台'
    },
    {
      key: 'plugin',
      label: '小程序已添加「微信支付券」插件（AppID 已关联则不用重做）',
      done: false,
      owner: 'mp.weixin.qq.com → 设置 → 第三方设置 → 插件管理'
    },
    {
      key: 'mch_env',
      label: '云托管 WX_PAY_MCH_ID=1118007658，并配置 WX_PAY_APIV2_KEY、WX_PAY_APIV3_KEY',
      done: pay.pluginReady && pay.hasApiV3Key,
      owner: '云托管服务 ldd'
    },
    {
      key: 'notify',
      label: '营销中心打开营销事件推送，核销回调填本服务 /api/wxpay/notify，appid 必填',
      done: pay.notifyConfigured,
      owner: '你（营销中心，不是服务商支付通知）'
    },
    {
      key: 'map_stocks',
      label: '参加活动的商家须开通微信支付商户号：手机微信搜「微信支付商家助手」→ 申请开通 → 按提示交资料；通过后把商户号登记到「市场经营商户」（个人收款码不行）',
      done: false,
      owner: 'B端管理 · 市场经营商户'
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
        'consume_mchid',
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
    subMchid: row.consume_mchid || row.sub_mchid || row.mchid || row.subMchid || '',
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

const CONSUME_NOTIFY_URL = 'https://ldd.linyio.com/api/wxpay/notify'

function shanghaiStamp(date) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  })
  const parts = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`
}

function todayWindow() {
  // 默认可用窗：约 2 分钟后开始，连续 7 天（避免「建批当天 23:59 结束」导致次日券整批消失）
  const begin = new Date(Date.now() + 2 * 60 * 1000)
  const end = new Date(begin.getTime() + 7 * 24 * 60 * 60 * 1000)
  const beginStamp = shanghaiStamp(begin)
  const endStamp = `${shanghaiStamp(end).slice(0, 10)}T23:59:59+08:00`
  return { beginStamp, endStamp }
}

async function activeMerchantIds(organizationId) {
  const orgId = Number(organizationId) || 0
  let sql = "SELECT sub_mchid FROM wx_coupon_merchant WHERE status!='off'"
  const params = []
  if (orgId) {
    sql += ' AND organization_id=?'
    params.push(orgId)
  }
  const rows = await q(sql, params)
  return [...new Set(rows.map((item) => item.sub_mchid).filter(Boolean))]
}

async function resolveIssueOrg(admin, body = {}) {
  if (admin && !isOpsAdmin(admin)) {
    const id = Number(admin.organizationId) || 0
    if (!id) throw fail('当前账号没有所属公司')
    return id
  }
  const id = Number(body.organizationId || body.organization_id) || 0
  if (!id) throw fail('请选择所属 B 端公司')
  const rows = await q('SELECT id, is_ops, status FROM cms_organization WHERE id=? LIMIT 1', [id])
  if (!rows[0] || Number(rows[0].is_ops)) throw fail('请选择 B 端公司')
  if (rows[0].status !== 'active') throw fail('公司已停用')
  return id
}

/** 查看核销回调和已映射批次在微信侧的状态（以 API 为准；商户平台列表往往看不到 API 券）。 */
async function marketingRemoteStatus() {
  const pay = wxpay.status()
  if (!pay.apiReady) {
    return { apiReady: false, hint: pay.hint, callback: null, stocks: [], listed: [], mchId: pay.mchId }
  }
  let callback = null
  try {
    callback = await wxpay.apiV3('GET', `/v3/marketing/favor/callbacks?mchid=${pay.mchId}`)
  } catch (err) {
    callback = { error: err.message }
  }
  const acts = (await listActivities()).list.filter((item) => item.stockId)
  const stocks = []
  for (const act of acts) {
    try {
      const detail = await fetchWxStock(pay, act.stockId)
      const beginMs = Date.parse(String(detail.available_begin_time || ''))
      const endMs = Date.parse(String(detail.available_end_time || ''))
      const nowMs = Date.now()
      const endedByTime =
        (Number.isFinite(endMs) && endMs > 0 && nowMs > endMs) ||
        (act.availableEndTime > 0 && nowMs > act.availableEndTime)
      let wxStatus = String(detail.status || act.wxStatus || '')
        .toLowerCase()
        .slice(0, 24)
      // 可用时间已过：本地强制记为已停止，并下架，避免后台仍显示「运营中/启用」
      if (endedByTime || wxStatus === 'stoped' || wxStatus === 'stopped') {
        wxStatus = 'stoped'
      }
      const sets = ['updated_at=?']
      const params = [nowMs]
      if (wxStatus) {
        sets.unshift('wx_status=?')
        params.unshift(wxStatus)
      }
      if (endedByTime || wxStatus === 'stoped') {
        sets.unshift('status=?')
        params.unshift('off')
      }
      if (Number.isFinite(beginMs) && beginMs > 0) {
        sets.unshift('available_begin_time=?')
        params.unshift(beginMs)
      }
      if (Number.isFinite(endMs) && endMs > 0) {
        sets.unshift('available_end_time=?')
        params.unshift(endMs)
      }
      params.push(act.id)
      await q(`UPDATE wx_coupon_activity SET ${sets.join(', ')} WHERE id=?`, params)
      stocks.push({
        activityId: act.id,
        stockId: act.stockId,
        name: act.name,
        faceYuan: act.faceYuan,
        localStatus: endedByTime || wxStatus === 'stoped' ? 'off' : act.status,
        status: endedByTime ? 'expired' : wxStatus,
        begin: detail.available_begin_time || '',
        end: detail.available_end_time || '',
        beginMs: Number.isFinite(beginMs) ? beginMs : 0,
        endMs: Number.isFinite(endMs) ? endMs : 0,
        stockName: detail.stock_name || '',
        corrected: endedByTime
      })
    } catch (err) {
      stocks.push({
        activityId: act.id,
        stockId: act.stockId,
        name: act.name,
        error: err.message,
        detail: (err && err.detail) || null
      })
    }
  }
  let listed = []
  let listedError = ''
  try {
    const page = await wxpay.apiV3(
      'GET',
      `/v3/marketing/favor/stocks?offset=0&limit=20&stock_creator_mchid=${encodeURIComponent(pay.mchId)}`
    )
    listed = (page.data || page.stocks || []).map((row) => ({
      stockId: row.stock_id,
      stockName: row.stock_name,
      status: row.status,
      createTime: row.create_time || '',
      availableBegin: row.available_begin_time || '',
      availableEnd: row.available_end_time || ''
    }))
  } catch (err) {
    listedError = err.message || '条件查询批次列表失败'
  }
  return {
    apiReady: true,
    mchId: pay.mchId,
    note:
      'API 创建的预充值代金券以本接口查询为准；商户平台「管理代金券」页面经常不同步展示 API 批次，属微信侧限制，不代表创建失败。',
    callback: callback && !callback.error
      ? {
          notifyUrl: callback.notify_url || '',
          appid: callback.appid || '',
          updateTime: callback.update_time || '',
          matched: callback.notify_url === CONSUME_NOTIFY_URL && callback.appid === pay.appId
        }
      : { error: (callback && callback.error) || '回调查询失败' },
    stocks,
    listed,
    listedError
  }
}

/** 写入核销回调。appid 必填，否则微信不回传 openid。 */
async function setMarketingCallback() {
  const pay = wxpay.status()
  if (!pay.apiReady) throw fail(pay.hint, 503)
  const result = await wxpay.apiV3('POST', '/v3/marketing/favor/callbacks', {
    mchid: pay.mchId,
    notify_url: CONSUME_NOTIFY_URL,
    switch: true,
    appid: pay.appId
  })
  return {
    ok: true,
    notifyUrl: result.notify_url || CONSUME_NOTIFY_URL,
    appid: result.appid || pay.appId,
    updateTime: result.update_time || ''
  }
}

/**
 * 创建当天 3/5/8 元预充值全场券并激活，写回档位表。
 * 可用商户取后台已登记的号，创建接口一次最多 50 个。
 * 预充值即制券方出资；微信创建接口没有单独的「出资方」展示字段。
 */
async function createTodayStocks(body = {}, admin) {
  const orgWallet = require('./orgWallet')
  const pay = wxpay.status()
  if (!pay.apiReady) throw fail(pay.hint, 503)
  const organizationId = await resolveIssueOrg(admin, body)
  const orgMeta = await q('SELECT name, code FROM cms_organization WHERE id=? LIMIT 1', [organizationId])
  const orgLabel = String((orgMeta[0] && (orgMeta[0].code || orgMeta[0].name)) || organizationId)
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
    .slice(0, 6)
  const merchants = await activeMerchantIds(organizationId)
  if (!merchants.length) {
    throw fail('参加活动须先登记并启用已开通微信支付商户号的市场经营商户；个人收款码不能参加')
  }
  if (merchants.length > 50) throw fail('创建接口一次最多 50 个可用商户，请先停用多余的')
  const existing = (await listActivities({ status: 'on', organizationId }, admin)).list
  if (existing.length && !body.force) throw fail('本公司已有上架档位。确认要再新建今日三档时请带 force')
  const maxCoupons = Math.max(1, Math.round(Number(body.maxCoupons) || 100))
  const { beginStamp, endStamp } = todayWindow()
  const faces = [
    { yuan: 3, weight: 70 },
    { yuan: 5, weight: 25 },
    { yuan: 8, weight: 5 }
  ]
  const created = []
  for (const face of faces) {
    const fen = face.yuan * 100
    const faceFreeze = fen * maxCoupons
    const freezeRef = `today_${organizationId}_${face.yuan}_${Date.now()}`
    await orgWallet.freezeForStock(organizationId, faceFreeze, freezeRef, admin && admin.id, `今日${face.yuan}元档冻结`)
    let stockId = ''
    try {
      const createdStock = await createWxStockOnly(pay, {
        stock_name: `现金立减券${face.yuan}元`.slice(0, 9),
        comment: `公司#${organizationId}预充值券`,
        belong_merchant: pay.mchId,
        available_begin_time: beginStamp,
        available_end_time: endStamp,
        stock_use_rule: {
          max_coupons: maxCoupons,
          max_amount: fen * maxCoupons,
          max_amount_by_day: fen * maxCoupons,
          max_coupons_per_user: 1,
          natural_person_limit: false,
          prevent_api_abuse: true
        },
        pattern_info: {
          description: `满${face.yuan + 1}元可用，扫档口收款码抵扣；每笔仅用1张券`
        },
        coupon_use_rule: {
          fixed_normal_coupon: {
            coupon_amount: fen,
            transaction_minimum: fen + 100
          },
          available_merchants: merchants,
          combine_use: false
        },
        no_cash: false,
        stock_type: 'NORMAL',
        out_request_no: `${pay.mchId}${beginStamp.slice(0, 10).replace(/-/g, '')}${face.yuan}${crypto.randomBytes(3).toString('hex')}`
      })
      stockId = createdStock.stockId
    } catch (err) {
      await orgWallet.unfreezeForStock(organizationId, faceFreeze, freezeRef, admin && admin.id, `今日${face.yuan}元档失败解冻`)
      throw err
    }
    const activity = await saveActivity({
      name: `今日${face.yuan}元券`,
      stockId,
      organizationId,
      frozenCent: faceFreeze,
      faceYuan: face.yuan,
      thresholdYuan: face.yuan + 1,
      probabilityWeight: face.weight,
      perUserLimit: 1,
      maxCoupons,
      maxAmount: fen * maxCoupons,
      displayTitle: `现金立减券${face.yuan}元`,
      displayHint: '扫档口收款码付款抵扣；订单金额须满门槛，每笔仅用 1 张券',
      stallMchids: merchants,
      wxStatus: 'activating',
      status: 'off',
      meta: { freezeRef, wantStatus: 'on' },
      createdBy: Number(admin && admin.id) || 0
    }, admin)
    scheduleActivateActivity(activity.id)
    created.push({ stockId, faceYuan: face.yuan, activityId: activity.id, pendingActivate: true })
  }
  return { ok: true, created, organizationId, merchantCount: merchants.length, begin: beginStamp, end: endStamp }
}

function stockNameOf(raw) {
  const name = String(raw || '').trim()
  if (!name) throw fail('请填写批次名称')
  if (/[_,;|]/.test(name)) throw fail('批次名称不能包含 _ , ; |')
  const han = (name.match(/[\u4e00-\u9fff]/g) || []).length
  if (han > 9) throw fail('批次名称最多 9 个汉字')
  if ([...name].length > 20) throw fail('批次名称最多 20 个字符')
  return name
}

function parseShanghai(input, label) {
  const raw = String(input || '').trim().replace(' ', 'T')
  const matched = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!matched) throw fail(`${label}格式应为 2026-12-11 10:00`)
  const stamp = `${matched[1]}-${matched[2]}-${matched[3]}T${matched[4]}:${matched[5]}:${matched[6] || '00'}+08:00`
  const ms = Date.parse(stamp)
  if (!Number.isFinite(ms)) throw fail(`${label}无效`)
  return { stamp, ms }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function explainWxStockError(err) {
  const detail = (err && err.detail) || {}
  const code = String(detail.code || detail.error_code || '').toUpperCase()
  const msg = String((err && err.message) || detail.message || '')
  if (/卡包信息尚未注册|批次规则尚未同步/.test(msg)) {
    return (
      '微信侧卡包信息还在注册中（创建批次后不能立刻激活，属正常异步过程）。' +
      '系统会自动等待重试；若仍失败，请约 1 分钟后再点「创建并投放」。'
    )
  }
  if (code === 'NO_AUTH' || /特殊权限/.test(msg)) {
    return (
      '微信建批被拒：你配置的信息需要开通特殊权限。' +
      '常见原因（多数不是真的缺权限）：①优惠面额须 ≥0.1 元；②支付门槛须 ≥0.1 元且大于面额；③批次名最多 9 个汉字、勿含 _,;|；④可用时间跨度 ≤90 天。' +
      '请先按上面核对参数；若参数都合规，再到微信支付商户平台 → 产品中心确认已开通「预充值代金券」。'
    )
  }
  if (code === 'NOT_ENOUGH' || /预算不足|余额不足/.test(msg)) {
    return '微信运营账户余额不足，无法激活预充值代金券。请用制券方商户号在商户平台为运营账户充值后再创建。'
  }
  if (code === 'REQUEST_BLOCKED' || /产品权限未开通|无权/.test(msg)) {
    return '制券方商户号尚未开通代金券产品权限。请登录 pay.weixin.qq.com → 产品中心 → 开通「预充值代金券」。'
  }
  return msg || '微信建批失败'
}

function isWxActivateRetryable(err) {
  const msg = String((err && err.message) || ((err && err.detail && err.detail.message) || ''))
  return /卡包信息尚未注册|批次规则尚未同步|系统繁忙|SYSTEM_ERROR|稍后重试|频率/.test(msg)
}

function attachStockId(err, stockId) {
  if (err && stockId) err.stockId = String(stockId)
  return err
}

/** 查询微信批次详情（用于激活前确认卡包是否已同步） */
async function fetchWxStock(pay, stockId) {
  return wxpay.apiV3(
    'GET',
    `/v3/marketing/favor/stocks/${encodeURIComponent(stockId)}?stock_creator_mchid=${encodeURIComponent(pay.mchId)}`
  )
}

/**
 * 对已存在的微信批次调用激活。创建后不能立刻激活（卡包异步注册），需等待并重试。
 * @returns {'running'|'pending'} pending=仍未注册完，可稍后再试
 */
async function startWxStock(pay, stockId, delaysMs) {
  // 前几次快速探测；后台任务可用更长间隔
  const waits = delaysMs || [2500, 4000, 6000, 10000, 15000]
  let lastErr = null
  for (let i = 0; i < waits.length; i++) {
    await sleep(waits[i])
    try {
      const detail = await fetchWxStock(pay, stockId)
      const st = String((detail && detail.status) || '').toLowerCase()
      if (st === 'running') return 'running'
    } catch (_) {
      // 查询失败不阻断，继续尝试激活
    }
    try {
      await wxpay.apiV3('POST', `/v3/marketing/favor/stocks/${encodeURIComponent(stockId)}/start`, {
        stock_creator_mchid: pay.mchId
      })
      return 'running'
    } catch (err) {
      lastErr = err
      if (!isWxActivateRetryable(err)) {
        throw attachStockId(
          fail(`批次 ${stockId} 激活失败：${explainWxStockError(err)}`, (err && err.status) || 400),
          stockId
        )
      }
    }
  }
  if (lastErr) {
    throw attachStockId(
      fail(
        `批次 ${stockId} 卡包信息仍未注册完成（微信异步同步）。请稍后在列表点「激活投放」。` +
          `说明：API 创建的代金券通常不会出现在商户平台「管理代金券」列表，请以本系统「同步微信状态」为准。`,
        (lastErr && lastErr.status) || 400
      ),
      stockId
    )
  }
  return 'pending'
}

/** 仅创建微信批次（不等待激活），约数百毫秒～数秒 */
async function createWxStockOnly(pay, payload) {
  let result
  try {
    result = await wxpay.apiV3('POST', '/v3/marketing/favor/coupon-stocks', payload)
  } catch (err) {
    throw fail(explainWxStockError(err), (err && err.status) || 400)
  }
  const stockId = String(result.stock_id || '')
  if (!stockId) throw fail('微信未返回 stock_id')
  return { stockId, createTime: result.create_time || '' }
}

/**
 * 兼容旧调用：创建后同步激活。新流程请用 createWxStockOnly + scheduleActivateActivity。
 */
async function submitAndActivate(pay, payload) {
  const created = await createWxStockOnly(pay, payload)
  try {
    const state = await startWxStock(pay, created.stockId, [2000, 4000, 8000])
    return { stockId: created.stockId, activated: state === 'running' }
  } catch (err) {
    throw attachStockId(err, created.stockId)
  }
}

async function markActivityWxStatus(activityId, wxStatus, status) {
  const fields = ['wx_status=?', 'updated_at=?']
  const params = [String(wxStatus || '').slice(0, 24), Date.now()]
  if (status === 'on' || status === 'off') {
    fields.push('status=?')
    params.push(status)
  }
  params.push(String(activityId))
  await q(`UPDATE wx_coupon_activity SET ${fields.join(', ')} WHERE id=?`, params)
}

/**
 * 后台异步激活：不阻塞创建接口。云托管同进程内尽量跑完重试。
 */
function scheduleActivateActivity(activityId) {
  const aid = String(activityId || '').trim()
  if (!aid) return
  setImmediate(() => {
    runBackgroundActivate(aid).catch((err) => {
      console.error('[wx-coupon] background activate failed', aid, err && err.message)
    })
  })
}

async function runBackgroundActivate(activityId) {
  const pay = wxpay.status()
  if (!pay.apiReady) return
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [activityId])
  if (!rows[0]) return
  const act = mapActivity(rows[0])
  if (!act.stockId) return
  if (act.window === 'ended') {
    await markActivityWxStatus(activityId, 'stoped', 'off')
    return
  }
  const cur = String(act.wxStatus || '').toLowerCase()
  if (cur === 'running') return
  await markActivityWxStatus(activityId, 'activating')
  try {
    const state = await startWxStock(pay, act.stockId, [3000, 5000, 8000, 12000, 20000, 30000])
    if (state !== 'running') {
      await markActivityWxStatus(activityId, 'unactivated')
      return
    }
    const wantOn = !act.meta || act.meta.wantStatus !== 'off'
    await markActivityWxStatus(activityId, 'running', wantOn ? 'on' : 'off')
  } catch (err) {
    console.error('[wx-coupon] activate', activityId, act.stockId, err && err.message)
    await markActivityWxStatus(activityId, 'unactivated')
  }
}

/**
 * 对 LDD 中「待激活」活动再次调用微信激活（不新建批次，避免孤儿券）。
 */
async function activateActivity(activityId, admin) {
  const pay = wxpay.status()
  if (!pay.apiReady) throw fail(pay.hint, 503)
  const aid = String(activityId || '').trim()
  if (!aid) throw fail('缺少活动 id')
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [aid])
  if (!rows[0]) throw fail('活动不存在')
  if (!admin) throw fail('未登录', 401)
  rbac.assertOwnedRow(admin, rows[0], '活动')
  const act = mapActivity(rows[0])
  if (!act.stockId) throw fail('活动缺少微信批次号')
  if (act.window === 'ended') {
    await q('UPDATE wx_coupon_activity SET wx_status=?, status=?, updated_at=? WHERE id=?', [
      'stoped',
      'off',
      Date.now(),
      aid
    ])
    throw fail('该批次可用时间已过，无法激活。请新建优惠券活动。')
  }
  const st = String(act.wxStatus || '').toLowerCase()
  if (st === 'running') {
    // 以微信接口为准再确认一次
    try {
      const detail = await fetchWxStock(pay, act.stockId)
      const remote = String((detail && detail.status) || '').toLowerCase()
      if (remote && remote !== 'running') {
        await markActivityWxStatus(aid, remote || 'unactivated', 'off')
        throw fail(`微信侧状态为 ${remote || '未知'}，本地已纠正。请稍后再试激活。`)
      }
    } catch (err) {
      if (err && err.status) throw err
    }
    return { ok: true, stockId: act.stockId, activated: true, tip: '该批次已在运营中' }
  }
  await markActivityWxStatus(aid, 'activating')
  try {
    const state = await startWxStock(pay, act.stockId, [2000, 4000, 7000, 12000])
    if (state !== 'running') {
      await markActivityWxStatus(aid, 'unactivated')
      throw fail(`批次 ${act.stockId} 仍待微信卡包注册完成，请稍后再点「激活投放」`)
    }
  } catch (err) {
    await markActivityWxStatus(aid, 'unactivated')
    throw attachStockId(
      fail(explainWxStockError(err) || (err && err.message) || '激活失败', (err && err.status) || 400),
      act.stockId
    )
  }
  const wantOn = act.status === 'on' || (act.meta && act.meta.wantStatus === 'on')
  await markActivityWxStatus(aid, 'running', wantOn ? 'on' : 'off')
  return {
    ok: true,
    stockId: act.stockId,
    activated: true,
    tip: wantOn
      ? '已激活并启用发放，用户可领取。'
      : '已激活。当前为停用，启用后用户才可领取。'
  }
}

const BG_COLORS = new Set([
  'COLOR010', 'COLOR020', 'COLOR030', 'COLOR040', 'COLOR050', 'COLOR060', 'COLOR070',
  'COLOR080', 'COLOR081', 'COLOR082', 'COLOR090', 'COLOR100', 'COLOR101', 'COLOR102'
])
const TRADE_TYPES = new Set(['MICROAPP', 'APPPAY', 'PPAY', 'CARD', 'FACE', 'OTHER'])
const JUMP_TARGETS = new Set(['PAYMENT_CODE', 'MINI_PROGRAM', 'DEFAULT_PAGE'])

function parseTokenList(raw, max = 50) {
  return String(raw == null ? '' : raw)
    .split(/[\n,，;；\s]+/)
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, max)
}

/**
 * 按官方预充值代金券字段创建并激活批次，同时自动写入小程序「档位/批次」映射。
 * B 端只需在本后台点一次「创建并激活」；不必再去商户平台建批，也不必再手工补档位。
 * 营销经费固定预充值（no_cash=false）：免充值不能跨经营户核销本业务场景。
 */
async function createStock(body = {}, admin) {
  const orgWallet = require('./orgWallet')
  const pay = wxpay.status()
  if (!pay.apiReady) throw fail(pay.hint, 503)
  if (!body || typeof body !== 'object') throw fail('缺少建批参数')
  const organizationId = await resolveIssueOrg(admin, body)
  const stockName = stockNameOf(body.stockName || body.stock_name || body.name)
  const description = String(body.description || '').trim()
  if (!description) throw fail('请填写使用说明')
  if ([...description].length > 1000) throw fail('使用说明最多 1000 字')
  const faceFen = wxpay.yuanToFen(body.faceYuan != null ? body.faceYuan : body.face_yuan)
  // 微信官方：coupon_amount 须 10~100000 分（0.1~1000 元）；低于下限常被误报成「需要开通特殊权限」
  if (faceFen < 10) throw fail('优惠面额至少 0.1 元（微信规定）')
  if (faceFen > 100000) throw fail('优惠面额最多 1000 元（微信规定）')
  let thresholdFen = wxpay.yuanToFen(body.thresholdYuan != null ? body.thresholdYuan : body.threshold_yuan)
  if (thresholdFen < 10) throw fail('支付门槛至少 0.1 元（微信规定）')
  if (thresholdFen > 10000000) throw fail('支付门槛过大')
  if (thresholdFen <= faceFen) {
    throw fail('支付门槛必须大于优惠面额（且至少多 0.01 元）')
  }
  const maxCoupons = Math.round(Number(body.maxCoupons != null ? body.maxCoupons : body.max_coupons))
  // 测试期放宽本后台下限；微信侧官方文档仍写最少 5，若接口拒收会原样返回错误
  if (!Number.isFinite(maxCoupons) || maxCoupons < 1 || maxCoupons > 10000000) {
    throw fail('发放张数最少 1，最多 1000 万')
  }
  const perUser = Math.round(Number(body.perUserLimit != null ? body.perUserLimit : body.per_user_limit) || 1)
  if (perUser < 1 || perUser > 60 || perUser > maxCoupons) throw fail('每人可领 1 到 60 张，且不能超过发放张数')
  const totalBudget = faceFen * maxCoupons
  let maxAmountByDay = 0
  if (body.maxAmountByDayYuan != null && body.maxAmountByDayYuan !== '') {
    maxAmountByDay = wxpay.yuanToFen(body.maxAmountByDayYuan)
  } else if (body.max_amount_by_day != null && body.max_amount_by_day !== '') {
    maxAmountByDay = Math.round(Number(body.max_amount_by_day) || 0)
  }
  if (maxAmountByDay < 0) throw fail('单天预算不能为负')
  if (maxAmountByDay > 0 && maxAmountByDay > totalBudget) throw fail('单天预算不能大于总预算（面额×张数）')
  // 支付可用时间 → 微信 available_begin/end（核销窗口）
  let begin = parseShanghai(body.availableBegin || body.available_begin, '可用开始')
  const end = parseShanghai(body.availableEnd || body.available_end, '可用结束')
  const earliest = Date.now() + 2 * 60 * 1000
  if (begin.ms < earliest) begin = { stamp: shanghaiStamp(new Date(earliest)), ms: earliest }
  if (end.ms <= begin.ms) throw fail('可用结束时间必须晚于可用开始时间')
  if (end.ms - begin.ms > 90 * 24 * 60 * 60 * 1000) throw fail('可用时间最长 90 天（微信规定）')
  if (begin.ms > Date.now() + 365 * 24 * 60 * 60 * 1000) throw fail('不能创建 365 天后才开始的批次')
  // 领取时间：可早于可用开始（官方允许批次开始前发放）；不可晚于可用结束
  let claimBeginMs = begin.ms
  let claimEndMs = end.ms
  if (body.claimBegin || body.claim_begin) {
    claimBeginMs = parseShanghai(body.claimBegin || body.claim_begin, '领取开始').ms
  }
  if (body.claimEnd || body.claim_end) {
    claimEndMs = parseShanghai(body.claimEnd || body.claim_end, '领取结束').ms
  }
  if (claimEndMs <= claimBeginMs) throw fail('领取结束时间必须晚于领取开始时间')
  if (claimEndMs > end.ms) throw fail('领取结束不能晚于支付可用结束')
  if (claimBeginMs > begin.ms) {
    // 领取开始晚于可用开始：允许，只是可用开始后才开放领取
  }
  if (claimBeginMs < Date.now() - 60 * 1000) {
    claimBeginMs = Date.now()
  }
  const allowed = await activeMerchantIds(organizationId)
  const picked = parseStallList(body.mchids || body.availableMerchants || body.stallMchids)
  const merchants = picked.length ? picked.filter((id) => allowed.indexOf(id) >= 0) : allowed
  if (picked.length && merchants.length !== picked.length) {
    throw fail('只能选择本公司已启用、且已开通微信支付商户号的市场经营商户')
  }
  if (!merchants.length) {
    throw fail('建批必须指定可用商户。请先让商家开通微信支付商户号并登记到「市场经营商户」后启用')
  }
  if (merchants.length > 50) throw fail('创建接口一次最多 50 个可用商户')
  merchants.forEach((id) => {
    if (!/^\d{8,20}$/.test(id)) throw fail(`可用商户号无效：${id}（须为微信支付商户号，个人收款码不可用）`)
  })
  const goodsTag = parseTokenList(body.goodsTag || body.goods_tag, 50)
  goodsTag.forEach((tag) => {
    if (!/^[A-Za-z0-9_]{1,128}$/.test(tag)) throw fail(`订单优惠标记无效：${tag}`)
  })
  const tradeType = parseTokenList(body.tradeType || body.trade_type, 6).filter((item) => TRADE_TYPES.has(item))
  const availableItems = parseTokenList(body.availableItems || body.available_items, 50)
  availableItems.forEach((sku) => {
    if ([...sku].length < 1 || [...sku].length > 128) throw fail(`商品编码长度无效：${sku}`)
  })
  const merchantName = String(body.merchantName || body.merchant_name || '').trim()
  if (merchantName) {
    const han = (merchantName.match(/[\u4e00-\u9fff]/g) || []).length
    if (han > 12 || [...merchantName].length > 36) throw fail('品牌名称最多 12 个汉字或 36 个字符')
  }
  const backgroundColor = String(body.backgroundColor || body.background_color || '').trim().toUpperCase()
  if (backgroundColor && !BG_COLORS.has(backgroundColor)) throw fail('背景颜色不在微信允许的色板内')
  // 默认付款码跳转；不开放路径/支付方式/商品编码配置时保持不限
  let jumpTarget = String(body.jumpTarget || body.jump_target || 'PAYMENT_CODE').trim().toUpperCase()
  if (!jumpTarget) jumpTarget = 'PAYMENT_CODE'
  if (!JUMP_TARGETS.has(jumpTarget)) throw fail('卡包跳转目标无效')
  const miniAppId = String(body.miniProgramAppid || body.mini_program_appid || '').trim()
  const miniPath = String(body.miniProgramPath || body.mini_program_path || '').trim()
  if (jumpTarget === 'MINI_PROGRAM') {
    if (!miniAppId) throw fail('跳转小程序时必须填写 AppID')
    if (!miniPath) throw fail('跳转小程序时必须填写页面路径')
  }

  const freezeCent = totalBudget
  const freezeRef = `stock_pending_${organizationId}_${Date.now()}`
  await orgWallet.freezeForStock(organizationId, freezeCent, freezeRef, admin && admin.id, `建批冻结 ${stockName}`)
  const comment = String(body.comment || `公司#${organizationId}`).trim().slice(0, 60)
  // 防刷默认开；自然人限领固定关闭（不在后台暴露开关）。建批后微信侧不可改。
  // combine_use 固定 false：同制券方批次互斥，每笔支付仅用 1 张代金券
  const stockUseRule = {
    max_coupons: maxCoupons,
    max_amount: totalBudget,
    max_coupons_per_user: perUser,
    natural_person_limit: false,
    prevent_api_abuse: true
  }
  if (maxAmountByDay > 0) stockUseRule.max_amount_by_day = maxAmountByDay

  const patternInfo = { description }
  if (merchantName) patternInfo.merchant_name = merchantName
  if (backgroundColor) patternInfo.background_color = backgroundColor
  if (jumpTarget) {
    patternInfo.jump_target = jumpTarget
    if (jumpTarget === 'MINI_PROGRAM') {
      patternInfo.mini_program_appid = miniAppId.slice(0, 128)
      patternInfo.mini_program_path = miniPath.slice(0, 128)
    }
  }

  const couponUseRule = {
    fixed_normal_coupon: {
      coupon_amount: faceFen,
      // 对应微信官方 transaction_minimum：订单 total_fee（分）须 ≥ 该门槛
      transaction_minimum: thresholdFen
    },
    available_merchants: merchants,
    combine_use: false
  }
  if (goodsTag.length) couponUseRule.goods_tag = goodsTag
  if (tradeType.length) couponUseRule.trade_type = tradeType
  if (availableItems.length) couponUseRule.available_items = availableItems

  const payload = {
    stock_name: stockName,
    belong_merchant: pay.mchId,
    available_begin_time: begin.stamp,
    available_end_time: end.stamp,
    stock_use_rule: stockUseRule,
    pattern_info: patternInfo,
    coupon_use_rule: couponUseRule,
    no_cash: false,
    stock_type: 'NORMAL',
    out_request_no: `${pay.mchId}${begin.stamp.slice(0, 10).replace(/-/g, '')}${crypto.randomBytes(4).toString('hex')}`
  }
  if (comment) payload.comment = comment
  const wantStatus =
    body.status === 'off' || body.autoShelf === false || body.auto_shelf === false ? 'off' : 'on'
  // 创建接口只等微信「建批」返回；激活放到后台，避免弹窗卡住几十秒
  let stockId = ''
  try {
    const created = await createWxStockOnly(pay, payload)
    stockId = created.stockId
  } catch (err) {
    await orgWallet.unfreezeForStock(organizationId, freezeCent, freezeRef, admin && admin.id, '微信建批失败解冻')
    throw err
  }
  const activity = await saveActivity({
    name: stockName,
    stockId,
    organizationId,
    frozenCent: freezeCent,
    faceYuan: faceFen / 100,
    thresholdYuan: thresholdFen / 100,
    probabilityWeight: 100,
    availableBeginTime: begin.ms,
    availableEndTime: end.ms,
    claimBeginTime: claimBeginMs,
    claimEndTime: claimEndMs,
    openBeginHm: '00:00',
    openEndHm: '23:59',
    maxCoupons,
    maxAmount: totalBudget,
    createdBy: Number(admin && admin.id) || 0,
    perUserLimit: perUser,
    displayTitle: body.displayTitle || stockName,
    displayHint: body.displayHint || '扫市场经营户收款码自动抵扣',
    stallMchids: merchants,
    wxStatus: 'activating',
    status: 'off',
    meta: {
      description,
      comment,
      noCash: false,
      freezeRef,
      maxAmountByDay,
      merchantName,
      backgroundColor,
      jumpTarget: jumpTarget || 'PAYMENT_CODE',
      claimBeginTime: claimBeginMs,
      claimEndTime: claimEndMs,
      goodsTag,
      tradeType,
      availableItems,
      wantStatus
    }
  }, admin)
  scheduleActivateActivity(activity.id)
  return {
    ok: true,
    stockId,
    activityId: activity.id,
    organizationId,
    noCash: false,
    merchantCount: merchants.length,
    begin: begin.stamp,
    end: end.stamp,
    claimBeginMs,
    claimEndMs,
    maxAmountFen: totalBudget,
    frozenYuan: freezeCent / 100,
    autoMapped: true,
    activated: false,
    pendingActivate: true,
    status: activity.status,
    tip:
      `已创建微信批次 ${stockId} 并写入列表（激活中，预算已预留 ¥${(freezeCent / 100).toFixed(2)}）。` +
      `卡包注册由后台自动完成，可刷新列表查看状态；若长时间「待激活」再点「激活投放」。` +
      `注意：API 创建的代金券通常不会出现在商户平台「管理代金券」页面，请用本页「同步微信状态」核对。`
  }
}

/**
 * 批量创建：共用可用时间与商户，多档不同面额/门槛。
 */
async function createStocks(body = {}, admin) {
  const tiers = Array.isArray(body.tiers) ? body.tiers : []
  if (!tiers.length) {
    return createStock(body, admin)
  }
  if (tiers.length > 10) throw fail('一次最多创建 10 个档位')
  const orgWallet = require('./orgWallet')
  const organizationId = await resolveIssueOrg(admin, body)
  let needCent = 0
  tiers.forEach((tier, index) => {
    const faceFen = wxpay.yuanToFen(tier.faceYuan != null ? tier.faceYuan : tier.face_yuan)
    const thFen = wxpay.yuanToFen(tier.thresholdYuan != null ? tier.thresholdYuan : tier.threshold_yuan)
    const maxCoupons = Math.round(Number(tier.maxCoupons != null ? tier.maxCoupons : tier.max_coupons))
    if (faceFen < 10) throw fail(`第 ${index + 1} 档优惠面额至少 0.1 元（微信规定）`)
    if (thFen < 10) throw fail(`第 ${index + 1} 档支付门槛至少 0.1 元（微信规定）`)
    if (thFen <= faceFen) throw fail(`第 ${index + 1} 档：支付门槛必须大于优惠面额`)
    if (!Number.isFinite(maxCoupons) || maxCoupons < 1) throw fail(`第 ${index + 1} 档发放张数至少 1`)
    needCent += faceFen * maxCoupons
  })
  const wallet = await orgWallet.ensureWallet(organizationId)
  // mapWallet 字段为 availableCent / availableYuan，不是 DB 列名 available_cent
  const available = Number(wallet.availableCent != null ? wallet.availableCent : wallet.available_cent) || 0
  if (needCent > available) {
    throw fail(
      `本批需预留 ¥${(needCent / 100).toFixed(2)}，当前可发起预算仅 ¥${(available / 100).toFixed(2)}（差额 ¥${(
        (needCent - available) /
        100
      ).toFixed(2)}）。请先补充发券预算或减少张数`
    )
  }
  const created = []
  let frozenYuan = 0
  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i] || {}
    try {
      const one = await createStock(
        Object.assign({}, body, {
          stockName: tier.stockName || tier.name || body.stockName,
          faceYuan: tier.faceYuan != null ? tier.faceYuan : tier.face_yuan,
          thresholdYuan: tier.thresholdYuan != null ? tier.thresholdYuan : tier.threshold_yuan,
          maxCoupons: tier.maxCoupons != null ? tier.maxCoupons : tier.max_coupons,
          perUserLimit:
            tier.perUserLimit != null
              ? tier.perUserLimit
              : tier.per_user_limit != null
                ? tier.per_user_limit
                : body.perUserLimit,
          displayTitle: tier.displayTitle || tier.stockName || tier.name,
          tiers: undefined
        }),
        admin
      )
      created.push(one)
      frozenYuan += Number(one.frozenYuan || 0)
    } catch (err) {
      const err2 = fail(
        `第 ${i + 1} 档创建失败：${(err && err.message) || '未知错误'}` +
          (created.length ? `（前 ${created.length} 档已创建成功）` : ''),
        (err && err.status) || 400
      )
      err2.partial = created
      throw err2
    }
  }
  const pending = created.filter((item) => item.pendingActivate).length
  return {
    ok: true,
    created,
    frozenYuan,
    organizationId,
    pendingActivate: pending,
    tip: pending
      ? `已创建 ${created.length} 个优惠券活动（其中 ${pending} 个待激活），共预留 ¥${frozenYuan.toFixed(2)}。请约 1 分钟后在列表点「激活投放」，勿重复创建。`
      : `已创建 ${created.length} 个优惠券活动，共预留 ¥${frozenYuan.toFixed(2)}`
  }
}

module.exports = {
  listActivities,
  saveActivity,
  removeActivity,
  listMerchants,
  saveMerchant,
  saveMerchantsBulk,
  removeMerchant,
  releaseActivityRemain,
  todayOffer,
  publicOfferList,
  prepareClaim,
  confirmClaim,
  myReceives,
  diagnoseRedeem,
  handlePayNotify,
  ingestRedeems,
  refreshDailyStat,
  dashboard,
  reconcile,
  setupChecklist,
  marketingRemoteStatus,
  setMarketingCallback,
  createTodayStocks,
  createStock,
  createStocks,
  activateActivity,
  makeActivityQr,
  makeMerchantPayQr,
  publicStallPayInfo,
  prepareStallJsapiPay,
  listAvailableCompanies
}

/**
 * 后台生成「固定付款小程序码」：微信扫一扫 → 打开收款页填金额 → JSAPI 支付。
 * 适合菜市场不定额；钱进市场/制券号（默认 1118007658）。
 */
async function makeMerchantPayQr(admin, body = {}, origin = '') {
  const cos = require('./cos')
  const wxcode = require('./wxcode')
  const mchid = String(body.mchid || body.subMchid || body.sub_mchid || '').trim()
  if (!/^\d{8,20}$/.test(mchid)) throw fail('缺少商户号')
  await assertMerchantAccess(admin, mchid)
  const rows = await q('SELECT * FROM wx_coupon_merchant WHERE sub_mchid=? LIMIT 1', [mchid])
  if (!rows[0]) throw fail('请先登记该核销商户', 404)
  const merchant = mapMerchant(rows[0])
  if (merchant.status === 'off') throw fail('该商户已停用，请先启用')
  if (!merchant.canMakeLeduoPayQr) {
    throw fail('该档口核销方式为「官方门店码」，请顾客扫商业版/商家助手门店码；如需乐多多付款海报请将核销方式改为「乐多多付款码」或「双码并行」')
  }

  const payMchid = wxpay.status().mchId
  const scene = `m=${mchid}`.slice(0, 32)
  const page = 'pages/stall-pay/stall-pay'
  const rawEnv = String(body.envVersion || body.env_version || process.env.WX_QR_ENV_VERSION || 'trial')
    .trim()
    .toLowerCase()
  const envVersion = ['release', 'trial', 'develop'].includes(rawEnv) ? rawEnv : 'trial'
  const envLabel = envVersion === 'release' ? '正式版' : envVersion === 'trial' ? '体验版' : '开发版'
  // 海报店名 / 付款页「付款给」：优先后台商户名称
  const storeName = String(merchant.name || merchant.stallName || '店铺收款').trim() || '店铺收款'
  let qrPath = ''
  let warning = ''
  let scanUrl = ''
  let scanMode = 'wechat_scan_square_qr_urllink'
  try {
    const wxpayPoster = require('./wxpayPoster')
    let logoBuf = null
    if (merchant.logo) {
      try {
        const storage = cos.toStoragePath(merchant.logo) || merchant.logo
        const key = cos.normalizeKey(String(storage).replace(/^\/uploads\//, ''))
        const file = await cos.getObject(key)
        if (file && file.buffer) logoBuf = Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer)
      } catch (_) {}
    }

    let codeBuf = null
    // 1) 优先 URL Link → 标准方码（需小程序已有正式版，否则微信 85079）
    try {
      scanUrl = await wxcode.generateUrlLink({
        path: page,
        query: `m=${mchid}`,
        envVersion
      })
      codeBuf = await wxpayPoster.makeSquarePayQr(scanUrl, logoBuf)
      scanMode = 'wechat_scan_square_qr_urllink'
    } catch (linkErr) {
      const linkMsg = String((linkErr && linkErr.message) || '')
      const noRelease = /85079|no online release/i.test(linkMsg)
      // 2) 未发正式版或 Link 失败：改用小程序码（体验版可扫，微信内直达付款页）
      try {
        const wxaEnv = noRelease && envVersion === 'release' ? 'trial' : envVersion
        const wxaPng = await wxcode.getWxaCodeUnlimited({
          scene,
          page,
          envVersion: wxaEnv
        })
        codeBuf = await wxpayPoster.makeWxaCodePayQr(wxaPng, logoBuf)
        scanMode = 'wechat_scan_wxacode'
        scanUrl = ''
        warning = noRelease
          ? '小程序尚未发布正式版（微信 85079），已改用小程序码生成海报；请用微信扫一扫，体验成员可打开体验版付款页。正式发布后可再生成「正式版」方码。'
          : ((linkErr && linkErr.message) || 'URL Link 不可用') + '；已改用小程序码，微信扫码可直达付款页。'
        if (wxaEnv === 'trial') {
          warning += '（当前码指向体验版）'
        }
      } catch (wxaErr) {
        const base = String(origin || process.env.PUBLIC_BASE_URL || 'https://ldd.linyio.com').replace(/\/$/, '')
        scanUrl = `${base}/r/stall-pay?m=${encodeURIComponent(mchid)}&env=${encodeURIComponent(envVersion)}`
        codeBuf = await wxpayPoster.makeSquarePayQr(scanUrl, logoBuf)
        scanMode = 'https_landing'
        warning =
          [linkMsg, (wxaErr && wxaErr.message) || ''].filter(Boolean).join('；') +
          '；已回落落地页。若仍无法打开：请先在微信公众平台发布一版小程序，或配置「扫普通链接二维码打开小程序」。'
      }
    }

    const posterBuf = await wxpayPoster.composeWxpayPoster(codeBuf, storeName, logoBuf)
    const stamp = Date.now().toString(36)
    const put = await cos.putObject({
      key: `qrcodes/stall_pay_poster_${mchid}_${envVersion}_${stamp}.png`,
      buffer: posterBuf,
      mime: 'image/png',
      originalName: `stall-pay-poster-${mchid}-${envVersion}.png`
    })
    qrPath = put.path
  } catch (err) {
    warning = [warning, (err && err.message) || '收款海报生成失败'].filter(Boolean).join('；')
  }

  const tipByMode =
    scanMode === 'wechat_scan_wxacode'
      ? `已生成收款海报（小程序码），店名「${storeName}」。微信扫一扫直达${envLabel}付款页（未发正式版时须为体验成员）。钱进市场收款商户号 ${payMchid}。`
      : scanMode === 'https_landing'
        ? `已生成收款海报（落地链接），店名「${storeName}」。若打不开请先发布小程序正式版。钱进市场收款商户号 ${payMchid}。`
        : `已生成【方码】收款海报（URL Link），店名「${storeName}」，码心为商户 LOGO。扫码打开小程序${envLabel}付款页。钱进市场收款商户号 ${payMchid}。`

  return {
    registeredMchid: mchid,
    payMchid,
    merchantName: merchant.name,
    stallName: merchant.stallName,
    storeName,
    logo: merchant.logo ? cos.resolveDisplayUrl(merchant.logo, origin) : '',
    scene,
    page,
    envVersion,
    envLabel,
    scanUrl,
    path: `${page}?m=${encodeURIComponent(mchid)}`,
    qrPath: qrPath ? cos.resolveDisplayUrl(qrPath, origin) : '',
    warning,
    scanMode,
    tip: tipByMode
  }
}

/** 小程序收款页：按登记商户号取展示信息（公开只读） */
async function publicStallPayInfo(mchid, origin = '') {
  const id = String(mchid || '').trim()
  if (!/^\d{8,20}$/.test(id)) throw fail('商户号无效')
  const rows = await q('SELECT * FROM wx_coupon_merchant WHERE sub_mchid=? LIMIT 1', [id])
  if (!rows[0] || rows[0].status === 'off') throw fail('档口未登记或已停用', 404)
  const merchant = mapMerchant(rows[0])
  const pay = wxpay.status()
  const payeeName = String(merchant.name || merchant.stallName || '商家').trim() || '商家'
  const cos = require('./cos')
  const base = String(origin || process.env.PUBLIC_BASE_URL || 'https://ldd.linyio.com').replace(/\/$/, '')
  const logo = merchant.logo ? cos.resolveDisplayUrl(merchant.logo, base) : ''
  // 公开可领券摘要：付款页「优惠」行（未登录也能看到档口可用券面额提示）
  let discountHint = ''
  try {
    const acts = (await listActivities({ status: 'on' })).list.filter((a) => {
      const stalls = a.stallMchids || []
      if (!stalls.length) return true
      return stalls.map(String).indexOf(id) >= 0
    })
    const best = acts
      .filter((a) => String(a.wxStatus || '').toLowerCase() === 'running')
      .sort((a, b) => Number(b.faceYuan || 0) - Number(a.faceYuan || 0))[0]
    if (best && Number(best.faceYuan) > 0) {
      const face = Number(best.faceYuan)
      const title = String(best.displayTitle || best.name || '现金立减券').replace(/\s+/g, '')
      discountHint = `${title}${face}元优惠${face}元`
    }
  } catch (_) {}
  return {
    stallMchid: merchant.subMchid,
    name: merchant.name,
    stallName: merchant.stallName,
    payeeName,
    logo,
    organizationId: Number(merchant.organizationId) || 0,
    organizationName: String(merchant.organizationName || '').trim(),
    discountHint,
    regionText: merchant.note && /[\u4e00-\u9fa5]{2,}.*区/.test(merchant.note)
      ? String(merchant.note).trim().slice(0, 40)
      : '',
    payMchid: pay.mchId,
    payReady: !!pay.apiReady,
    hint: '请向档口确认金额后输入；已领代金券且满足门槛时将自动抵扣。'
  }
}

/** 小程序 JSAPI 下单：金额由用户填写，钱进市场制券商户号 */
async function prepareStallJsapiPay(openid, body = {}) {
  const stallMchid = String(body.stallMchid || body.mchid || body.subMchid || '').trim()
  if (!/^\d{8,20}$/.test(stallMchid)) throw fail('缺少档口商户号')
  const rows = await q('SELECT * FROM wx_coupon_merchant WHERE sub_mchid=? LIMIT 1', [stallMchid])
  if (!rows[0] || rows[0].status === 'off') throw fail('档口未登记或已停用', 404)
  const merchant = mapMerchant(rows[0])
  // 扫商家收款码进入并完成登录/支付：首次归因到所属公司
  if (openid && merchant.organizationId) {
    try {
      const users = require('./users')
      await users.bindChannel(openid, {
        organizationId: merchant.organizationId,
        organizationName: merchant.organizationName || '',
        channel: merchant.organizationName || '',
        force: false
      })
    } catch (_) {}
  }
  const amountYuan = Number(body.amountYuan != null ? body.amountYuan : body.amount)
  if (!Number.isFinite(amountYuan) || amountYuan < 0.01) throw fail('请输入支付金额，至少 0.01 元')
  if (amountYuan > 5000) throw fail('单笔金额请不超过 5000 元')
  const amountFen = wxpay.yuanToFen(amountYuan)
  const label = merchant.stallName
    ? `${merchant.name}-${merchant.stallName}`
    : merchant.name || '乐多多收款'
  const order = await wxpay.createJsapiOrder({
    openid: String(openid || '').trim(),
    description: `档口收款 ${label}`.slice(0, 127),
    amountFen,
    attach: `stall=${stallMchid}`.slice(0, 128)
  })
  return {
    stallMchid,
    payMchid: order.mchId,
    merchantName: merchant.name,
    stallName: merchant.stallName,
    amountYuan: amountFen / 100,
    amountFen,
    outTradeNo: order.outTradeNo,
    payment: order.payment,
    tip: '调起微信支付后，已领且满足门槛的代金券会自动抵扣'
  }
}

/**
 * 生成「扫码进小程序领券页」的小程序码，可下载打印。
 * scene: a=<activityId>，进入 pages/wx-coupon/wx-coupon 后需登录再领。
 */
async function makeActivityQr(admin, activityId, origin = '') {
  const cos = require('./cos')
  const wxcode = require('./wxcode')
  const id = String(activityId || '').trim()
  if (!id) throw fail('缺少活动 ID')
  const rows = await q('SELECT * FROM wx_coupon_activity WHERE id=? LIMIT 1', [id])
  if (!rows[0]) throw fail('活动不存在')
  if (admin) {
    try {
      rbac.assertOwnedRow(admin, rows[0], '活动')
    } catch (err) {
      throw err
    }
  }
  const act = mapActivity(rows[0])
  const scene = `a=${act.id}`.slice(0, 32)
  const page = 'pages/wx-coupon/wx-coupon'
  let qrPath = act.qrPath || ''
  let warning = ''
  try {
    const buf = await wxcode.getWxaCodeUnlimited({ scene, page })
    const put = await cos.putObject({
      key: `qrcodes/wx_act_${act.id}.png`,
      buffer: buf,
      mime: 'image/png',
      originalName: 'wx-act-qrcode.png'
    })
    qrPath = put.path
    await q('UPDATE wx_coupon_activity SET qr_path=?, updated_at=? WHERE id=?', [qrPath, Date.now(), act.id])
  } catch (err) {
    warning = (err && err.message) || '小程序码生成失败'
  }
  return {
    activityId: act.id,
    name: act.displayTitle || act.name,
    faceYuan: act.faceYuan,
    thresholdYuan: act.thresholdYuan,
    organizationId: act.organizationId,
    scene,
    page,
    path: `${page}?scene=${encodeURIComponent(scene)}`,
    qrPath: cos.resolveDisplayUrl(qrPath, origin),
    warning,
    tip: '用户扫码进入领券页，登录后即可领取该活动优惠券'
  }
}
