const store = require('../../utils/store')

Page({
  data: { profile: {}, points: 0, couponCount: 0, orderCount: 0, postCount: 0, noteCount: 0 },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 4 })
    }
    await store.ready()
    const data = store.read()
    this.setData({
      profile: data.profile,
      points: data.points,
      couponCount: data.coupons.filter((item) => !item.used).length,
      orderCount: data.orders.length,
      postCount: data.posts.length,
      noteCount: data.notes.length + data.countdowns.length
    })
  },

  open(event) {
    wx.navigateTo({ url: event.currentTarget.dataset.url })
  }
})
