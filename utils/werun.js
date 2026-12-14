const ASKED_KEY = 'ldd_werun_asked'

function hasAsked() {
  try {
    return !!wx.getStorageSync(ASKED_KEY)
  } catch (err) {
    return false
  }
}

function markAsked() {
  try {
    wx.setStorageSync(ASKED_KEY, 1)
  } catch (err) {
    /* ignore */
  }
}

function isDevtools() {
  try {
    const info = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync()
    return String(info.platform || '').toLowerCase() === 'devtools'
  } catch (err) {
    return false
  }
}

function isIOS() {
  try {
    const info = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync()
    const p = String(info.platform || info.system || '').toLowerCase()
    return p.indexOf('ios') >= 0 || p.indexOf('iphone') >= 0 || p.indexOf('ipad') >= 0
  } catch (err) {
    return false
  }
}

function getSetting() {
  return new Promise((resolve) => {
    wx.getSetting({
      success: (res) => resolve(res.authSetting || {}),
      fail: () => resolve({})
    })
  })
}

function authorize() {
  return new Promise((resolve) => {
    wx.authorize({
      scope: 'scope.werun',
      success: () => resolve(true),
      fail: () => resolve(false)
    })
  })
}

function openSetting() {
  return new Promise((resolve) => {
    wx.openSetting({
      success: (res) => resolve((res && res.authSetting) || {}),
      fail: () => resolve({})
    })
  })
}

function confirmOpenSetting() {
  const iosTip = isIOS()
    ? '\n\n若设置里已打开仍无步数：请到系统「健康」→ 共享数据 → 允许微信读取步数，并确认微信运动里今日有步数。'
    : '\n\n请确认设置页有「微信运动步数」开关（不是「小程序已获取的信息」），打开后再回小程序。'
  return new Promise((resolve) => {
    wx.showModal({
      title: '需要微信运动权限',
      content:
        '请点击「去设置」，在权限列表里打开「微信运动步数」。' +
        iosTip,
      confirmText: '去设置',
      cancelText: '取消',
      success: (res) => resolve(!!(res && res.confirm)),
      fail: () => resolve(false)
    })
  })
}

function readWeRun() {
  return new Promise((resolve) => {
    if (typeof wx.getWeRunData !== 'function') {
      resolve({ ok: false, message: '当前环境不支持微信运动' })
      return
    }
    wx.getWeRunData({
      success: (res) =>
        resolve({
          ok: true,
          encrypted: !!(res.encryptedData && res.iv),
          encryptedData: res.encryptedData || '',
          iv: res.iv || '',
          raw: res
        }),
      fail: (err) => {
        const msg = String((err && err.errMsg) || '')
        const errno = Number(err && err.errno)
        let tip = msg || '没有读到步数'
        if (errno === 112 || /privacy agreement|privacy permission/i.test(msg)) {
          tip = '隐私指引未声明「微信运动步数」，审核通过后再同步'
        } else if (/auth deny|authorize|权限/i.test(msg)) {
          tip = '未获得微信运动权限'
        }
        resolve({ ok: false, message: tip, errno, errMsg: msg })
      }
    })
  })
}

function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success: (res) => {
        if (res && res.code) resolve(res.code)
        else reject(new Error('wx.login 未返回 code'))
      },
      fail: (err) => reject(err || new Error('wx.login 失败'))
    })
  })
}

/**
 * 曾拒绝只能 openSetting；从未授权才 wx.authorize。
 * 设置页必须带「微信运动」开关，不是「已获取的信息」审计页。
 */
async function ensureWerunAuth(force) {
  let setting = await getSetting()
  let status = setting['scope.werun']

  if (status === true) {
    return { ok: true, granted: true }
  }

  if (status === false) {
    if (!force) {
      return {
        ok: false,
        granted: false,
        needSetting: true,
        message: '需要微信运动权限。请点「授权同步」→ 去设置打开「微信运动步数」'
      }
    }
    const go = await confirmOpenSetting()
    if (!go) {
      return { ok: false, granted: false, needSetting: true, message: '已取消。可再点「授权同步」打开设置' }
    }
    setting = await openSetting()
    if (setting['scope.werun'] === true) {
      return { ok: true, granted: true }
    }
    return {
      ok: false,
      granted: false,
      needSetting: true,
      message:
        '未检测到「微信运动」已开启。请确认打开的是带开关的权限页（不是「已获取的信息」），打开后再回首页同步'
    }
  }

  if (force || !hasAsked()) {
    markAsked()
    const ok = await authorize()
    if (ok) return { ok: true, granted: true }
    if (force) {
      const go = await confirmOpenSetting()
      if (go) {
        setting = await openSetting()
        if (setting['scope.werun'] === true) {
          return { ok: true, granted: true }
        }
      }
    }
    return {
      ok: false,
      granted: false,
      needSetting: true,
      message: '需要微信运动权限才能同步步数'
    }
  }

  return { ok: false, granted: false, message: '需要微信运动权限才能同步步数' }
}

/**
 * 正确顺序：wx.login → getWeRunData → 服务端用同一 session_key 解密。
 * 先 getWeRunData 再 login 会导致 session_key 与密文错位。
 */
async function fetchEncryptedSteps() {
  let loginCode = ''
  try {
    loginCode = await wxLoginCode()
  } catch (err) {
    return { ok: false, message: (err && err.message) || 'wx.login 失败' }
  }
  const data = await readWeRun()
  if (!data.ok) {
    return {
      ok: false,
      granted: true,
      message: data.message || '没有读到步数',
      errno: data.errno
    }
  }
  if (data.encrypted) {
    return {
      ok: true,
      granted: true,
      count: 0,
      encrypted: true,
      encryptedData: data.encryptedData,
      iv: data.iv,
      loginCode,
      source: 'werun',
      message: ''
    }
  }
  const list = (data.raw && data.raw.stepInfoList) || []
  const today = list[list.length - 1]
  return {
    ok: true,
    granted: true,
    count: today ? Number(today.step) || 0 : 0,
    loginCode,
    source: 'werun'
  }
}

async function syncSteps(options) {
  const force = !!(options && options.force)
  if (isDevtools()) {
    return {
      ok: false,
      granted: false,
      count: 0,
      message: '开发者工具读不到真实微信运动，请用真机体验版/正式版验证'
    }
  }

  const auth = await ensureWerunAuth(force)
  if (!auth.ok) {
    return {
      ok: false,
      granted: false,
      count: 0,
      needSetting: !!auth.needSetting,
      message: auth.message || '需要微信运动权限才能同步步数'
    }
  }

  let result = await fetchEncryptedSteps()
  if (!result.ok) {
    if (force && /权限|auth deny/i.test(String(result.message || ''))) {
      const go = await confirmOpenSetting()
      if (go) await openSetting()
    }
    // 解密错位常见：整链再试一次（重新 login + getWeRunData）
    if (force && /解密|session|失败|没有读到/i.test(String(result.message || ''))) {
      result = await fetchEncryptedSteps()
    }
    if (!result.ok) {
      return {
        ok: false,
        granted: true,
        count: 0,
        message: result.message || '没有读到步数',
        needRetry: true
      }
    }
  }

  return result
}

module.exports = { syncSteps, isDevtools, ensureWerunAuth, isIOS }
