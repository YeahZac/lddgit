const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const api = require('../../utils/remote')
const authSession = require('../../utils/authSession')
const scanPayUtil = require('../../utils/scanPay')

const DEFAULT_AVATAR = '/assets/ui/avatar-default.png'
const ICONS = {
  scan: '/assets/ui/mine/scan.png',
  checkin: '/assets/ui/mine/checkin.png',
  lottery: '/assets/ui/mine/lottery.png',
  ledger: '/assets/ui/mine/ledger.png',
  coupon: '/assets/ui/mine/coupon.png',
  orders: '/assets/ui/mine/orders.png',
  address: '/assets/ui/mine/address.png'
}

function shortUserCode(data) {
  const raw = String((data && (data.openid || data.clientId)) || '').trim()
  if (!raw) return '未登录'
  if (/^\d+$/.test(raw) && raw.length <= 12) return raw
  const tail = raw.replace(/[^a-zA-Z0-9]/g, '').slice(-8)
  return tail || '乐多多用户'
}

Page({
  data: {
    profile: {},
    points: 0,
    couponCount: 0,
    noteCount: 0,
    copy: catalog.homeCopy(),
    loggedIn: false,
    phoneAuthed: false,
    avatarUrl: DEFAULT_AVATAR,
    icons: ICONS,
    userCode: '未登录'
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 })
    }
    await store.ready()
    await remote.pull()
    const st = await authSession.refreshPhoneAuth()
    const data = store.read()
    const copy = catalog.homeCopy()
    const profile = data.profile || {}
    const avatar = String(profile.avatar || '').trim()
    this.setData({
      copy,
      profile,
      avatarUrl: avatar || DEFAULT_AVATAR,
      icons: ICONS,
      userCode: shortUserCode(data),
      points: data.points,
      couponCount: (data.coupons || []).filter((item) => !item.used).length,
      noteCount: (data.notes || []).length + (data.countdowns || []).length,
      loggedIn: !!api.getToken(),
      phoneAuthed: !!(st && st.ok)
    })
  },

  async open(event) {
    const url = event.currentTarget.dataset.url
    if (!url) return
    if (authSession.needsAuthPath(url)) {
      const ok = await authSession.ensureAuthed({
        tip: authSession.tipForPath(url, '授权手机号后继续'),
        redirect: url
      })
      if (!ok) return
    }
    wx.navigateTo({ url })
  },

  goMemo() {
    wx.switchTab({ url: '/pages/memo/memo' })
  },

  goHomeCheckin() {
    wx.switchTab({ url: '/pages/home/home' })
  },

  goLogin() {
    wx.navigateTo({
      url: `/pages/auth-phone/auth-phone?tip=${encodeURIComponent('登录后可领取优惠券、签到与抽奖')}`
    })
  },

  async scanPay() {
    try {
      await scanPayUtil.scanStallPay()
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '扫码失败', icon: 'none' })
    }
  },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需重新授权手机号才能领券、签到与抽奖。乐豆与订单仍保留在本微信账号下。',
      confirmText: '退出',
      confirmColor: '#d4332a',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '退出中', mask: true })
        try {
          await authSession.logout()
          this.setData({
            phoneAuthed: false,
            loggedIn: false,
            userCode: '未登录',
            profile: Object.assign({}, this.data.profile, { phone: '' }),
            avatarUrl: DEFAULT_AVATAR
          })
          wx.showToast({ title: '已退出', icon: 'none' })
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '退出失败', icon: 'none' })
        } finally {
          wx.hideLoading()
        }
      }
    })
  }
})
