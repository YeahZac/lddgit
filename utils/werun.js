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
  return new Promise((resolve) => {
    wx.showModal({
      title: '需要微信运动权限',
      content: '同步真实步数前，请允许「微信运动步数」。点击确定后在设置里打开开关。',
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
 * 确保已授权 scope.werun。
 * force=true（用户点了「授权/同步」）时：弹系统授权；若曾拒绝则弹窗引导进设置。
 */
async function ensureWerunAuth(force) {
  let setting = await getSetting()
  let status = setting['scope.werun']

  if (status === true) {
    return { ok: true, granted: true }
  }

  // 曾拒绝：必须引导去设置，系统不会再弹授权框
  if (status === false) {
    if (!force) {
      return { ok: false, granted: false, needSetting: true, message: '需要微信运动权限才能同步步数' }
    }
    const go = await confirmOpenSetting()
    if (!go) {
      return { ok: false, granted: false, needSetting: true, message: '已取消。可再点「授权」打开设置' }
    }
    setting = await openSetting()
    if (setting['scope.werun'] === true) {
      return { ok: true, granted: true }
    }
    return { ok: false, granted: false, needSetting: true, message: '未开启微信运动，请在设置中打开' }
  }

  // 从未询问：调用 wx.authorize 弹出系统授权框
  if (force || !hasAsked()) {
    markAsked()
    const ok = await authorize()
    if (ok) return { ok: true, granted: true }
    // 用户拒绝后，再给一次去设置的机会
    if (force) {
      const go = await confirmOpenSetting()
      if (go) {
        setting = await openSetting()
        if (setting['scope.werun'] === true) {
          return { ok: true, granted: true }
        }
      }
    }
    return { ok: false, granted: false, needSetting: true, message: '需要微信运动权限才能同步步数' }
  }

  return { ok: false, granted: false, message: '需要微信运动权限才能同步步数' }
}

/**
 * 同步微信运动步数（真机加密数据，服务端解密）。
 */
async function syncSteps(options) {
  const force = !!(options && options.force)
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

  const data = await readWeRun()
  if (!data.ok) {
    // 读失败也可能是权限被关，引导设置
    if (force && /权限|auth deny/i.test(String(data.message || ''))) {
      const go = await confirmOpenSetting()
      if (go) await openSetting()
    }
    return {
      ok: false,
      granted: true,
      count: 0,
      message: data.message || '没有读到步数'
    }
  }

  if (data.encrypted) {
    let loginCode = ''
    try {
      loginCode = await wxLoginCode()
    } catch (_) {}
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
    source: 'werun'
  }
}

module.exports = { syncSteps, isDevtools, ensureWerunAuth }
