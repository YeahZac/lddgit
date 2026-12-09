const store = require('../../utils/store')

Page({
  data: { list: [] },
  onShow() {
    this.setData({ list: store.couponCards(store.read()) })
  },
  claim(event) {
    const result = store.claimCoupon(event.currentTarget.dataset.id)
    wx.showToast({ title: result.message, icon: 'none' })
    this.onShow()
  }
})
