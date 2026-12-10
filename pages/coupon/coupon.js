const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')

Page({
  data: { list: [], intro: '', pointsName: '乐豆' },
  async onShow() {
    await store.ready()
    await remote.pull()
    const copy = catalog.homeCopy()
    this.setData({ list: store.couponCards(store.read()), intro: copy.couponIntro, pointsName: copy.pointsName })
  },
  async claim(event) {
    const result = await store.claimCoupon(event.currentTarget.dataset.id)
    wx.showToast({ title: result.message, icon: 'none' })
    this.onShow()
  }
})
