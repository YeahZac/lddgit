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
      success: (res) => resolve({ ok: true, encrypted: !!(res.encryptedData && res.iv), raw: res }),
      fail: () => resolve({ ok: false, message: '没有读到步数' })
    })
  })
}

async function syncSteps(options) {
  const force = !!(options && options.force)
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
    if (isDevtools()) {
      return { ok: true, granted: true, count: 4280, source: 'mock', message: '开发者工具使用模拟步数' }
    }
    return { ok: false, granted: true, count: 0, message: data.message || '没有读到步数' }
  }
  if (data.encrypted) {
    if (isDevtools()) {
      return { ok: true, granted: true, count: 4280, source: 'mock', message: '开发者工具使用模拟步数' }
    }
    return { ok: false, granted: true, count: 0, encrypted: true, message: '已授权。真机步数要等服务端解密后才能兑换' }
  }
  const list = (data.raw && data.raw.stepInfoList) || []
  const today = list[list.length - 1]
  return { ok: true, granted: true, count: today ? today.step : 0, source: 'werun' }
}

module.exports = { syncSteps }
