const config = require('./utils/config')
const store = require('./utils/store')
const remote = require('./utils/lddRemote')
// 全局注入转发好友 / 分享朋友圈（须在各 Page 定义前执行）
require('./utils/pageShare').installPageShare()

function parseScene(scene) {
  const raw = decodeURIComponent(String(scene || '').trim())
  if (!raw) return {}
  if (raw.indexOf('q=') === 0) return { couponId: raw.slice(2) }
  if (raw.indexOf('o=') === 0) return { orgCode: raw.slice(2) }
  if (raw.indexOf('a=') === 0) return { activityId: raw.slice(2) }
  const out = {}
  raw.split('&').forEach((pair) => {
    const idx = pair.indexOf('=')
    if (idx < 0) return
    out[pair.slice(0, idx)] = pair.slice(idx + 1)
  })
  return {
    couponId: out.q || out.id || '',
    orgCode: out.o || out.org || '',
    activityId: out.a || out.act || ''
  }
}

App({
  onLaunch(options) {
    if (config.env && wx.cloud) {
      wx.cloud.init({ env: config.env, traceUser: true })
    }
    // 官方建议：初始化时就注册隐私授权监听（覆盖式；页面可再覆盖）
    this.bindPrivacyAuthorization()
    // 登录拿 token → 拉用户态 → 同步后台目录
    store.ready()
      .then(() => remote.pull())
      .catch((err) => console.warn('[ldd boot]', err && err.message))
    this.handleEntry(options || {})
  },

  bindPrivacyAuthorization() {
    if (typeof wx.onNeedPrivacyAuthorization !== 'function') return
    wx.onNeedPrivacyAuthorization((resolve, eventInfo) => {
      const pages = getCurrentPages()
      const page = pages[pages.length - 1]
      if (page && typeof page.onAppNeedPrivacyAuthorization === 'function') {
        page.onAppNeedPrivacyAuthorization(resolve, eventInfo)
        return
      }
      // 兜底：交给当前页自定义底栏；勿提前 resolve，否则「同意」会无反应
      if (page) {
        page.resolvePrivacyAuthorization = resolve
        try {
          page.setData({ showPrivacyPopup: true })
        } catch (_) {}
      }
    })
  },

  onShow(options) {
    this.handleEntry(options || {})
  },

  handleEntry(options) {
    const query = options.query || {}
    const fromScene = parseScene(options.scene || query.scene)
    const orgCode = query.org || query.o || fromScene.orgCode || ''
    const couponId = query.id || query.q || fromScene.couponId || ''
    const activityId = query.a || query.activityId || fromScene.activityId || ''
    if (orgCode) {
      // 可能早于登录：先记住，登录后再补绑
      store.rememberPendingChannel({ code: orgCode })
      store
        .ready()
        .then(() => store.bindChannel({ code: orgCode }))
        .then(() => store.flushPendingChannel())
        .catch(() => {})
    }
    if (activityId) {
      const entryPath = String(options.path || options.page || '')
      if (entryPath.indexOf('wx-coupon') >= 0) return
      const pages = getCurrentPages()
      const current = pages[pages.length - 1]
      const already = current && current.route === 'pages/wx-coupon/wx-coupon'
      if (!already) {
        wx.navigateTo({
          url: `/pages/wx-coupon/wx-coupon?a=${encodeURIComponent(activityId)}`
        })
      }
      return
    }
    if (couponId) {
      const entryPath = String(options.path || options.page || '')
      if (entryPath.indexOf('coupon-detail') >= 0) return
      const pages = getCurrentPages()
      const current = pages[pages.length - 1]
      const already = current && current.route === 'pages/coupon-detail/coupon-detail'
      if (!already) {
        wx.navigateTo({
          url: `/pages/coupon-detail/coupon-detail?id=${encodeURIComponent(couponId)}`
        })
      }
    }
  }
})
