/**
 * B 端公司本地预付钱包：充值核验入账、建批冻结、核销消耗。
 * 与微信运营账户（1118007658）是两套账；本地入账不等于微信已充值。
 */
const crypto = require('crypto')
const db = require('./db')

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
  return {
    accountName: String(process.env.PLATFORM_BANK_ACCOUNT_NAME || process.env.PLATFORM_PAYEE_NAME || '平台收款主体（请在环境变量配置）').trim(),
    bankName: String(process.env.PLATFORM_BANK_NAME || '请配置 PLATFORM_BANK_NAME').trim(),
    bankAccount: String(process.env.PLATFORM_BANK_ACCOUNT || '请配置 PLATFORM_BANK_ACCOUNT').trim(),
    note: '到账指转入平台签约主体对公账户，不是 B 公司自己的账户，也不等于微信运营账户已充值。税务处理以财务制度与合同为准。'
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

function mapRecharge(row) {
  return {
    id: row.id,
    organizationId: Number(row.organization_id) || 0,
    amountCent: Number(row.amount_cent) || 0,
    amountYuan: centToYuan(row.amount_cent),
    remittanceCode: row.remittance_code || '',
    status: row.status || 'pending',
    receiptPath: row.receipt_path || '',
    bankSerial: row.bank_serial || '',
    payerName: row.payer_name || '',
    arrivedAt: Number(row.arrived_at) || 0,
    arrivedAmountCent: Number(row.arrived_amount_cent) || 0,
    arrivedAmountYuan: centToYuan(row.arrived_amount_cent),
    invoiceNeeded: !!Number(row.invoice_needed),
    invoiceNo: row.invoice_no || '',
    invoiceStatus: row.invoice_status || 'none',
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
  const orgId = await resolveOrgId(admin, query)
  await assertOrgAccess(admin, orgId)
  const wallet = await ensureWallet(orgId)
  const orgRows = await q('SELECT id, name, code, invoice_title, tax_no FROM cms_organization WHERE id=? LIMIT 1', [orgId])
  return {
    wallet,
    organization: orgRows[0]
      ? {
          id: Number(orgRows[0].id),
          name: orgRows[0].name,
          code: orgRows[0].code,
          invoiceTitle: orgRows[0].invoice_title || '',
          taxNo: orgRows[0].tax_no || ''
        }
      : null,
    payee: platformPayee(),
    pay: require('./wxpay').status()
  }
}

async function listLedgers(admin, query = {}) {
  if (isOps(admin) && !(query.organizationId || query.organization_id)) {
    const rows = await q('SELECT * FROM cms_org_wallet_ledger ORDER BY created_at DESC LIMIT 200')
    return { list: rows.map(mapLedger), payee: platformPayee() }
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
  let sql = 'SELECT * FROM cms_org_recharge'
  if (!isOps(admin)) {
    sql += ' WHERE organization_id=?'
    params.push(Number(admin.organizationId) || 0)
  } else if (query.organizationId || query.organization_id) {
    sql += ' WHERE organization_id=?'
    params.push(Number(query.organizationId || query.organization_id))
  } else if (query.status) {
    sql += ' WHERE status=?'
    params.push(String(query.status))
  }
  if (isOps(admin) && query.status && (query.organizationId || query.organization_id)) {
    sql = 'SELECT * FROM cms_org_recharge WHERE organization_id=? AND status=?'
    params.length = 0
    params.push(Number(query.organizationId || query.organization_id), String(query.status))
  }
  sql += ' ORDER BY created_at DESC LIMIT 200'
  const rows = await q(sql, params)
  let organizations = []
  if (isOps(admin)) {
    organizations = await q(
      'SELECT id, name, code FROM cms_organization WHERE is_ops=0 ORDER BY id ASC'
    )
  }
  return {
    list: rows.map(mapRecharge),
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
  const code = String(orgRows[0].code || 'org').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase() || 'ORG'
  const remittanceCode = `LDD${code}${Date.now().toString(36).toUpperCase().slice(-6)}`
  const now = Date.now()
  const id = `rc_${crypto.randomBytes(6).toString('hex')}`
  const receiptPath = String(body.receiptPath || body.receipt_path || '').trim().slice(0, 512)
  await q(
    `INSERT INTO cms_org_recharge
     (id, organization_id, amount_cent, remittance_code, status, receipt_path, bank_serial, payer_name,
      invoice_needed, invoice_no, invoice_status, created_by, remark, created_at, updated_at)
     VALUES (?,?,?,?, 'pending', ?,?,?,?,?, 'none', ?,?,?,?)`,
    [
      id,
      orgId,
      amountCent,
      remittanceCode,
      receiptPath,
      String(body.bankSerial || '').trim().slice(0, 80),
      String(body.payerName || '').trim().slice(0, 80),
      body.invoiceNeeded === true || body.invoice_needed === true ? 1 : 0,
      String(body.invoiceNo || '').trim().slice(0, 64),
      Number(admin && admin.id) || 0,
      String(body.remark || '').trim().slice(0, 255),
      now,
      now
    ]
  )
  const rows = await q('SELECT * FROM cms_org_recharge WHERE id=? LIMIT 1', [id])
  return {
    recharge: mapRecharge(rows[0]),
    organizationName: orgRows[0].name,
    payee: platformPayee(),
    tip: `请对公转账 ${centToYuan(amountCent).toFixed(2)} 元到平台收款账户，附言填写识别码 ${remittanceCode}。运营核对银行流水后确认到账才会入账。`
  }
}

async function confirmRecharge(body, admin) {
  if (!isOps(admin)) throw fail('仅平台运营可确认到账', 403)
  const id = String(body.id || '').trim()
  if (!id) throw fail('缺少充值单')
  const rows = await q('SELECT * FROM cms_org_recharge WHERE id=? LIMIT 1', [id])
  const row = rows[0]
  if (!row) throw fail('充值单不存在')
  if (row.status !== 'pending') throw fail('该单已处理')
  const bankSerial = String(body.bankSerial != null ? body.bankSerial : row.bank_serial || '').trim().slice(0, 80)
  const receiptPath = String(body.receiptPath != null ? body.receiptPath : row.receipt_path || '').trim().slice(0, 512)
  if (!bankSerial && !receiptPath) throw fail('确认到账需填写银行流水号或上传回单')
  const arrivedAmountCent = body.arrivedAmountYuan != null
    ? yuanToCent(body.arrivedAmountYuan)
    : (Number(body.arrivedAmountCent) || Number(row.amount_cent) || 0)
  if (arrivedAmountCent <= 0) throw fail('实到金额无效')
  if (arrivedAmountCent !== Number(row.amount_cent)) {
    // 允许实到与申请不一致，但以实到入账，并记备注
  }
  const payerName = String(body.payerName != null ? body.payerName : row.payer_name || '').trim().slice(0, 80)
  const arrivedAt = body.arrivedAt ? Number(body.arrivedAt) : Date.now()
  const now = Date.now()

  await db.withConnection(async (conn) => {
    await conn.query('BEGIN')
    try {
      const [locked] = await conn.query('SELECT * FROM cms_org_recharge WHERE id=? FOR UPDATE', [id])
      if (!locked[0] || locked[0].status !== 'pending') throw fail('该单已处理')
      await conn.query(
        `UPDATE cms_org_recharge SET status='credited', bank_serial=?, receipt_path=?, payer_name=?,
         arrived_at=?, arrived_amount_cent=?, confirmed_by=?, confirmed_at=?,
         invoice_status=?, invoice_no=?, remark=?, updated_at=? WHERE id=?`,
        [
          bankSerial,
          receiptPath,
          payerName,
          arrivedAt,
          arrivedAmountCent,
          Number(admin.id) || 0,
          now,
          body.invoiceStatus || locked[0].invoice_status || 'none',
          String(body.invoiceNo != null ? body.invoiceNo : locked[0].invoice_no || '').slice(0, 64),
          String(body.remark != null ? body.remark : locked[0].remark || '').slice(0, 255),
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
        operatorAdminId: Number(admin.id) || 0,
        remark: `确认到账 ${centToYuan(arrivedAmountCent).toFixed(2)} 元；税务处理以财务制度与合同为准`
      })
      await conn.query('COMMIT')
    } catch (err) {
      await conn.query('ROLLBACK')
      throw err
    }
  })
  const next = await q('SELECT * FROM cms_org_recharge WHERE id=? LIMIT 1', [id])
  return { recharge: mapRecharge(next[0]), wallet: await ensureWallet(next[0].organization_id) }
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
