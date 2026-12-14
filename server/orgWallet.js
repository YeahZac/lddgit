/**
 * B 端公司本地预付钱包：额度记账、建批冻结、核销消耗。
 * 路径2：B 银行转账直充制券方微信运营账户；LDD 本地钱包按公司记额度。
 * 微信到账成功后同步入本地可用余额。
 */
const crypto = require('crypto')
const db = require('./db')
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

function isOps(admin) {
  return !!(admin && (admin.isSuper || admin.isOpsOrg))
}

function yuanToCent(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(n * 100)
}

function centToYuan(cent) {
  return (Number(cent) || 0) / 100
}

function platformPayee() {
  const wxpay = require('./wxpay')
  const pay = wxpay.status()
  return {
    mode: 'wx_ops',
    mchId: pay.mchId || wxpay.MAKER_MCH_ID,
    accountName: '',
    bankName: '',
    bankAccount: '',
    note: '请按每笔充值单展示的微信运营账户收款信息转账；到账后点「同步到账」入本地额度。'
  }
}

function wxStateLabel(state) {
  return (
    {
      SUCCESS: '微信已到账',
      RECHARGING: '充值中',
      CLOSED: '已关闭'
    }[String(state || '')] || (state ? String(state) : '待转账')
  )
}

function transferFromRow(row) {
  if (!row) return null
  const accountNo = row.wx_transfer_account_no || ''
  if (!accountNo && !row.wx_out_recharge_no) return null
  return {
    outRechargeNo: row.wx_out_recharge_no || row.remittance_code || '',
    rechargeId: row.wx_recharge_id || '',
    state: row.wx_recharge_state || '',
    stateLabel: wxStateLabel(row.wx_recharge_state),
    bankName: row.wx_transfer_bank_name || '财付通-备付金账户',
    accountName: row.wx_transfer_account_name || '',
    accountNo,
    bankCode: row.wx_transfer_bank_code || '991584000049',
    sameNameRequired: true,
    sameNameHint:
      '微信规定转账充值须同名：只能用与收款户名完全一致的银行账户转出（海川众核对公户），不能用其它 B 公司账户直接转入。'
  }
}

async function ensureWallet(organizationId) {
  const orgId = Number(organizationId) || 0
  if (!orgId) throw fail('缺少公司')
  const rows = await q('SELECT * FROM cms_org_wallet WHERE organization_id=? LIMIT 1', [orgId])
  if (rows[0]) return mapWallet(rows[0])
  const now = Date.now()
  await q(
    'INSERT INTO cms_org_wallet (organization_id, available_cent, frozen_cent, consumed_cent, updated_at) VALUES (?,?,0,0,?)',
    [orgId, 0, now]
  )
  return mapWallet({
    organization_id: orgId,
    available_cent: 0,
    frozen_cent: 0,
    consumed_cent: 0,
    updated_at: now
  })
}

function mapWallet(row) {
  return {
    organizationId: Number(row.organization_id) || 0,
    availableCent: Number(row.available_cent) || 0,
    frozenCent: Number(row.frozen_cent) || 0,
    consumedCent: Number(row.consumed_cent) || 0,
    availableYuan: centToYuan(row.available_cent),
    frozenYuan: centToYuan(row.frozen_cent),
    consumedYuan: centToYuan(row.consumed_cent),
    updatedAt: Number(row.updated_at) || 0
  }
}

function mapLedger(row) {
  return {
    id: row.id,
    organizationId: Number(row.organization_id) || 0,
    organizationName: row.organization_name || '',
    kind: row.kind,
    amountCent: Number(row.amount_cent) || 0,
    amountYuan: centToYuan(row.amount_cent),
    availableAfter: Number(row.available_after) || 0,
    frozenAfter: Number(row.frozen_after) || 0,
    consumedAfter: Number(row.consumed_after) || 0,
    refType: row.ref_type || '',
    refId: row.ref_id || '',
    operatorAdminId: Number(row.operator_admin_id) || 0,
    remark: row.remark || '',
    createdAt: Number(row.created_at) || 0
  }
}

function mapRecharge(row, orgName = '') {
  const transfer = transferFromRow(row)
  return {
    id: row.id,
    organizationId: Number(row.organization_id) || 0,
    organizationName: orgName || row.organization_name || '',
    amountCent: Number(row.amount_cent) || 0,
    amountYuan: centToYuan(row.amount_cent),
    remittanceCode: row.remittance_code || '',
    channel: row.channel || (row.wx_out_recharge_no ? 'wx_ops' : 'legacy'),
    status: row.status || 'pending',
    receiptPath: row.receipt_path || '',
    bankSerial: row.bank_serial || '',
    payerName: row.payer_name || '',
    arrivedAt: Number(row.arrived_at) || 0,
    arrivedAmountCent: Number(row.arrived_amount_cent) || 0,
    arrivedAmountYuan: centToYuan(row.arrived_amount_cent),
    fundsArrived: !!Number(row.funds_arrived),
    wxCouponTopped: !!Number(row.wx_coupon_topped),
    wxOutRechargeNo: row.wx_out_recharge_no || '',
    wxRechargeId: row.wx_recharge_id || '',
    wxRechargeState: row.wx_recharge_state || '',
    wxRechargeStateLabel: wxStateLabel(row.wx_recharge_state),
    transfer,
    rejectReason: row.reject_reason || '',
    createdBy: Number(row.created_by) || 0,
    confirmedBy: Number(row.confirmed_by) || 0,
    confirmedAt: Number(row.confirmed_at) || 0,
    remark: row.remark || '',
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0
  }
}

async function resolveOrgId(admin, body = {}) {
  if (isOps(admin)) {
    const id = Number(body.organizationId || body.organization_id) || 0
    if (!id) throw fail('请选择 B 端公司')
    const rows = await q('SELECT id, is_ops, status FROM cms_organization WHERE id=? LIMIT 1', [id])
    if (!rows[0] || Number(rows[0].is_ops)) throw fail('请选择 B 端公司')
    if (rows[0].status !== 'active') throw fail('公司已停用')
    return id
  }
  const id = Number(admin && admin.organizationId) || 0
  if (!id) throw fail('当前账号没有所属公司')
  return id
}

async function assertOrgAccess(admin, organizationId) {
  if (isOps(admin)) return
  if (Number(admin.organizationId) !== Number(organizationId)) throw fail('只能查看本公司钱包', 403)
}

async function writeLedger(conn, payload) {
  const id = `wl_${crypto.randomBytes(8).toString('hex')}`
  await conn.query(
    `INSERT INTO cms_org_wallet_ledger
     (id, organization_id, kind, amount_cent, available_after, frozen_after, consumed_after,
      ref_type, ref_id, operator_admin_id, remark, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      payload.organizationId,
      payload.kind,
      payload.amountCent,
      payload.availableAfter,
      payload.frozenAfter,
      payload.consumedAfter,
      payload.refType || '',
      payload.refId || '',
      payload.operatorAdminId || 0,
      String(payload.remark || '').slice(0, 255),
      Date.now()
    ]
  )
  return id
}

async function getWallet(admin, query = {}) {
  if (isOps(admin) && !(query.organizationId || query.organization_id)) {
    const rows = await q(
      `SELECT COALESCE(SUM(available_cent),0) AS available_cent,
              COALESCE(SUM(frozen_cent),0) AS frozen_cent,
              COALESCE(SUM(consumed_cent),0) AS consumed_cent
       FROM cms_org_wallet`
    )
    const row = rows[0] || {}
    return {
      wallet: mapWallet({
        organization_id: 0,
        available_cent: row.available_cent,
        frozen_cent: row.frozen_cent,
        consumed_cent: row.consumed_cent,
        updated_at: Date.now()
      }),
      organization: null,
      allCompanies: true,
      payee: platformPayee(),
      pay: require('./wxpay').status()
    }
  }
  const orgId = await resolveOrgId(admin, query)
  await assertOrgAccess(admin, orgId)
  const wallet = await ensureWallet(orgId)
  const orgRows = await q('SELECT id, name, code FROM cms_organization WHERE id=? LIMIT 1', [orgId])
  return {
    wallet,
    organization: orgRows[0]
      ? {
          id: Number(orgRows[0].id),
          name: orgRows[0].name,
          code: orgRows[0].code
        }
      : null,
    allCompanies: false,
    payee: platformPayee(),
    pay: require('./wxpay').status()
  }
}

async function listLedgers(admin, query = {}) {
  if (isOps(admin) && !(query.organizationId || query.organization_id)) {
    const rows = await q(
      `SELECT l.*, o.name AS organization_name
       FROM cms_org_wallet_ledger l
       LEFT JOIN cms_organization o ON o.id=l.organization_id
       ORDER BY l.created_at DESC LIMIT 200`
    )
    return { list: rows.map(mapLedger), payee: platformPayee(), allCompanies: true }
  }
  const orgId = await resolveOrgId(admin, query)
  await assertOrgAccess(admin, orgId)
  const rows = await q(
    'SELECT * FROM cms_org_wallet_ledger WHERE organization_id=? ORDER BY created_at DESC LIMIT 200',
    [orgId]
  )
  return { list: rows.map(mapLedger), payee: platformPayee() }
}

async function listRecharges(admin, query = {}) {
  const params = []
  let sql = `SELECT r.*, o.name AS organization_name, o.invoice_title, o.tax_no
    FROM cms_org_recharge r
    LEFT JOIN cms_organization o ON o.id=r.organization_id`
  const where = []
  const scope = rbac.resolveDataScope(admin)
  if (!scope.all) {
    where.push('r.organization_id=?')
    params.push(scope.organizationId)
    if (scope.createdBy) {
      where.push('r.created_by=?')
      params.push(scope.createdBy)
    }
    if (query.status) {
      where.push('r.status=?')
      params.push(String(query.status))
    }
  } else {
    if (query.organizationId || query.organization_id) {
      where.push('r.organization_id=?')
      params.push(Number(query.organizationId || query.organization_id))
    }
    if (query.status) {
      where.push('r.status=?')
      params.push(String(query.status))
    }
  }
  if (where.length) sql += ` WHERE ${where.join(' AND ')}`
  sql += ' ORDER BY r.created_at DESC LIMIT 200'
  const rows = await q(sql, params)
  let organizations = []
  if (isOps(admin)) {
    organizations = await q(
      'SELECT id, name, code FROM cms_organization WHERE is_ops=0 ORDER BY id ASC'
    )
  }
  return {
    list: rows.map((row) => mapRecharge(row, row.organization_name || '')),
    organizations: organizations.map((row) => ({ id: Number(row.id), name: row.name, code: row.code })),
    payee: platformPayee()
  }
}

async function applyRecharge(body, admin) {
  const orgId = await resolveOrgId(admin, body)
  await assertOrgAccess(admin, orgId)
  const amountCent = yuanToCent(body.amountYuan != null ? body.amountYuan : body.amount)
  if (amountCent < 100) throw fail('充值金额至少 1 元')
  if (amountCent > 100000000) throw fail('单笔充值过大')
  const orgRows = await q('SELECT code, name FROM cms_organization WHERE id=? LIMIT 1', [orgId])
  if (!orgRows[0]) throw fail('公司不存在')
  const orgName = String(orgRows[0].name || '').trim()
  const code = String(orgRows[0].code || 'org').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'ORG'
  // 单号嵌入公司 ID + 编码，便于微信侧流水与本地对账区分 A/B
  const remittanceCode = `LDDO${orgId}${code}${Date.now().toString(36).toUpperCase().slice(-6)}${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`
  const outRechargeNo = remittanceCode.replace(/[^a-zA-Z0-9]/g, '')
  const now = Date.now()
  const id = `rc_${crypto.randomBytes(6).toString('hex')}`
  const receiptPath = String(body.receiptPath || body.receipt_path || '').trim().slice(0, 512)
  const payerName = String(body.payerName || '').trim().slice(0, 80)
  const remark = [
    `公司:${orgName}#${orgId}`,
    String(body.remark || '').trim()
  ]
    .filter(Boolean)
    .join('；')
    .slice(0, 255)

  const wxpay = require('./wxpay')
  let wxResult
  try {
    wxResult = await wxpay.applyBankTransferRecharge({
      outRechargeNo,
      amountCent,
      accountType: 'OPERATION'
    })
  } catch (err) {
    const detail = (err && err.detail) || {}
    const msg =
      detail.message ||
      (err && err.message) ||
      '申请微信运营账户充值失败'
    const hint =
      detail.code === 'NO_AUTH'
        ? '请在商户平台开通「转账充值」并确认 API 证书可用。'
        : '请确认制券商户已开通运营账户、转账充值，且云托管已配置商户 API 证书。'
    throw fail(`${msg} ${hint}`, err && err.status === 503 ? 503 : 400)
  }

  const account = (wxResult && wxResult.transfer_in_account) || {}
  const wxRechargeId = String((wxResult && wxResult.recharge_id) || '').slice(0, 40)
  await q(
    `INSERT INTO cms_org_recharge
     (id, organization_id, amount_cent, remittance_code, status, channel, receipt_path, bank_serial, payer_name,
      invoice_needed, invoice_no, invoice_status, wx_out_recharge_no, wx_recharge_id, wx_recharge_state,
      wx_transfer_bank_name, wx_transfer_account_name, wx_transfer_account_no, wx_transfer_bank_code, wx_transfer_json,
      created_by, remark, created_at, updated_at)
     VALUES (?,?,?,?, 'pending', 'wx_ops', ?, '', ?, 0, '', 'none', ?, ?, 'RECHARGING', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      orgId,
      amountCent,
      remittanceCode,
      receiptPath,
      payerName,
      outRechargeNo,
      wxRechargeId,
      String(account.bank_name || '').slice(0, 80),
      String(account.bank_account_name || '').slice(0, 255),
      String(account.bank_account_no || '').slice(0, 64),
      String(account.bank_code || '').slice(0, 32),
      JSON.stringify(wxResult || {}).slice(0, 8000),
      Number(admin && admin.id) || 0,
      remark,
      now,
      now
    ]
  )
  const rows = await q(
    `SELECT r.*, o.name AS organization_name
     FROM cms_org_recharge r LEFT JOIN cms_organization o ON o.id=r.organization_id WHERE r.id=? LIMIT 1`,
    [id]
  )
  const recharge = mapRecharge(rows[0], rows[0].organization_name || '')
  return {
    recharge,
    organizationId: orgId,
    organizationName: orgName,
    payee: platformPayee(),
    transfer: recharge.transfer,
    tip: `本单仅计入「${orgName}」额度。请转账 ¥${centToYuan(amountCent).toFixed(2)}（单号 ${outRechargeNo}），到账后点「同步到账」。其它公司不能共用此额度。`
  }
}

async function creditPendingRecharge(row, admin, extra = {}) {
  const id = row.id
  const arrivedAmountCent = Math.round(
    Number(extra.arrivedAmountCent != null ? extra.arrivedAmountCent : row.amount_cent) || 0
  )
  if (arrivedAmountCent <= 0) throw fail('实到金额无效')
  const now = Date.now()
  const bankSerial = String(extra.bankSerial != null ? extra.bankSerial : row.bank_serial || '').trim().slice(0, 80)
  const receiptPath = String(extra.receiptPath != null ? extra.receiptPath : row.receipt_path || '').trim().slice(0, 512)
  const payerName = String(extra.payerName != null ? extra.payerName : row.payer_name || '').trim().slice(0, 80)
  const wxState = String(extra.wxRechargeState || row.wx_recharge_state || 'SUCCESS').slice(0, 32)
  const remark = String(
    extra.remark ||
      [row.remark, `微信运营账户到账 ${wxState}`, bankSerial ? `流水 ${bankSerial}` : '']
        .filter(Boolean)
        .join('；')
  ).slice(0, 255)

  await db.withConnection(async (conn) => {
    await conn.query('BEGIN')
    try {
      const [locked] = await conn.query('SELECT * FROM cms_org_recharge WHERE id=? FOR UPDATE', [id])
      if (!locked[0] || locked[0].status !== 'pending') throw fail('该单已处理')
      await conn.query(
        `UPDATE cms_org_recharge SET status='credited', bank_serial=?, receipt_path=?, payer_name=?,
         arrived_at=?, arrived_amount_cent=?, funds_arrived=1, wx_coupon_topped=1,
         wx_recharge_state=?, confirmed_by=?, confirmed_at=?, remark=?, updated_at=? WHERE id=?`,
        [
          bankSerial,
          receiptPath,
          payerName,
          now,
          arrivedAmountCent,
          wxState,
          Number(admin && admin.id) || 0,
          now,
          remark,
          now,
          id
        ]
      )
      const orgId = Number(locked[0].organization_id)
      const [wallets] = await conn.query('SELECT * FROM cms_org_wallet WHERE organization_id=? FOR UPDATE', [orgId])
      let available = 0
      let frozen = 0
      let consumed = 0
      if (!wallets[0]) {
        await conn.query(
          'INSERT INTO cms_org_wallet (organization_id, available_cent, frozen_cent, consumed_cent, updated_at) VALUES (?,?,0,0,?)',
          [orgId, arrivedAmountCent, now]
        )
        available = arrivedAmountCent
      } else {
        available = Number(wallets[0].available_cent) + arrivedAmountCent
        frozen = Number(wallets[0].frozen_cent) || 0
        consumed = Number(wallets[0].consumed_cent) || 0
        await conn.query(
          'UPDATE cms_org_wallet SET available_cent=?, updated_at=? WHERE organization_id=?',
          [available, now, orgId]
        )
      }
      await writeLedger(conn, {
        organizationId: orgId,
        kind: 'recharge',
        amountCent: arrivedAmountCent,
        availableAfter: available,
        frozenAfter: frozen,
        consumedAfter: consumed,
        refType: 'recharge',
        refId: id,
        operatorAdminId: Number(admin && admin.id) || 0,
        remark: `运营账户充值入账 ¥${centToYuan(arrivedAmountCent).toFixed(2)}（仅公司#${orgId}）`
      })
      await conn.query('COMMIT')
    } catch (err) {
      await conn.query('ROLLBACK')
      throw err
    }
  })
  const next = await q(
    `SELECT r.*, o.name AS organization_name FROM cms_org_recharge r
     LEFT JOIN cms_organization o ON o.id=r.organization_id WHERE r.id=? LIMIT 1`,
    [id]
  )
  return {
    recharge: mapRecharge(next[0], next[0].organization_name || ''),
    wallet: await ensureWallet(next[0].organization_id),
    organizationId: Number(next[0].organization_id) || 0,
    organizationName: next[0].organization_name || '',
    credited: true
  }
}

/** 查询微信充值单；SUCCESS 则自动写入本公司本地额度。 */
async function syncRecharge(body, admin) {
  const id = String((body && body.id) || '').trim()
  if (!id) throw fail('缺少充值单')
  const rows = await q(
    `SELECT r.*, o.name AS organization_name FROM cms_org_recharge r
     LEFT JOIN cms_organization o ON o.id=r.organization_id WHERE r.id=? LIMIT 1`,
    [id]
  )
  const row = rows[0]
  if (!row) throw fail('充值单不存在')
  await assertOrgAccess(admin, Number(row.organization_id))
  if (row.status === 'credited') {
    return { recharge: mapRecharge(row, row.organization_name || ''), credited: false, message: '已入账' }
  }
  if (row.status === 'rejected') throw fail('该单已驳回')
  if (row.status !== 'pending') throw fail('该单状态不可同步')

  const outNo = String(row.wx_out_recharge_no || row.remittance_code || '').replace(/[^a-zA-Z0-9]/g, '')
  if (!outNo) throw fail('该单无微信充值单号，无法同步')

  const wxpay = require('./wxpay')
  let wx
  try {
    wx = await wxpay.queryBankTransferRecharge(outNo)
  } catch (err) {
    const detail = (err && err.detail) || {}
    throw fail(detail.message || (err && err.message) || '查询微信充值结果失败', err && err.status === 503 ? 503 : 400)
  }

  const state = String((wx && wx.recharge_state) || '').toUpperCase()
  const bankInfo = (wx && wx.bank_transfer_info) || {}
  await q(
    `UPDATE cms_org_recharge SET wx_recharge_state=?, wx_recharge_id=COALESCE(NULLIF(?, ''), wx_recharge_id),
     bank_serial=CASE WHEN ? <> '' THEN ? ELSE bank_serial END,
     payer_name=CASE WHEN ? <> '' THEN ? ELSE payer_name END,
     wx_transfer_json=?, updated_at=? WHERE id=?`,
    [
      state,
      String((wx && wx.recharge_id) || '').slice(0, 40),
      String(bankInfo.bill_no || '').slice(0, 80),
      String(bankInfo.bill_no || '').slice(0, 80),
      String(bankInfo.bank_name || '').slice(0, 80),
      String(bankInfo.bank_name || '').slice(0, 80),
      JSON.stringify(wx || {}).slice(0, 8000),
      Date.now(),
      id
    ]
  )

  if (state === 'CLOSED') {
    await q(
      `UPDATE cms_org_recharge SET status='rejected', reject_reason=?, confirmed_by=?, confirmed_at=?, updated_at=? WHERE id=? AND status='pending'`,
      [
        String((wx && wx.recharge_state_desc) || '微信充值单已关闭').slice(0, 255),
        Number(admin && admin.id) || 0,
        Date.now(),
        Date.now(),
        id
      ]
    )
    const closed = await q(
      `SELECT r.*, o.name AS organization_name FROM cms_org_recharge r
       LEFT JOIN cms_organization o ON o.id=r.organization_id WHERE r.id=? LIMIT 1`,
      [id]
    )
    return {
      recharge: mapRecharge(closed[0], closed[0].organization_name || ''),
      credited: false,
      message: closed[0].reject_reason || '微信充值单已关闭'
    }
  }

  if (state !== 'SUCCESS') {
    const latest = await q(
      `SELECT r.*, o.name AS organization_name FROM cms_org_recharge r
       LEFT JOIN cms_organization o ON o.id=r.organization_id WHERE r.id=? LIMIT 1`,
      [id]
    )
    return {
      recharge: mapRecharge(latest[0], latest[0].organization_name || ''),
      credited: false,
      message: state === 'RECHARGING' ? '微信侧充值中，请完成转账后稍后同步' : `微信状态：${wxStateLabel(state)}`
    }
  }

  const wxAmount = wx && wx.recharge_amount && wx.recharge_amount.amount != null
    ? Math.round(Number(wx.recharge_amount.amount))
    : Number(row.amount_cent)
  return creditPendingRecharge(row, admin, {
    arrivedAmountCent: wxAmount > 0 ? wxAmount : Number(row.amount_cent),
    bankSerial: String(bankInfo.bill_no || row.bank_serial || '').slice(0, 80),
    payerName: String(row.payer_name || bankInfo.bank_name || '').slice(0, 80),
    wxRechargeState: 'SUCCESS',
    remark: [row.remark, '微信运营账户充值成功自动入账'].filter(Boolean).join('；')
  })
}

/** 平台审批：优先同步微信；仅无微信单号的历史单可手工确认。 */
async function confirmRecharge(body, admin) {
  if (!isOps(admin)) throw fail('仅平台管理员可审批到账', 403)
  const id = String(body.id || '').trim()
  if (!id) throw fail('缺少充值单')
  const rows = await q('SELECT * FROM cms_org_recharge WHERE id=? LIMIT 1', [id])
  const row = rows[0]
  if (!row) throw fail('充值单不存在')
  if (row.status !== 'pending') throw fail('该单已处理')

  if (row.wx_out_recharge_no || row.channel === 'wx_ops') {
    const synced = await syncRecharge({ id }, admin)
    if (synced.credited) return synced
    if (body.forceManual === true || body.force_manual === true) {
      // 微信仍未 SUCCESS 时不允许强行入账，避免本地额度与运营账户脱节
      throw fail(synced.message || '微信侧尚未到账，不能入本地额度')
    }
    throw fail(synced.message || '微信侧尚未到账')
  }

  const bankSerial = String(body.bankSerial != null ? body.bankSerial : row.bank_serial || '').trim().slice(0, 80)
  const receiptPath = String(body.receiptPath != null ? body.receiptPath : row.receipt_path || '').trim().slice(0, 512)
  if (!bankSerial && !receiptPath) throw fail('历史充值单请填写银行流水号或回单')
  const arrivedAmountCent = body.arrivedAmountYuan != null
    ? yuanToCent(body.arrivedAmountYuan)
    : (Number(body.arrivedAmountCent) || Number(row.amount_cent) || 0)
  return creditPendingRecharge(row, admin, {
    arrivedAmountCent,
    bankSerial,
    receiptPath,
    payerName: String(body.payerName != null ? body.payerName : row.payer_name || '').trim().slice(0, 80),
    remark: String(body.remark != null ? body.remark : row.remark || '').trim(),
    wxRechargeState: 'SUCCESS'
  })
}

async function rejectRecharge(body, admin) {
  if (!isOps(admin)) throw fail('仅平台运营可驳回', 403)
  const id = String(body.id || '').trim()
  const reason = String(body.reason || body.rejectReason || '').trim().slice(0, 255)
  if (!id) throw fail('缺少充值单')
  if (!reason) throw fail('请填写驳回原因')
  const rows = await q('SELECT * FROM cms_org_recharge WHERE id=? LIMIT 1', [id])
  if (!rows[0]) throw fail('充值单不存在')
  if (rows[0].status !== 'pending') throw fail('该单已处理')
  await q(
    `UPDATE cms_org_recharge SET status='rejected', reject_reason=?, confirmed_by=?, confirmed_at=?, updated_at=? WHERE id=?`,
    [reason, Number(admin.id) || 0, Date.now(), Date.now(), id]
  )
  const next = await q('SELECT * FROM cms_org_recharge WHERE id=? LIMIT 1', [id])
  return { recharge: mapRecharge(next[0]) }
}

/** 建批前冻结；返回 ledger id。不足则抛错。 */
async function freezeForStock(organizationId, amountCent, refId, adminId, remark) {
  const orgId = Number(organizationId) || 0
  const amount = Math.round(Number(amountCent) || 0)
  if (!orgId || amount <= 0) throw fail('冻结金额无效')
  let ledgerId = ''
  await db.withConnection(async (conn) => {
    await conn.query('BEGIN')
    try {
      await conn.query(
        'INSERT IGNORE INTO cms_org_wallet (organization_id, available_cent, frozen_cent, consumed_cent, updated_at) VALUES (?,?,0,0,?)',
        [orgId, 0, Date.now()]
      )
      const [wallets] = await conn.query('SELECT * FROM cms_org_wallet WHERE organization_id=? FOR UPDATE', [orgId])
      const available = Number(wallets[0].available_cent) || 0
      const frozen = Number(wallets[0].frozen_cent) || 0
      const consumed = Number(wallets[0].consumed_cent) || 0
      if (available < amount) throw fail(`本地钱包余额不足，可用 ¥${centToYuan(available).toFixed(2)}，需要 ¥${centToYuan(amount).toFixed(2)}`)
      const nextAvailable = available - amount
      const nextFrozen = frozen + amount
      const now = Date.now()
      await conn.query(
        'UPDATE cms_org_wallet SET available_cent=?, frozen_cent=?, updated_at=? WHERE organization_id=?',
        [nextAvailable, nextFrozen, now, orgId]
      )
      ledgerId = await writeLedger(conn, {
        organizationId: orgId,
        kind: 'freeze',
        amountCent: amount,
        availableAfter: nextAvailable,
        frozenAfter: nextFrozen,
        consumedAfter: consumed,
        refType: 'stock',
        refId: String(refId || ''),
        operatorAdminId: Number(adminId) || 0,
        remark: remark || '建批冻结'
      })
      await conn.query('COMMIT')
    } catch (err) {
      await conn.query('ROLLBACK')
      throw err
    }
  })
  return { ledgerId, amountCent: amount }
}

async function unfreezeForStock(organizationId, amountCent, refId, adminId, remark) {
  const orgId = Number(organizationId) || 0
  const amount = Math.round(Number(amountCent) || 0)
  if (!orgId || amount <= 0) return { ok: true }
  await db.withConnection(async (conn) => {
    await conn.query('BEGIN')
    try {
      const [wallets] = await conn.query('SELECT * FROM cms_org_wallet WHERE organization_id=? FOR UPDATE', [orgId])
      if (!wallets[0]) {
        await conn.query('COMMIT')
        return
      }
      const available = Number(wallets[0].available_cent) || 0
      const frozen = Number(wallets[0].frozen_cent) || 0
      const consumed = Number(wallets[0].consumed_cent) || 0
      const use = Math.min(frozen, amount)
      const nextAvailable = available + use
      const nextFrozen = frozen - use
      const now = Date.now()
      await conn.query(
        'UPDATE cms_org_wallet SET available_cent=?, frozen_cent=?, updated_at=? WHERE organization_id=?',
        [nextAvailable, nextFrozen, now, orgId]
      )
      await writeLedger(conn, {
        organizationId: orgId,
        kind: 'unfreeze',
        amountCent: use,
        availableAfter: nextAvailable,
        frozenAfter: nextFrozen,
        consumedAfter: consumed,
        refType: 'stock',
        refId: String(refId || ''),
        operatorAdminId: Number(adminId) || 0,
        remark: remark || '建批失败解冻'
      })
      await conn.query('COMMIT')
    } catch (err) {
      await conn.query('ROLLBACK')
      throw err
    }
  })
  return { ok: true }
}

/** 核销补贴：从冻结转到已消耗（按 other_contribute 分）。 */
async function consumeFromFrozen(organizationId, amountCent, refId, remark) {
  const orgId = Number(organizationId) || 0
  const amount = Math.round(Number(amountCent) || 0)
  if (!orgId || amount <= 0) return { ok: true, skipped: true }
  await db.withConnection(async (conn) => {
    await conn.query('BEGIN')
    try {
      const [wallets] = await conn.query('SELECT * FROM cms_org_wallet WHERE organization_id=? FOR UPDATE', [orgId])
      if (!wallets[0]) {
        await conn.query('COMMIT')
        return
      }
      const available = Number(wallets[0].available_cent) || 0
      let frozen = Number(wallets[0].frozen_cent) || 0
      let consumed = Number(wallets[0].consumed_cent) || 0
      let fromFrozen = Math.min(frozen, amount)
      let fromAvailable = 0
      if (fromFrozen < amount) {
        fromAvailable = Math.min(available, amount - fromFrozen)
      }
      const use = fromFrozen + fromAvailable
      if (use <= 0) {
        await conn.query('COMMIT')
        return
      }
      frozen -= fromFrozen
      const nextAvailable = available - fromAvailable
      consumed += use
      const now = Date.now()
      await conn.query(
        'UPDATE cms_org_wallet SET available_cent=?, frozen_cent=?, consumed_cent=?, updated_at=? WHERE organization_id=?',
        [nextAvailable, frozen, consumed, now, orgId]
      )
      await writeLedger(conn, {
        organizationId: orgId,
        kind: 'consume',
        amountCent: use,
        availableAfter: nextAvailable,
        frozenAfter: frozen,
        consumedAfter: consumed,
        refType: 'redeem',
        refId: String(refId || ''),
        operatorAdminId: 0,
        remark: remark || '核销补贴消耗'
      })
      await conn.query('COMMIT')
    } catch (err) {
      await conn.query('ROLLBACK')
      throw err
    }
  })
  return { ok: true }
}

/** 运营手动释放批次剩余冻结。 */
async function releaseStockRemain(organizationId, amountCent, refId, adminId) {
  return unfreezeForStock(organizationId, amountCent, refId, adminId, '释放批次剩余冻结')
}

module.exports = {
  platformPayee,
  ensureWallet,
  getWallet,
  listLedgers,
  listRecharges,
  applyRecharge,
  syncRecharge,
  confirmRecharge,
  rejectRecharge,
  freezeForStock,
  unfreezeForStock,
  consumeFromFrozen,
  releaseStockRemain,
  resolveOrgId,
  yuanToCent,
  centToYuan
}
