const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')

Page({
  data: { list: [], bendList: [], intro: '', pointsName: '乐豆' },
  async onShow() {
    await store.ready()
    await remote.pull()
    const copy = catalog.homeCopy()
    let bendList = []
    try {
      bendList = await store.refreshBendCoupons()
    } catch (_) {
      bendList = store.read().bendCoupons || []
    }
    const now = Date.now()
    this.setData({
      list: store.couponCards(store.read()),
      bendList: (bendList || []).map((item) => Object.assign({}, item, {
        statusText: item.used ? '已使用' : (item.expireAt && item.expireAt <= now ? '已过期' : '可使用'),
        expireText: item.expireAt ? new Date(item.expireAt).toLocaleString() : ''
      })),
      intro: copy.couponIntro,
      pointsName: copy.pointsName
    })
  },
  async claim(event) {
    const result = await store.claimCoupon(event.currentTarget.dataset.id)
    wx.showToast({ title: result.message, icon: 'none' })
    this.onShow()
  },
  openBend(event) {
    const id = event.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pages/coupon-detail/coupon-detail?id=${encodeURIComponent(id)}` })
  }
})
