/**
 * 全局开启「转发好友 + 分享朋友圈」。
 * 在 app.js 最前置安装，自动注入每个 Page 的 onShareAppMessage / onShareTimeline。
 * 页面若已自定义分享，优先用页面返回值。
 */

const DEFAULT_TITLE = '乐多多 · 菜市场优惠与日常好物'
const DEFAULT_PATH = '/pages/home/home'

const PAGE_TITLES = {
  'pages/home/home': '乐多多：今天的日子，和能换的日用品',
  'pages/memo/memo': '乐多多备忘 · 记下重要的日子',
  'pages/memo-edit/memo-edit': '乐多多备忘',
  'pages/memo-day/memo-day': '乐多多备忘',
  'pages/memo-counts/memo-counts': '乐多多备忘统计',
  'pages/bless/bless': '乐多多祝福',
  'pages/bless-detail/bless-detail': '乐多多祝福',
  'pages/mood/mood': '乐多多心情',
  'pages/mood-edit/mood-edit': '乐多多心情',
  'pages/mine/mine': '乐多多 · 我的',
  'pages/profile/profile': '乐多多个人资料',
  'pages/coupon/coupon': '乐多多优惠券',
  'pages/coupon-detail/coupon-detail': '乐多多优惠券',
  'pages/wx-coupon/wx-coupon': '乐多多 · 领取优惠券',
  'pages/wx-coupon-merchants/wx-coupon-merchants': '乐多多可用商户',
  'pages/checkin/checkin': '乐多多每日签到',
  'pages/exchange/exchange': '乐多多限时兑换',
  'pages/lottery/lottery': '乐多多乐豆抽奖',
  'pages/goods/goods': '乐多多好物',
  'pages/orders/orders': '乐多多订单',
  'pages/address/address': '乐多多收货地址',
  'pages/ledger/ledger': '乐多多乐豆明细',
  'pages/article/article': '乐多多',
  'pages/stall-pay/stall-pay': '乐多多档口支付',
  'pages/auth-phone/auth-phone': '乐多多',
  'pages/privacy/privacy': '乐多多隐私保护指引'
}

/** 这些页分享落地回首页，避免把登录/隐私页直接丢给好友 */
const SHARE_AS_HOME = {
  'pages/auth-phone/auth-phone': true,
  'pages/privacy/privacy': true
}

function routeOf(page) {
  return String((page && (page.route || page.__route__)) || '')
    .replace(/^\//, '')
    .trim()
}

function optionsQuery(page) {
  const opts = (page && page.options) || {}
  return Object.keys(opts)
    .filter((k) => opts[k] != null && String(opts[k]) !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(opts[k])}`)
    .join('&')
}

function shareTitle(page) {
  const data = (page && page.data) || {}
  if (data.shareTitle) return String(data.shareTitle)
  if (data.title && typeof data.title === 'string' && data.title.trim()) {
    const t = data.title.trim()
    if (t.indexOf('乐多多') === 0) return t
    return `乐多多 · ${t}`
  }
  return PAGE_TITLES[routeOf(page)] || DEFAULT_TITLE
}

function shareImage(page) {
  const data = (page && page.data) || {}
  return data.shareImage ? String(data.shareImage) : ''
}

function sharePath(page) {
  const route = routeOf(page)
  if (!route || SHARE_AS_HOME[route]) return DEFAULT_PATH
  const q = optionsQuery(page)
  return q ? `/${route}?${q}` : `/${route}`
}

function pathToTimelineQuery(path) {
  const raw = String(path || '')
  const i = raw.indexOf('?')
  return i >= 0 ? raw.slice(i + 1) : ''
}

function buildAppMessage(page) {
  const imageUrl = shareImage(page)
  const msg = {
    title: shareTitle(page),
    path: sharePath(page)
  }
  if (imageUrl) msg.imageUrl = imageUrl
  return msg
}

function buildTimeline(page) {
  const path = sharePath(page)
  const imageUrl = shareImage(page)
  const msg = {
    title: shareTitle(page),
    query: pathToTimelineQuery(path)
  }
  if (imageUrl) msg.imageUrl = imageUrl
  return msg
}

function timelineFromAppMessage(custom, page) {
  if (!custom || typeof custom !== 'object') return buildTimeline(page)
  const imageUrl = custom.imageUrl || shareImage(page)
  const msg = {
    title: custom.title || shareTitle(page),
    query: pathToTimelineQuery(custom.path) || optionsQuery(page)
  }
  if (imageUrl) msg.imageUrl = imageUrl
  return msg
}

function enableShareMenu() {
  try {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline']
      })
    }
  } catch (_) {}
}

function installPageShare() {
  if (installPageShare._done) return
  installPageShare._done = true
  const OriginPage = Page
  // eslint-disable-next-line no-global-assign
  Page = function patchedPage(config) {
    const conf = config || {}
    const userOnShow = conf.onShow
    const userShare = conf.onShareAppMessage
    const userTimeline = conf.onShareTimeline

    conf.onShow = function onShowWithShare(options) {
      enableShareMenu()
      if (typeof userOnShow === 'function') return userOnShow.call(this, options)
    }

    conf.onShareAppMessage = function onShareAppMessageWrapped(res) {
      if (typeof userShare === 'function') {
        try {
          const custom = userShare.call(this, res)
          if (custom && typeof custom === 'object') return custom
        } catch (err) {
          console.warn('[pageShare] onShareAppMessage', err)
        }
      }
      return buildAppMessage(this)
    }

    conf.onShareTimeline = function onShareTimelineWrapped(res) {
      if (typeof userTimeline === 'function') {
        try {
          const custom = userTimeline.call(this, res)
          if (custom && typeof custom === 'object') return custom
        } catch (err) {
          console.warn('[pageShare] onShareTimeline', err)
        }
      }
      if (typeof userShare === 'function') {
        try {
          const custom = userShare.call(this, res)
          if (custom && typeof custom === 'object') return timelineFromAppMessage(custom, this)
        } catch (_) {}
      }
      return buildTimeline(this)
    }

    return OriginPage(conf)
  }
}

module.exports = {
  installPageShare,
  buildAppMessage,
  buildTimeline,
  enableShareMenu
}
