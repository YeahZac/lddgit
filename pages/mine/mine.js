const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const api = require('../../utils/remote')
const authSession = require('../../utils/authSession')
const scanPayUtil = require('../../utils/scanPay')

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
    avatarLetter: '乐'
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
    const nick = String(profile.nickName || '乐多多用户')
    this.setData({
      copy,
      profile,
      avatarLetter: nick.slice(0, 1) || '乐',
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

  async scanPay() {
    try {
      await scanPayUtil.scanStallPay()
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '扫码失败', icon: 'none' })
    }
  }
})
