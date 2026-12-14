/**
 * 手机号登录门禁：核心能力（领券/签到/兑换/抽奖/步数兑豆）需 token + 已绑定手机号。
 */
const remote = require('./remote')

const PHONE_FLAG = 'ldd_has_phone'
const PHONE_VALUE = 'ldd_phone_mask'

function readHasPhone() {
  try {
    return !!wx.getStorageSync(PHONE_FLAG)
  } catch (_) {
    return false
  }
}

function writeHasPhone(ok, phone) {
  try {
    wx.setStorageSync(PHONE_FLAG, !!ok)
    if (ok && phone) wx.setStorageSync(PHONE_VALUE, String(phone).slice(0, 11))
    if (!ok) wx.removeStorageSync(PHONE_VALUE)
  } catch (_) {}
}

function syncFromProfile(profile) {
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
  return !!(remote.getToken() && readHasPhone())
}

/**
 * 刷新会话并检查是否已绑定手机号。
 * @returns {{ ok: boolean, needPhone?: boolean, phone?: string, message?: string }}
 */
async function refreshPhoneAuth() {
  if (!remote.enabled()) {
    writeHasPhone(false)
    return { ok: false, needPhone: true, message: '未配置远端' }
  }
  try {
    const login = await remote.ensureLogin(false)
    if (!login || !login.ok) {
      writeHasPhone(false)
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
    writeHasPhone(false)
    return { ok: false, needPhone: true, message: '请先授权手机号' }
  } catch (err) {
    writeHasPhone(false)
    return { ok: false, needPhone: true, message: (err && err.message) || '登录检查失败' }
  }
}

function openPhoneLogin(opts) {
  const tip = encodeURIComponent((opts && opts.tip) || '授权手机号后继续使用')
  const redirect = encodeURIComponent((opts && opts.redirect) || '')
  wx.navigateTo({
    url: `/pages/auth-phone/auth-phone?tip=${tip}&redirect=${redirect}`,
    fail: () => {
      wx.showToast({ title: '请先授权手机号登录', icon: 'none' })
    }
  })
}

/**
 * 需要手机号时：已登录则返回 ok；否则跳转授权页（可 redirect:false 仅检查）。
 */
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

module.exports = {
  isPhoneAuthed,
  readHasPhone,
  refreshPhoneAuth,
  requirePhone,
  openPhoneLogin,
  syncFromProfile,
  writeHasPhone
}
