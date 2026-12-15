const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const api = require('../../utils/remote')
const authSession = require('../../utils/authSession')
const scanPayUtil = require('../../utils/scanPay')

const DEFAULT_AVATAR = '/assets/ui/avatar-default.png'

Page({
  data: {
    profile: {},
    points: 0,
    couponCount: 0,
    orderCount: 0,
    postCount: 0,
    noteCount: 0,
    copy: catalog.homeCopy(),
    loggedIn: false,
    phoneAuthed: false,
    avatarUrl: DEFAULT_AVATAR
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 4 })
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
      points: data.points,
      couponCount: (data.coupons || []).filter((item) => !item.used).length,
      orderCount: (data.orders || []).length,
      postCount: (data.posts || []).length,
      noteCount: (data.notes || []).length + (data.countdowns || []).length,
      loggedIn: !!api.getToken(),
      phoneAuthed: !!(st && st.ok)
    })
  },

  async open(event) {
    const url = event.currentTarget.dataset.url
    if (authSession.needsAuthPath(url)) {
      const ok = await authSession.ensureAuthed({
        tip: authSession.tipForPath(url, '授权手机号后继续'),
        redirect: url
      })
      if (!ok) return
    }
    wx.navigateTo({ url })
  },

  goHomeCheckin() {
    wx.switchTab({ url: '/pages/home/home' })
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
            profile: Object.assign({}, this.data.profile, { phone: '' })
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
