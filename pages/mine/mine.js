const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const api = require('../../utils/remote')
const authSession = require('../../utils/authSession')

const CORE_PATHS = [
  '/pages/checkin/checkin',
  '/pages/exchange/exchange',
  '/pages/lottery/lottery',
  '/pages/wx-coupon/wx-coupon',
  '/pages/coupon/coupon',
  '/pages/orders/orders',
  '/pages/address/address',
  '/pages/ledger/ledger'
]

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
    const path = String(url || '').split('?')[0]
    const needPhone = CORE_PATHS.some((p) => path === p)
    if (needPhone && !this.data.phoneAuthed && !authSession.isPhoneAuthed()) {
      const st = await authSession.requirePhone({
        tip: '授权手机号后继续',
        redirect: url
      })
      if (!st.ok) return
    }
    wx.navigateTo({ url })
  }
})
