const store = require('../../utils/store')

Page({
  data: { list: [] },
  async onShow() {
    await store.ready()
    this.setData({ list: store.couponCards(store.read()) })
  },
  async claim(event) {
    const result = await store.claimCoupon(event.currentTarget.dataset.id)
    wx.showToast({ title: result.message, icon: 'none' })
    this.onShow()
  }
})
