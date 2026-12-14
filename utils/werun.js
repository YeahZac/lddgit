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
    /* 记录失败不影响授权 */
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
      fail: (err) =>
        resolve({
          ok: false,
          message: (err && err.errMsg) || '没有读到步数'
        })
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
 * 同步微信运动步数。
 * - 真机：返回 encryptedData/iv，交给服务端用 session_key 解密
 * - 开发者工具：仅在 allowMock 时返回模拟步数，默认不冒充真实步数
 */
async function syncSteps(options) {
  const force = !!(options && options.force)
  const allowMock = !!(options && options.allowMock)
  const setting = await getSetting()
  let granted = setting['scope.werun'] === true
  if (!granted && setting['scope.werun'] === false) {
    if (force) {
      wx.openSetting()
    }
    return { ok: false, granted: false, count: 0, message: '请在设置里打开微信运动' }
  }
  if (!granted && (force || !hasAsked())) {
    markAsked()
    granted = await authorize()
  }
  if (!granted) {
    return { ok: false, granted: false, count: 0, message: '需要微信运动权限才能同步步数' }
  }
  const data = await readWeRun()
  if (!data.ok) {
    if (isDevtools() && allowMock) {
      return {
        ok: true,
        granted: true,
        count: 0,
        source: 'mock',
        message: '开发者工具无法读真实步数，请用真机授权微信运动'
      }
    }
    return { ok: false, granted: true, count: 0, message: data.message || '没有读到步数' }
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

module.exports = { syncSteps, isDevtools }
