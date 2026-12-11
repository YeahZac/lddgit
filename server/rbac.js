/**
 * 乐多多后台的组织、角色、账号和模块权限。
 * 逻辑对齐运营台的 B 端账号体系，栏目换成乐多多自己的后台模块。
 * 公司数据目前仍是全站一份，所以内容编辑只对运营组织开放；公司账号先管组织和账号。
 */
const crypto = require('crypto')
const db = require('./db')

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
const OPS_ORG_CODE = 'leduo'
const OPS_ORG_NAME = '乐多多'

const MODULES = [
  { key: 'overview', group: '工作台', label: '工作台' },
  { key: 'wxCoupons', group: '运营商管理', label: '发券统计 / 微信发券' },
  { key: 'wxWallet', group: '运营商管理', label: '钱包与充值' },
  { key: 'bendMerchants', group: '运营商管理', label: '摊位商户' },
  { key: 'bendCoupons', group: '运营商管理', label: '门店发券' },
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
  { key: 'staff', group: '系统设置', label: '账号与权限' }
]

const CONTENT_KEYS = ['home', 'banners', 'articles', 'materials', 'steps', 'goods', 'coupons', 'checkin', 'lottery', 'draws']
/** 公司数据展示权限可选栏目（无投票/活动；对齐本后台实际模块） */
const BEND_DATA_MODULE_KEYS = ['bendMerchants', 'bendCoupons', 'users', 'wxCoupons', 'wxWallet']
const ALL_MODULE_KEYS = MODULES.map((item) => item.key)

const BUILTIN_ROLES = {
  super_admin: { name: '超级管理员', modules: ALL_MODULE_KEYS },
  ops: {
    name: '运营',
    modules: ALL_MODULE_KEYS.filter((key) => key !== 'staff') // 含 wxCoupons、wxWallet
  },
  company: {
    name: '公司管理员',
    modules: ['overview', 'wxCoupons', 'wxWallet', 'bendMerchants', 'bendCoupons', 'users', 'bendUsers', 'bendStaff']
  }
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
  if (Array.isArray(raw)) return raw.map((item) => String(item || '').trim()).filter((key) => BEND_DATA_MODULE_KEYS.includes(key))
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
  return rows.map((row) => row.module_key).filter((key) => ALL_MODULE_KEYS.includes(key))
}

async function setRolePerms(roleId, modules) {
  const keys = [...new Set(modules.filter((key) => ALL_MODULE_KEYS.includes(key)))]
  await db.withConnection(async (conn) => {
    await conn.query('DELETE FROM cms_role_perm WHERE role_id=?', [roleId])
    for (const key of keys) {
      await conn.query('INSERT INTO cms_role_perm (role_id, module_key) VALUES (?,?)', [roleId, key])
    }
  })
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
  const modules = parseModules(row.bend_company_modules)
  const scope = String(row.bend_data_scope || '') === 'company' && modules.length ? 'company' : 'self'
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
    bendCompanyModules: scope === 'company' ? modules : [],
    status: row.status || 'active',
    isSuper,
    permissions: isSuper ? ALL_MODULE_KEYS.slice() : (withPerms ? await rolePerms(row.role_id) : []),
    lastLoginAt: Number(row.last_login_at) || 0
  }
}

async function ensureOpsOrganization() {
  const rows = await q('SELECT * FROM cms_organization WHERE code=? LIMIT 1', [OPS_ORG_CODE])
  if (rows[0]) return getOrganization(rows[0].id)
  const now = Date.now()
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
      else if (code === 'company' || code === 'ops') await setRolePerms(roleId, meta.modules)
    }
  }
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
  assertModule(actor, 'bendUsers')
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
  const explicitSelf = String(body.bendDataScope || '') === 'self' || body.bendDataSelf === true
  let modules = parseModules(body.bendCompanyModules)
  if (explicitSelf) modules = []
  if (!explicitSelf && String(body.bendDataScope || '') === 'company' && !modules.length && required) {
    throw fail('请勾选公司可看的栏目，或选择仅自己的数据')
  }
  return {
    bendDataScope: modules.length ? 'company' : 'self',
    bendCompanyModules: modules
  }
}

async function listAdmins(actor, kind) {
  assertStaff(actor)
  const ops = await ensureOpsOrganization()
  let rows
  if (!actor || isOpsAdmin(actor)) rows = await q('SELECT * FROM cms_admin ORDER BY id ASC')
  else rows = await q('SELECT * FROM cms_admin WHERE organization_id=? ORDER BY id ASC', [actor.organizationId])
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
  if (!isOpsAdmin(actor) && Number(row.organization_id) !== Number(actor.organizationId)) throw fail('只能管理本组织账号', 403)
  let roleId = body.roleId != null ? Number(body.roleId) : Number(row.role_id)
  let status = body.status != null ? String(body.status) : row.status
  let organizationId = Number(row.organization_id)
  if (status !== 'active' && status !== 'disabled') throw fail('状态无效')
  if (Number(row.is_super)) {
    status = 'active'
    const superRole = await q('SELECT id FROM cms_role WHERE code=? LIMIT 1', ['super_admin'])
    roleId = superRole[0].id
    organizationId = (await ensureOpsOrganization()).id
  } else if (roleId !== Number(row.role_id)) {
    await assertAssignableRole(actor, roleId)
  }
  if (!Number(row.is_super) && isOpsAdmin(actor) && body.organizationId != null) {
    const org = await getOrganization(body.organizationId)
    if (!org || org.status !== 'active') throw fail('组织不存在或已停用')
    organizationId = org.id
  }
  const org = await getOrganization(organizationId)
  let bend = { bendDataScope: row.bend_data_scope, bendCompanyModules: parseModules(row.bend_company_modules) }
  if (!Number(row.is_super) && (body.bendDataScope != null || body.bendCompanyModules != null)) {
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
  if (!isOpsAdmin(actor) && Number(row.organization_id) !== Number(actor.organizationId)) throw fail('只能管理本组织账号', 403)
  await q('DELETE FROM cms_admin_token WHERE admin_id=?', [row.id])
  await q('DELETE FROM cms_admin WHERE id=?', [row.id])
  return { ok: true }
}

function sanitizeRoleModules(modules, actor) {
  let cleaned = [...new Set((modules || []).map((key) => String(key || '').trim()))].filter((key) => ALL_MODULE_KEYS.includes(key) && key !== 'staff')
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
    bendDataScope: body.bendDataScope || 'company',
    bendCompanyModules: Array.isArray(body.bendCompanyModules) && body.bendCompanyModules.length
      ? body.bendCompanyModules
      : BEND_DATA_MODULE_KEYS.slice()
  }, actor)
  return { organization: org, admin }
}

function guard(method, url, admin) {
  if (url === '/api/admin/me' || url === '/api/admin/modules') return
  if (url === '/api/admin/password' && method === 'POST') return
  if (url.startsWith('/api/admin/roles') || url === '/api/admin/staff' || url.startsWith('/api/admin/staff/')) {
    if (url.startsWith('/api/admin/roles')) assertModule(admin, 'staff')
    else assertStaff(admin)
    return
  }
  if (url.startsWith('/api/admin/organizations')) {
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
    assertModule(admin, 'wxCoupons')
    return
  }
  if (url.startsWith('/api/admin/wallet')) {
    if (admin.isSuper || (admin.permissions || []).includes('wxWallet') || (admin.permissions || []).includes('wxCoupons')) return
    throw fail('无权限访问该模块', 403)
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
    const perms = admin.permissions || []
    if (perms.includes('bendUsers') || perms.includes('staff') || perms.includes('bendStaff')) return
    throw fail('无权限上传图片', 403)
  }
  if (url === '/api/admin/catalog' && method === 'GET' && !isOpsAdmin(admin)) throw fail('无权限访问该模块', 403)
  if (url === '/api/admin/catalog' && method === 'PUT') {
    if (!isOpsAdmin(admin)) throw fail('公司账号不能修改全站内容', 403)
    CONTENT_KEYS.forEach((key) => assertModule(admin, key))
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
