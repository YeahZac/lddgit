/**
 * 乐多多后台的组织、角色、账号和模块权限。
 * 逻辑对齐运营台的 B 端账号体系，栏目换成乐多多自己的后台模块。
 * 公司数据目前仍是全站一份，所以内容编辑只对运营组织开放；公司账号先管组织和账号。
 */
const crypto = require('crypto')
const db = require('./db')

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
const OPS_ORG_CODE = 'leduo'
const OPS_ORG_NAME = '海川众核'

const MODULES = [
  { key: 'overview', group: '工作台', label: '工作台' },
  { key: 'wxBoard', group: '运营商管理', label: '优惠券数据' },
  { key: 'wxActs', group: '运营商管理', label: '微信优惠券' },
  // wxNotify（核销回调）整商户号只配一次，不再作为可见模块；旧角色里若仍有该 key 不影响鉴权兼容
  { key: 'wxWallet', group: '运营商管理', label: '发券预算' },
  { key: 'bendMerchants', group: '运营商管理', label: '核销商户' },
  { key: 'bendCoupons', group: '运营商管理', label: '门店乐豆券' },
  { key: 'coupons', group: '乐豆', label: '首页消费券' },
  { key: 'checkin', group: '乐豆', label: '签到' },
  { key: 'steps', group: '乐豆', label: '步数兑换' },
  { key: 'goods', group: '乐豆', label: '限时兑换' },
  { key: 'lottery', group: '乐豆', label: '抽奖' },
  { key: 'draws', group: '乐豆', label: '中奖记录' },
  { key: 'home', group: '小程序', label: '首页文案' },
  { key: 'banners', group: '小程序', label: '轮播' },
  { key: 'articles', group: '小程序', label: '文章' },
  { key: 'materials', group: '小程序', label: '物料' },
  { key: 'mine', group: '小程序', label: '我的页' },
  { key: 'blessings', group: '小程序', label: '祝福模板' },
  { key: 'moods', group: '小程序', label: '心情标签' },
  { key: 'memo', group: '小程序', label: '备忘说明' },
  { key: 'users', group: '用户', label: '小程序用户' },
  { key: 'bendUsers', group: '系统设置', label: 'B端公司维护' },
  { key: 'bendStaff', group: '系统设置', label: 'B端账号与权限' },
  { key: 'walletApprove', group: '系统设置', label: '预算到账审核' },
  { key: 'staff', group: '系统设置', label: '账号与权限' }
]

const CONTENT_KEYS = ['home', 'banners', 'articles', 'materials', 'steps', 'goods', 'coupons', 'checkin', 'lottery', 'draws']
/** @deprecated 已改为仅自己/整个公司单选；保留兼容旧库字段迁移 */
const BEND_DATA_MODULE_KEYS = ['bendMerchants', 'bendCoupons', 'users', 'wxBoard', 'wxActs', 'wxWallet']
const ALL_MODULE_KEYS = MODULES.map((item) => item.key)
/** 旧角色曾把「发券统计+微信发券」合成一个 wxCoupons */
const LEGACY_MODULE_EXPAND = {
  wxCoupons: ['wxBoard', 'wxActs']
}

const BUILTIN_ROLES = {
  super_admin: { name: '超级管理员', modules: ALL_MODULE_KEYS },
  ops: {
    name: '运营',
    modules: ALL_MODULE_KEYS.filter((key) => key !== 'staff')
  },
  company: {
    name: '公司管理员',
    modules: ['overview', 'wxBoard', 'wxActs', 'wxWallet', 'bendMerchants', 'bendCoupons', 'users', 'bendUsers', 'bendStaff']
  },
  /** B 端仅本公司发券预算补充：不能审批、不能建批、不能管商户 */
  company_recharge: {
    name: '预算管理员',
    modules: ['overview', 'wxWallet']
  }
}

function normalizeModuleKeys(keys) {
  const out = []
  const seen = new Set()
  for (const raw of keys || []) {
    const key = String(raw || '').trim()
    if (!key) continue
    const expanded = LEGACY_MODULE_EXPAND[key] || [key]
    for (const item of expanded) {
      if (!ALL_MODULE_KEYS.includes(item) || seen.has(item)) continue
      seen.add(item)
      out.push(item)
    }
  }
  return out
}

function hasModule(admin, key) {
  if (!admin) return false
  if (admin.isSuper) return true
  return (admin.permissions || []).includes(key)
}

function hasAnyModule(admin, keys) {
  return (keys || []).some((key) => hasModule(admin, key))
}

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  return error
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex')
  return `scrypt$${salt}$${hash}`
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const want = Buffer.from(parts[2], 'hex')
  const got = crypto.scryptSync(String(password), parts[1], 32)
  if (want.length !== got.length) return false
  return crypto.timingSafeEqual(want, got)
}

async function q(sql, params = []) {
  return db.withConnection(async (conn) => {
    const [rows] = await conn.query(sql, params)
    return rows
  })
}

function parseModules(raw) {
  if (Array.isArray(raw)) {
    return normalizeModuleKeys(raw).filter((key) => BEND_DATA_MODULE_KEYS.includes(key))
  }
  try {
    const parsed = JSON.parse(String(raw || '[]'))
    return Array.isArray(parsed) ? parseModules(parsed) : []
  } catch (_) {
    return []
  }
}

function isOpsAdmin(admin) {
  return !!(admin && (admin.isSuper || admin.isOpsOrg))
}

/** B 端「整个公司」时可看/管本公司全部账号；「仅自己」只能管自己 */
function canManageOrgStaff(admin) {
  if (!admin) return false
  if (admin.isSuper || admin.isOpsOrg) return true
  return String(admin.bendDataScope || '') === 'company'
}

/**
 * 业务数据范围（对齐全民优享）：
 * - 超管/海川众核运营：全站
 * - 整个公司：本公司全部
 * - 仅自己：本公司且 created_by=本人（无创建人字段的资源另有规则）
 */
function resolveDataScope(admin) {
  if (!admin) {
    const err = fail('未登录', 401)
    throw err
  }
  if (admin.isSuper || admin.isOpsOrg) {
    return { all: true, organizationId: 0, createdBy: 0, companyWide: true }
  }
  const organizationId = Number(admin.organizationId) || 0
  if (!organizationId) throw fail('账号未绑定公司', 403)
  const companyWide = String(admin.bendDataScope || '') === 'company'
  return {
    all: false,
    organizationId,
    createdBy: companyWide ? 0 : Number(admin.id) || 0,
    companyWide
  }
}

function assertOwnedRow(admin, row, label = '数据') {
  const scope = resolveDataScope(admin)
  if (scope.all) return
  const orgId = Number(row && (row.organization_id != null ? row.organization_id : row.organizationId)) || 0
  if (orgId !== scope.organizationId) throw fail(`只能管理本公司${label}`, 403)
  if (scope.createdBy) {
    const owner = Number(row && (row.created_by != null ? row.created_by : row.createdBy)) || 0
    if (owner !== scope.createdBy) throw fail(`仅可管理自己创建的${label}`, 403)
  }
}

function actorPermissions(admin) {
  if (!admin) return []
  if (admin.isSuper) return ALL_MODULE_KEYS.slice()
  return (admin.permissions || []).slice()
}

function isStrictSubset(candidate, actorMods) {
  const cand = [...new Set(candidate || [])]
  const actor = new Set(actorMods || [])
  if (!cand.length) return actor.size > 0
  if (cand.some((key) => !actor.has(key))) return false
  return cand.length < actor.size
}

function assertModule(admin, key) {
  if (!admin) throw fail('未登录', 401)
  if (admin.isSuper) return
  const perms = admin.permissions || []
  if (perms.includes(key)) return
  if (key === 'staff' && perms.includes('bendStaff')) return
  throw fail('无权限访问该模块', 403)
}

function assertStaff(admin) {
  if (!admin) return
  if (admin.isSuper) return
  const perms = admin.permissions || []
  if (perms.includes('staff') || perms.includes('bendStaff')) return
  assertModule(admin, 'staff')
}

async function rolePerms(roleId) {
  const rows = await q('SELECT module_key FROM cms_role_perm WHERE role_id=?', [Number(roleId) || 0])
  return normalizeModuleKeys(rows.map((row) => row.module_key))
}

async function setRolePerms(roleId, modules) {
  const keys = normalizeModuleKeys(modules)
  await db.withConnection(async (conn) => {
    await conn.query('DELETE FROM cms_role_perm WHERE role_id=?', [roleId])
    for (const key of keys) {
      await conn.query('INSERT INTO cms_role_perm (role_id, module_key) VALUES (?,?)', [roleId, key])
    }
  })
}

async function migrateAllRoleModules() {
  const roles = await q('SELECT id, code FROM cms_role')
  for (const role of roles) {
    const rows = await q('SELECT module_key FROM cms_role_perm WHERE role_id=?', [role.id])
    const raw = rows.map((row) => row.module_key)
    let next = normalizeModuleKeys(raw)
    // 旧「发券」权迁到拆分菜单后：有摊位/门店的 B 端角色默认补上钱包，避免只见 2 项
    if (role.code !== 'ops' && role.code !== 'super_admin') {
      const hasCoupon = next.includes('wxBoard') || next.includes('wxActs') || raw.includes('wxCoupons')
      const hasBend = next.includes('bendMerchants') || next.includes('bendCoupons')
      if (hasCoupon && hasBend && !next.includes('wxWallet')) {
        next = normalizeModuleKeys(next.concat(['wxWallet']))
      }
    }
    const rawSet = new Set(raw)
    const changed = next.length !== raw.length || next.some((key) => !rawSet.has(key)) || raw.some((key) => LEGACY_MODULE_EXPAND[key])
    if (changed) await setRolePerms(role.id, next)
  }
  const admins = await q('SELECT id, bend_company_modules FROM cms_admin WHERE bend_company_modules IS NOT NULL AND bend_company_modules<>\'\' AND bend_company_modules<>\'[]\'')
  for (const admin of admins) {
    let parsed = []
    try { parsed = JSON.parse(String(admin.bend_company_modules || '[]')) } catch (_) { parsed = [] }
    if (!Array.isArray(parsed) || !parsed.length) continue
    const next = parseModules(parsed)
    const before = parsed.map((item) => String(item || '').trim()).filter(Boolean).sort().join(',')
    const after = next.slice().sort().join(',')
    if (before !== after) {
      await q('UPDATE cms_admin SET bend_company_modules=?, updated_at=? WHERE id=?', [JSON.stringify(next), Date.now(), admin.id])
    }
  }
}

function orgLogoPath(value) {
  try {
    return require('./cos').toStoragePath(value).slice(0, 512)
  } catch (_) {
    return String(value || '').trim().slice(0, 512)
  }
}

async function getOrganization(id) {
  const rows = await q('SELECT * FROM cms_organization WHERE id=? LIMIT 1', [Number(id) || 0])
  const row = rows[0]
  if (!row) return null
  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    isOps: !!Number(row.is_ops),
    status: row.status,
    channelCode: row.channel_code || row.code || '',
    qrPath: row.qr_path || '',
    logo: row.logo || '',
    brief: row.brief || '',
    contact: row.contact || '',
    phone: row.phone || '',
    invoiceTitle: row.invoice_title || '',
    taxNo: row.tax_no || '',
    bankName: row.bank_name || '',
    bankAccount: row.bank_account || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at)
  }
}

async function mapRole(row) {
  if (!row) return null
  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    builtin: !!Number(row.builtin),
    modules: await rolePerms(row.id),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at)
  }
}

async function mapAdmin(row, withPerms = true) {
  if (!row) return null
  const roles = await q('SELECT * FROM cms_role WHERE id=? LIMIT 1', [Number(row.role_id) || 0])
  const role = roles[0]
  const org = await getOrganization(row.organization_id)
  const isSuper = !!Number(row.is_super) || !!(role && role.code === 'super_admin')
  const legacyModules = parseModules(row.bend_company_modules)
  const scope = String(row.bend_data_scope || '') === 'company' || legacyModules.length ? 'company' : 'self'
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name || '',
    roleId: Number(row.role_id) || 0,
    roleCode: (role && role.code) || '',
    roleName: (role && role.name) || '',
    organizationId: Number(row.organization_id) || 0,
    organizationName: (org && org.name) || '',
    isOpsOrg: !!(org && org.isOps) || isSuper,
    bendDataScope: scope,
    bendCompanyModules: [],
    status: row.status || 'active',
    isSuper,
    permissions: isSuper ? ALL_MODULE_KEYS.slice() : (withPerms ? await rolePerms(row.role_id) : []),
    lastLoginAt: Number(row.last_login_at) || 0
  }
}

async function ensureOpsOrganization() {
  const rows = await q('SELECT * FROM cms_organization WHERE code=? LIMIT 1', [OPS_ORG_CODE])
  const now = Date.now()
  if (rows[0]) {
    if (String(rows[0].name || '') !== OPS_ORG_NAME) {
      await q('UPDATE cms_organization SET name=?, updated_at=? WHERE id=?', [OPS_ORG_NAME, now, rows[0].id])
    }
    return getOrganization(rows[0].id)
  }
  await q(
    'INSERT INTO cms_organization (code, name, is_ops, status, created_at, updated_at) VALUES (?,?,1,?, ?,?)',
    [OPS_ORG_CODE, OPS_ORG_NAME, 'active', now, now]
  )
  const created = await q('SELECT id FROM cms_organization WHERE code=? LIMIT 1', [OPS_ORG_CODE])
  return getOrganization(created[0].id)
}

async function ensure() {
  const ops = await ensureOpsOrganization()
  const now = Date.now()
  for (const [code, meta] of Object.entries(BUILTIN_ROLES)) {
    const rows = await q('SELECT * FROM cms_role WHERE code=? LIMIT 1', [code])
    let roleId
    if (!rows[0]) {
      await q(
        'INSERT INTO cms_role (code, name, builtin, created_at, updated_at) VALUES (?,?,1,?,?)',
        [code, meta.name, now, now]
      )
      const created = await q('SELECT id FROM cms_role WHERE code=? LIMIT 1', [code])
      roleId = created[0].id
      await setRolePerms(roleId, meta.modules)
    } else {
      roleId = rows[0].id
      if (code === 'super_admin') await setRolePerms(roleId, ALL_MODULE_KEYS)
      else if (code === 'company' || code === 'ops' || code === 'company_recharge') {
        await setRolePerms(roleId, meta.modules)
      }
    }
  }
  await migrateAllRoleModules()
  // 旧「栏目勾选」迁成整个公司；清空 bend_company_modules
  await q(
    `UPDATE cms_admin SET bend_data_scope='company', bend_company_modules='[]', updated_at=?
     WHERE bend_data_scope='company'
        OR (bend_company_modules IS NOT NULL AND bend_company_modules<>'' AND bend_company_modules<>'[]')`,
    [now]
  )
  const superRole = await q('SELECT id FROM cms_role WHERE code=? LIMIT 1', ['super_admin'])
  const existing = await q('SELECT id FROM cms_admin WHERE username=? LIMIT 1', ['admin'])
  if (!existing[0]) {
    await q(
      `INSERT INTO cms_admin
       (username, display_name, password_hash, role_id, organization_id, status, is_super, bend_data_scope, bend_company_modules, created_at, updated_at)
       VALUES (?,?,?,?,?,'active',1,'self','[]',?,?)`,
      ['admin', '超级管理员', hashPassword('123456'), superRole[0].id, ops.id, now, now]
    )
  }
}

async function issueToken(adminId) {
  const token = crypto.randomBytes(24).toString('hex')
  const now = Date.now()
  await q(
    'INSERT INTO cms_admin_token (token, admin_id, created_at, expires_at) VALUES (?,?,?,?)',
    [token, adminId, now, now + TOKEN_TTL_MS]
  )
  return token
}

async function me(token) {
  const value = String(token || '').trim()
  if (!value) return null
  const rows = await q('SELECT admin_id, expires_at FROM cms_admin_token WHERE token=? LIMIT 1', [value])
  const row = rows[0]
  if (!row) return null
  if (Number(row.expires_at) && Date.now() > Number(row.expires_at)) {
    await q('DELETE FROM cms_admin_token WHERE token=?', [value])
    return null
  }
  const admins = await q('SELECT * FROM cms_admin WHERE id=? LIMIT 1', [row.admin_id])
  const admin = await mapAdmin(admins[0])
  if (!admin || admin.status !== 'active') return null
  return admin
}

async function login(username, password) {
  await ensure()
  const name = String(username || '').trim()
  const rows = await q('SELECT * FROM cms_admin WHERE username=? LIMIT 1', [name])
  const row = rows[0]
  if (!row || !verifyPassword(password, row.password_hash)) return { ok: false, msg: '账号或密码错误' }
  if (row.status !== 'active') return { ok: false, msg: '账号已禁用' }
  const now = Date.now()
  await q('UPDATE cms_admin SET last_login_at=?, updated_at=? WHERE id=?', [now, now, row.id])
  const token = await issueToken(row.id)
  return { ok: true, token, admin: await mapAdmin(row) }
}

async function logout(token) {
  if (token) await q('DELETE FROM cms_admin_token WHERE token=?', [String(token).trim()])
  return { ok: true }
}

async function listRoles(actor) {
  assertStaff(actor)
  const rows = await q('SELECT * FROM cms_role ORDER BY builtin DESC, id ASC')
  const roles = []
  for (const row of rows) roles.push(await mapRole(row))
  if (!actor || actor.isSuper) return roles
  if (isOpsAdmin(actor)) return roles.filter((role) => role.code !== 'super_admin')
  const mine = actorPermissions(actor)
  return roles.filter((role) => role.code !== 'super_admin' && isStrictSubset(role.modules, mine))
}

async function listOrganizations(actor) {
  if (!actor) return []
  if (isOpsAdmin(actor)) {
    assertStaff(actor)
    const rows = await q('SELECT * FROM cms_organization ORDER BY is_ops DESC, id ASC')
    const list = []
    for (const row of rows) list.push(await getOrganization(row.id))
    return list
  }
  const perms = actor.permissions || []
  if (!perms.includes('bendUsers') && !perms.includes('bendStaff') && !perms.includes('staff')) {
    throw fail('无权限访问该模块', 403)
  }
  const org = await getOrganization(actor.organizationId)
  return org ? [org] : []
}

async function createOrganization(body, actor) {
  assertStaff(actor)
  if (actor && !isOpsAdmin(actor)) throw fail('仅运营组织可新建公司', 403)
  const name = String(body.name || '').trim()
  if (!name) throw fail('请填写公司名称')
  if (name === OPS_ORG_NAME) return ensureOpsOrganization()
  const same = await q('SELECT id FROM cms_organization WHERE name=? LIMIT 1', [name])
  if (same[0]) return getOrganization(same[0].id)
  let code = String(body.code || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
  if (!code || code === OPS_ORG_CODE) code = `org_${Date.now().toString(36)}`
  const clash = await q('SELECT id FROM cms_organization WHERE code=? LIMIT 1', [code])
  if (clash[0]) code = `${code}_${Math.random().toString(36).slice(2, 6)}`
  const now = Date.now()
  await q(
    'INSERT INTO cms_organization (code, name, is_ops, status, created_at, updated_at) VALUES (?,?,0,?,?,?)',
    [code, name, 'active', now, now]
  )
  const created = await q('SELECT id FROM cms_organization WHERE code=? LIMIT 1', [code])
  return getOrganization(created[0].id)
}

async function updateOrganization(id, body, actor) {
  assertStaff(actor)
  const org = await getOrganization(id)
  if (!org) throw fail('组织不存在')
  if (!isOpsAdmin(actor) && Number(actor.organizationId) !== org.id) throw fail('只能编辑本公司', 403)
  if (org.isOps && body.status === 'disabled') throw fail('运营组织不可停用')
  const name = body.name != null ? String(body.name || '').trim() : org.name
  if (!name) throw fail('请填写公司名称')
  const status = body.status != null ? String(body.status) : org.status
  if (status !== 'active' && status !== 'disabled') throw fail('状态无效')
  const logo = body.logo != null ? orgLogoPath(body.logo) : org.logo
  const brief = body.brief != null ? String(body.brief || '').trim().slice(0, 255) : org.brief
  const contact = body.contact != null ? String(body.contact || '').trim().slice(0, 40) : org.contact
  const phone = body.phone != null ? String(body.phone || '').trim().slice(0, 20) : org.phone
  const invoiceTitle = body.invoiceTitle != null || body.invoice_title != null
    ? String(body.invoiceTitle || body.invoice_title || '').trim().slice(0, 120)
    : org.invoiceTitle
  const taxNo = body.taxNo != null || body.tax_no != null
    ? String(body.taxNo || body.tax_no || '').trim().slice(0, 40)
    : org.taxNo
  const bankName = body.bankName != null || body.bank_name != null
    ? String(body.bankName || body.bank_name || '').trim().slice(0, 80)
    : org.bankName
  const bankAccount = body.bankAccount != null || body.bank_account != null
    ? String(body.bankAccount || body.bank_account || '').trim().slice(0, 40)
    : org.bankAccount
  await q(
    `UPDATE cms_organization SET name=?, status=?, logo=?, brief=?, contact=?, phone=?,
     invoice_title=?, tax_no=?, bank_name=?, bank_account=?, updated_at=? WHERE id=?`,
    [name, org.isOps ? 'active' : status, logo, brief, contact, phone, invoiceTitle, taxNo, bankName, bankAccount, Date.now(), org.id]
  )
  return getOrganization(org.id)
}

async function deleteOrganization(id, actor) {
  assertStaff(actor)
  if (!isOpsAdmin(actor)) throw fail('仅运营组织可删除公司', 403)
  const org = await getOrganization(id)
  if (!org) throw fail('组织不存在')
  if (org.isOps || org.code === OPS_ORG_CODE) throw fail('运营组织不可删除')
  const admins = await q('SELECT id FROM cms_admin WHERE organization_id=?', [org.id])
  const ids = admins.map((row) => Number(row.id))
  await db.withConnection(async (conn) => {
    if (ids.length) {
      await conn.query(`DELETE FROM cms_admin_token WHERE admin_id IN (${ids.map(() => '?').join(',')})`, ids)
      await conn.query(`DELETE FROM cms_admin WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
    }
    await conn.query('DELETE FROM cms_organization WHERE id=?', [org.id])
  })
  return { ok: true, deletedAdmins: ids.length }
}

async function getRoleRow(roleId) {
  const rows = await q('SELECT * FROM cms_role WHERE id=? LIMIT 1', [Number(roleId) || 0])
  return rows[0] || null
}

async function assertAssignableRole(actor, roleId) {
  const role = await getRoleRow(roleId)
  if (!role) throw fail('请选择角色')
  if (role.code === 'super_admin') throw fail('不可分配超级管理员角色')
  if (!actor || actor.isSuper) return role
  const mods = await rolePerms(role.id)
  if (!isStrictSubset(mods, actorPermissions(actor))) throw fail('只能分配比当前账号权限更小的角色')
  return role
}

function normalizeBend(body, required) {
  const raw = String(body.bendDataScope || '').trim()
  if (raw === 'company' || body.bendDataCompany === true) {
    return { bendDataScope: 'company', bendCompanyModules: [] }
  }
  if (raw === 'self' || body.bendDataSelf === true) {
    return { bendDataScope: 'self', bendCompanyModules: [] }
  }
  if (Array.isArray(body.bendCompanyModules) && body.bendCompanyModules.length) {
    return { bendDataScope: 'company', bendCompanyModules: [] }
  }
  if (required) throw fail('请选择数据范围：仅自己创建的数据，或整个公司的数据')
  return { bendDataScope: 'self', bendCompanyModules: [] }
}

async function listAdmins(actor, kind) {
  assertStaff(actor)
  const ops = await ensureOpsOrganization()
  let rows
  if (!actor || isOpsAdmin(actor)) {
    rows = await q('SELECT * FROM cms_admin ORDER BY id ASC')
  } else if (canManageOrgStaff(actor)) {
    rows = await q('SELECT * FROM cms_admin WHERE organization_id=? ORDER BY id ASC', [actor.organizationId])
  } else {
    rows = await q('SELECT * FROM cms_admin WHERE id=? LIMIT 1', [actor.id])
  }
  const list = []
  for (const row of rows) list.push({ row, admin: await mapAdmin(row, false) })
  const mode = String(kind || 'all')
  return list.filter((item) => {
    if (mode === 'ops') return Number(item.row.organization_id) === ops.id || item.admin.isSuper
    if (mode === 'bend') return Number(item.row.organization_id) !== ops.id && !item.admin.isSuper
    return true
  }).map((item) => item.admin)
}

async function createAdmin(body, actor) {
  assertStaff(actor)
  if (actor && !isOpsAdmin(actor) && !canManageOrgStaff(actor)) {
    throw fail('当前账号仅可查看自己，不能新建本公司其它账号', 403)
  }
  const username = String(body.username || '').trim()
  const password = String(body.password || '')
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) throw fail('用户名须为 3 到 32 位字母、数字或下划线')
  if (password.length < 6) throw fail('密码至少 6 位')
  await assertAssignableRole(actor, body.roleId)
  const ops = await ensureOpsOrganization()
  let organizationId = Number(body.organizationId) || 0
  if (!actor || isOpsAdmin(actor)) {
    if (body.organizationName) {
      const org = await createOrganization({ name: body.organizationName }, actor)
      organizationId = org.id
    }
    if (!organizationId) organizationId = ops.id
    const org = await getOrganization(organizationId)
    if (!org || org.status !== 'active') throw fail('组织不存在或已停用')
  } else {
    organizationId = actor.organizationId
  }
  const org = await getOrganization(organizationId)
  const bend = org && org.isOps ? { bendDataScope: 'self', bendCompanyModules: [] } : normalizeBend(body, true)
  const exists = await q('SELECT id FROM cms_admin WHERE username=? LIMIT 1', [username])
  if (exists[0]) throw fail('用户名已存在')
  const now = Date.now()
  await q(
    `INSERT INTO cms_admin
     (username, display_name, password_hash, role_id, organization_id, status, is_super, bend_data_scope, bend_company_modules, created_at, updated_at)
     VALUES (?,?,?,?,?,'active',0,?,?,?,?)`,
    [username, String(body.displayName || username).trim(), hashPassword(password), Number(body.roleId), organizationId, bend.bendDataScope, JSON.stringify(bend.bendCompanyModules), now, now]
  )
  const created = await q('SELECT * FROM cms_admin WHERE username=? LIMIT 1', [username])
  return mapAdmin(created[0])
}

async function updateAdmin(id, body, actor) {
  assertStaff(actor)
  const rows = await q('SELECT * FROM cms_admin WHERE id=? LIMIT 1', [Number(id) || 0])
  const row = rows[0]
  if (!row) throw fail('账号不存在')
  if (!isOpsAdmin(actor)) {
    if (Number(row.organization_id) !== Number(actor.organizationId)) throw fail('只能管理本组织账号', 403)
    if (!canManageOrgStaff(actor) && Number(row.id) !== Number(actor.id)) {
      throw fail('当前账号仅可管理自己', 403)
    }
  }
  const selfOnly = !!(actor && !isOpsAdmin(actor) && !canManageOrgStaff(actor))
  let roleId = body.roleId != null ? Number(body.roleId) : Number(row.role_id)
  let status = body.status != null ? String(body.status) : row.status
  let organizationId = Number(row.organization_id)
  if (selfOnly) {
    roleId = Number(row.role_id)
    status = row.status
    organizationId = Number(row.organization_id)
  }
  if (status !== 'active' && status !== 'disabled') throw fail('状态无效')
  if (Number(row.is_super)) {
    status = 'active'
    const superRole = await q('SELECT id FROM cms_role WHERE code=? LIMIT 1', ['super_admin'])
    roleId = superRole[0].id
    organizationId = (await ensureOpsOrganization()).id
  } else if (!selfOnly && roleId !== Number(row.role_id)) {
    await assertAssignableRole(actor, roleId)
  }
  if (!Number(row.is_super) && isOpsAdmin(actor) && body.organizationId != null) {
    const org = await getOrganization(body.organizationId)
    if (!org || org.status !== 'active') throw fail('组织不存在或已停用')
    organizationId = org.id
  }
  const org = await getOrganization(organizationId)
  let bend = { bendDataScope: row.bend_data_scope, bendCompanyModules: parseModules(row.bend_company_modules) }
  if (!selfOnly && !Number(row.is_super) && (body.bendDataScope != null || body.bendCompanyModules != null)) {
    bend = org && org.isOps ? { bendDataScope: 'self', bendCompanyModules: [] } : normalizeBend(body, false)
  }
  const now = Date.now()
  await q(
    `UPDATE cms_admin SET display_name=?, role_id=?, organization_id=?, status=?, bend_data_scope=?, bend_company_modules=?, updated_at=? WHERE id=?`,
    [String(body.displayName != null ? body.displayName : row.display_name).trim(), roleId, organizationId, status, bend.bendDataScope, JSON.stringify(bend.bendCompanyModules || []), now, row.id]
  )
  if (body.password) {
    if (String(body.password).length < 6) throw fail('密码至少 6 位')
    await q('UPDATE cms_admin SET password_hash=?, updated_at=? WHERE id=?', [hashPassword(body.password), now, row.id])
    await q('DELETE FROM cms_admin_token WHERE admin_id=?', [row.id])
  } else if (status === 'disabled') {
    await q('DELETE FROM cms_admin_token WHERE admin_id=?', [row.id])
  }
  const next = await q('SELECT * FROM cms_admin WHERE id=? LIMIT 1', [row.id])
  return mapAdmin(next[0])
}

async function deleteAdmin(id, actor) {
  assertStaff(actor)
  const rows = await q('SELECT * FROM cms_admin WHERE id=? LIMIT 1', [Number(id) || 0])
  const row = rows[0]
  if (!row) throw fail('账号不存在')
  if (Number(row.is_super)) throw fail('不可删除超级管理员')
  if (actor && Number(actor.id) === Number(row.id)) throw fail('不可删除自己')
  if (!isOpsAdmin(actor)) {
    if (Number(row.organization_id) !== Number(actor.organizationId)) throw fail('只能管理本组织账号', 403)
    if (!canManageOrgStaff(actor)) throw fail('当前账号仅可查看自己，不能删除其它账号', 403)
  }
  await q('DELETE FROM cms_admin_token WHERE admin_id=?', [row.id])
  await q('DELETE FROM cms_admin WHERE id=?', [row.id])
  return { ok: true }
}

function sanitizeRoleModules(modules, actor) {
  let cleaned = normalizeModuleKeys(modules).filter((key) => key !== 'staff')
  if (actor && !actor.isSuper) {
    const allowed = new Set(actorPermissions(actor).filter((key) => key !== 'staff'))
    cleaned = cleaned.filter((key) => allowed.has(key))
    if (!isStrictSubset(cleaned, actorPermissions(actor))) throw fail('角色权限必须比当前账号更小')
  }
  return cleaned
}

async function createRole(body, actor) {
  assertModule(actor, 'staff')
  const name = String(body.name || '').trim()
  if (!name) throw fail('请填写角色名称')
  let code = String(body.code || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
  if (!code) code = `role_${Date.now().toString(36)}`
  if (BUILTIN_ROLES[code]) throw fail('角色编码与内置角色冲突')
  const exists = await q('SELECT id FROM cms_role WHERE code=? LIMIT 1', [code])
  if (exists[0]) throw fail('角色编码已存在')
  const now = Date.now()
  await q('INSERT INTO cms_role (code, name, builtin, created_at, updated_at) VALUES (?,?,0,?,?)', [code, name, now, now])
  const created = await q('SELECT * FROM cms_role WHERE code=? LIMIT 1', [code])
  await setRolePerms(created[0].id, sanitizeRoleModules(body.modules, actor))
  return mapRole(created[0])
}

async function updateRole(id, body, actor) {
  assertModule(actor, 'staff')
  const row = await getRoleRow(id)
  if (!row) throw fail('角色不存在')
  if (row.code === 'super_admin' && actor && !actor.isSuper) throw fail('不可编辑超级管理员角色')
  if (Number(row.builtin) && actor && !isOpsAdmin(actor)) throw fail('公司账号不可修改内置角色')
  const name = String(body.name != null ? body.name : row.name).trim() || row.name
  await q('UPDATE cms_role SET name=?, updated_at=? WHERE id=?', [name, Date.now(), row.id])
  if (row.code === 'super_admin') await setRolePerms(row.id, ALL_MODULE_KEYS)
  else if (Array.isArray(body.modules)) await setRolePerms(row.id, sanitizeRoleModules(body.modules, actor))
  return mapRole(await getRoleRow(row.id))
}

async function deleteRole(id, actor) {
  assertModule(actor, 'staff')
  const row = await getRoleRow(id)
  if (!row) throw fail('角色不存在')
  if (Number(row.builtin)) throw fail('内置角色不可删除')
  const used = await q('SELECT COUNT(1) AS n FROM cms_admin WHERE role_id=?', [row.id])
  if (Number(used[0] && used[0].n) > 0) throw fail('仍有账号使用该角色')
  await q('DELETE FROM cms_role_perm WHERE role_id=?', [row.id])
  await q('DELETE FROM cms_role WHERE id=?', [row.id])
  return { ok: true }
}

async function listBendUsers(actor) {
  assertStaff(actor)
  const perms = actor.permissions || []
  if (!actor.isSuper && !perms.includes('bendUsers') && !perms.includes('staff')) throw fail('无权限访问该模块', 403)
  let orgs
  if (isOpsAdmin(actor)) {
    const rows = await q('SELECT * FROM cms_organization WHERE is_ops=0 ORDER BY id DESC')
    orgs = []
    for (const row of rows) orgs.push(await getOrganization(row.id))
  } else {
    const self = await getOrganization(actor.organizationId)
    orgs = self && !self.isOps ? [self] : []
  }
  const result = []
  for (const org of orgs) {
    const rows = await q('SELECT * FROM cms_admin WHERE organization_id=? ORDER BY id ASC', [org.id])
    const staff = []
    for (const row of rows) staff.push(await mapAdmin(row, false))
    result.push({ organization: org, staff })
  }
  return result
}

async function createBendUser(body, actor) {
  if (!isOpsAdmin(actor)) throw fail('仅运营组织可新建 B 端公司', 403)
  let org = await createOrganization({ name: body.organizationName || body.name, code: body.code }, actor)
  if (body.logo != null || body.brief != null || body.contact != null || body.phone != null) {
    org = await updateOrganization(org.id, {
      logo: body.logo,
      brief: body.brief,
      contact: body.contact,
      phone: body.phone
    }, actor)
  }
  if (!body.username) return { organization: org, admin: null }
  const roleRows = await q('SELECT * FROM cms_role WHERE code=? LIMIT 1', ['company'])
  if (!roleRows[0]) throw fail('缺少公司管理员角色')
  const admin = await createAdmin({
    username: body.username,
    password: body.password,
    displayName: body.displayName || body.organizationName || org.name,
    roleId: Number(body.roleId || roleRows[0].id),
    organizationId: org.id,
    bendDataScope: body.bendDataScope === 'self' ? 'self' : 'company',
    bendCompanyModules: []
  }, actor)
  return { organization: org, admin }
}

function guard(method, url, admin) {
  if (url === '/api/admin/me' || url === '/api/admin/modules') return
  if (url === '/api/admin/password' && method === 'POST') return
  if (url.startsWith('/api/admin/roles') || url === '/api/admin/staff' || url.startsWith('/api/admin/staff/')) {
    if (url.startsWith('/api/admin/roles')) {
      // B 端 bendStaff 可拉取可分配角色；改角色仍仅 staff
      if (String(method || '').toUpperCase() === 'GET') assertStaff(admin)
      else assertModule(admin, 'staff')
    } else assertStaff(admin)
    return
  }
  if (url.startsWith('/api/admin/organizations')) {
    if (String(method || '').toUpperCase() === 'GET') {
      const perms = admin.permissions || []
      if (admin.isSuper || admin.isOpsOrg || perms.includes('staff') || perms.includes('bendStaff') || perms.includes('bendUsers')) return
      throw fail('无权限访问该模块', 403)
    }
    assertStaff(admin)
    return
  }
  if (url.startsWith('/api/admin/bend-users')) {
    assertStaff(admin)
    if (!admin.isSuper && !(admin.permissions || []).includes('bendUsers') && !(admin.permissions || []).includes('staff')) {
      throw fail('无权限访问该模块', 403)
    }
    return
  }
  if (url === '/api/admin/overview') {
    return
  }
  if (url.startsWith('/api/admin/users')) {
    assertModule(admin, 'users')
    return
  }
  if (url.startsWith('/api/admin/articles')) {
    assertModule(admin, 'articles')
    return
  }
  if (url.startsWith('/api/admin/materials')) {
    assertModule(admin, 'materials')
    return
  }
  if (url.startsWith('/api/admin/blessings')) {
    assertModule(admin, 'blessings')
    return
  }
  if (url.startsWith('/api/admin/bend-merchants')) {
    assertModule(admin, 'bendMerchants')
    return
  }
  if (url.startsWith('/api/admin/wx-coupons')) {
    if (!hasAnyModule(admin, ['wxBoard', 'wxActs', 'wxNotify'])) throw fail('无权限访问该模块', 403)
    return
  }
  if (url.startsWith('/api/admin/wallet')) {
    if (url === '/api/admin/wallet/recharges/confirm' || url === '/api/admin/wallet/recharges/reject') {
      assertModule(admin, 'walletApprove')
      return
    }
    if (url === '/api/admin/wallet/recharges/sync') {
      if (hasModule(admin, 'walletApprove') || hasModule(admin, 'wxWallet')) return
      throw fail('无权限同步充值', 403)
    }
    if (url.startsWith('/api/admin/wallet/recharges') && hasModule(admin, 'walletApprove')) return
    assertModule(admin, 'wxWallet')
    return
  }
  if (url.startsWith('/api/admin/bend-coupons') || url.startsWith('/api/admin/org-qrcode')) {
    assertModule(admin, 'bendCoupons')
    return
  }
  if (url === '/api/admin/draws') {
    assertModule(admin, 'draws')
    return
  }
  if (url === '/api/admin/upload' || url === '/api/admin/media/remove') {
    if (isOpsAdmin(admin)) return
    if (hasAnyModule(admin, ['wxWallet', 'wxBoard', 'wxActs', 'bendUsers', 'staff', 'bendStaff'])) return
    throw fail('无权限上传图片', 403)
  }
  if (url === '/api/admin/catalog' && method === 'GET' && !isOpsAdmin(admin)) throw fail('无权限访问该模块', 403)
  if (url === '/api/admin/catalog' && method === 'PUT') {
    // 全站内容仅运营组织可改；不再要求角色勾选全部 CONTENT_KEYS（否则只开「抽奖」时点保存会 403，表现为没反应）
    if (!isOpsAdmin(admin)) throw fail('公司账号不能修改全站内容', 403)
  }
}

async function changePassword(admin, body) {
  const rows = await q('SELECT * FROM cms_admin WHERE id=? LIMIT 1', [admin.id])
  const row = rows[0]
  if (!row || !verifyPassword(body.oldPassword, row.password_hash)) throw fail('原密码错误')
  if (String(body.newPassword || '').length < 6) throw fail('新密码至少 6 位')
  await q('UPDATE cms_admin SET password_hash=?, updated_at=? WHERE id=?', [hashPassword(body.newPassword), Date.now(), row.id])
  await q('DELETE FROM cms_admin_token WHERE admin_id=?', [row.id])
  const token = await issueToken(row.id)
  return { token, admin: await mapAdmin(row) }
}

module.exports = {
  MODULES,
  BEND_DATA_MODULE_KEYS,
  OPS_ORG_NAME,
  normalizeModuleKeys,
  hasModule,
  hasAnyModule,
  resolveDataScope,
  assertOwnedRow,
  canManageOrgStaff,
  ensure,
  login,
  logout,
  me,
  guard,
  listRoles,
  listOrganizations,
  createOrganization,
  updateOrganization,
  deleteOrganization,
  listAdmins,
  createAdmin,
  updateAdmin,
  deleteAdmin,
  createRole,
  updateRole,
  deleteRole,
  listBendUsers,
  createBendUser,
  changePassword
}
