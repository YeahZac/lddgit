/**
 * 手机号登录门禁：凡写入/读取个人数据的操作，需 token + 已绑定手机号。
 * 未登录时统一弹出 auth-phone 登录页（底部授权面板）。
 */
const remote = require('./remote')

const PHONE_FLAG = 'ldd_has_phone'
const PHONE_VALUE = 'ldd_phone_mask'
/** 用户主动退出后：即使服务端仍绑着手机号，也要求再次「手机号授权登录」 */
const REAUTH_KEY = 'ldd_need_phone_reauth'

/** 进入即视为个人数据页，未登录直接弹登录 */
const PERSONAL_PATHS = [
  '/pages/wx-coupon/wx-coupon',
  '/pages/checkin/checkin',
  '/pages/exchange/exchange',
  '/pages/lottery/lottery',
  '/pages/goods/goods',
  '/pages/coupon/coupon',
  '/pages/coupon-detail/coupon-detail',
  '/pages/orders/orders',
  '/pages/address/address',
  '/pages/ledger/ledger',
  '/pages/profile/profile',
  '/pages/memo-edit/memo-edit',
  '/pages/mood-edit/mood-edit'
]

const PATH_TIPS = {
  '/pages/wx-coupon/wx-coupon': '授权手机号后领取优惠券',
  '/pages/checkin/checkin': '授权手机号后签到领礼',
  '/pages/home/home': '授权手机号后签到领礼',
  '/pages/exchange/exchange': '授权手机号后兑换商品',
  '/pages/lottery/lottery': '授权手机号后参与抽奖',
  '/pages/goods/goods': '授权手机号后兑换商品',
  '/pages/coupon/coupon': '授权手机号后查看优惠券',
  '/pages/coupon-detail/coupon-detail': '授权手机号后领取优惠券',
  '/pages/orders/orders': '授权手机号后查看兑换订单',
  '/pages/address/address': '授权手机号后管理收货地址',
  '/pages/ledger/ledger': '授权手机号后查看乐豆明细',
  '/pages/profile/profile': '授权手机号后编辑资料',
  '/pages/memo-edit/memo-edit': '授权手机号后管理备忘',
  '/pages/mood-edit/mood-edit': '授权手机号后发布心情'
}

function readHasPhone() {
  try {
    return !!wx.getStorageSync(PHONE_FLAG)
  } catch (_) {
    return false
  }
}

function readPhoneMask() {
  try {
    return String(wx.getStorageSync(PHONE_VALUE) || '')
  } catch (_) {
    return ''
  }
}

function writeHasPhone(ok, phone) {
  try {
    wx.setStorageSync(PHONE_FLAG, !!ok)
    if (ok && phone) wx.setStorageSync(PHONE_VALUE, String(phone).slice(0, 11))
    if (!ok) wx.removeStorageSync(PHONE_VALUE)
  } catch (_) {}
}

function needsPhoneReauth() {
  try {
    return !!wx.getStorageSync(REAUTH_KEY)
  } catch (_) {
    return false
  }
}

function clearPhoneReauth() {
  try {
    wx.removeStorageSync(REAUTH_KEY)
  } catch (_) {}
}

function markPhoneReauth() {
  try {
    wx.setStorageSync(REAUTH_KEY, 1)
  } catch (_) {}
  writeHasPhone(false)
}

function syncFromProfile(profile) {
  if (needsPhoneReauth()) {
    writeHasPhone(false)
    return false
  }
  if (!profile || typeof profile !== 'object') {
    writeHasPhone(false)
    return false
  }
  const phone = String(profile.phone || '').trim()
  const ok = !!(profile.hasPhone || /^1\d{10}$/.test(phone))
  writeHasPhone(ok, phone)
  return ok
}

function isPhoneAuthed() {
  if (needsPhoneReauth()) return false
  return !!(remote.getToken() && readHasPhone())
}

function pathOf(url) {
  return String(url || '').split('?')[0]
}

function needsAuthPath(url) {
  const path = pathOf(url)
  return PERSONAL_PATHS.some((p) => path === p || path.indexOf(p) === 0)
}

function tipForPath(url, fallback) {
  const path = pathOf(url)
  return PATH_TIPS[path] || fallback || '登录后继续使用'
}

function currentRoute() {
  try {
    const pages = getCurrentPages()
    const cur = pages && pages.length ? pages[pages.length - 1] : null
    return cur && cur.route ? `/${cur.route}` : ''
  } catch (_) {
    return ''
  }
}

/**
 * 刷新会话并检查是否已绑定手机号。
 * 网络抖动时不抹掉本地已绑定标记，避免反复踢回登录页。
 */
async function refreshPhoneAuth() {
  if (!remote.enabled()) {
    writeHasPhone(false)
    return { ok: false, needPhone: true, message: '未配置远端' }
  }
  if (needsPhoneReauth()) {
    writeHasPhone(false)
    return { ok: false, needPhone: true, message: '请重新授权手机号登录' }
  }
  const hadPhone = readHasPhone()
  const hadToken = !!remote.getToken()
  try {
    const login = await remote.ensureLogin(false)
    if (!login || !login.ok) {
      // 仅在明确登录失败且本地本就没有会话时清标记
      if (!hadToken || !hadPhone) writeHasPhone(false)
      return { ok: false, needPhone: true, message: (login && login.message) || '请先登录' }
    }
    if (login.profile && syncFromProfile(login.profile)) {
      return { ok: true, phone: String(login.profile.phone || '') }
    }
    const res = await remote.invoke('/api/state', 'GET')
    if (res && res.status === 401) {
      const again = await remote.ensureLogin(true)
      if (!again || !again.ok) {
        writeHasPhone(false)
        return { ok: false, needPhone: true, message: '登录已过期' }
      }
      if (again.profile && syncFromProfile(again.profile)) {
        return { ok: true, phone: String(again.profile.phone || '') }
      }
    }
    const body = res && (res.data != null ? res.data : res)
    const profile = (body && body.profile) || (login && login.profile) || null
    if (profile && syncFromProfile(profile)) {
      return { ok: true, phone: String(profile.phone || '') }
    }
    // 服务端明确无手机号：清标记
    writeHasPhone(false)
    return { ok: false, needPhone: true, message: '请先授权手机号' }
  } catch (err) {
    // 网络错误：保留本地已绑定状态，避免误踢
    if (hadToken && hadPhone) {
      return { ok: true, phone: readPhoneMask(), soft: true }
    }
    return { ok: false, needPhone: true, message: (err && err.message) || '登录检查失败' }
  }
}

function openPhoneLogin(opts) {
  // 已在登录页则不重复堆叠
  if (currentRoute() === '/pages/auth-phone/auth-phone') return
  const tip = encodeURIComponent((opts && opts.tip) || '授权手机号后继续使用')
  const redirect = encodeURIComponent((opts && opts.redirect) || '')
  wx.navigateTo({
    url: `/pages/auth-phone/auth-phone?tip=${tip}&redirect=${redirect}`,
    fail: () => {
      wx.showToast({ title: '请先授权手机号登录', icon: 'none' })
    }
  })
}

async function requirePhone(opts) {
  const options = opts || {}
  if (isPhoneAuthed()) {
    return { ok: true }
  }
  const st = await refreshPhoneAuth()
  if (st.ok) return st
  if (options.redirect === false) return st
  openPhoneLogin({
    tip: options.tip || '授权手机号后继续',
    redirect: options.redirect || ''
  })
  return st
}

async function ensureAuthed(opts) {
  const options = opts || {}
  if (isPhoneAuthed()) return true
  const st = await refreshPhoneAuth()
  if (st && st.ok) return true
  if (options.redirect === false) return false
  openPhoneLogin({
    tip: options.tip || tipForPath(options.redirect, '登录后继续使用'),
    redirect: options.redirect || ''
  })
  return false
}

/**
 * 页面进入门禁：未登录弹一次登录；取消返回时自动 navigateBack，避免循环弹窗。
 */
async function guardPage(page, opts) {
  const options = opts || {}
  if (isPhoneAuthed()) {
    if (page) page._lddAuthOpened = false
    return true
  }
  const st = await refreshPhoneAuth()
  if (st && st.ok) {
    if (page) page._lddAuthOpened = false
    return true
  }
  if (page && page._lddAuthOpened) {
    page._lddAuthOpened = false
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
    return false
  }
  if (page) page._lddAuthOpened = true
  openPhoneLogin({
    tip: options.tip || tipForPath(options.redirect, '登录后继续使用'),
    redirect: options.redirect || ''
  })
  return false
}

/**
 * 退出登录：作废 token、清本地手机号门禁；
 * 下次业务操作需再次「手机号授权登录」（openid 账号资产保留）。
 */
async function logout() {
  markPhoneReauth()
  try {
    await remote.logout()
  } catch (_) {
    remote.setToken('')
    if (remote.clearOpenid) remote.clearOpenid()
  }
  writeHasPhone(false)
  return { ok: true }
}

module.exports = {
  isPhoneAuthed,
  readHasPhone,
  refreshPhoneAuth,
  requirePhone,
  ensureAuthed,
  guardPage,
  openPhoneLogin,
  syncFromProfile,
  writeHasPhone,
  needsPhoneReauth,
  clearPhoneReauth,
  markPhoneReauth,
  logout,
  needsAuthPath,
  tipForPath,
  PERSONAL_PATHS
}
