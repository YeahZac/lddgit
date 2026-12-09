const store = require('../../utils/store')

Page({
  data: { points: 0, checked: false, streak: 0, gain: 5, week: [] },

  async onShow() {
    await store.ready()
    const data = store.read()
    const view = store.checkinView(data)
    this.setData({
      points: data.points,
      checked: view.checked,
      streak: view.streak,
      gain: view.gain,
      week: view.week
    })
  },

  async sign() {
    const result = await store.doCheckin()
    wx.showToast({ title: result.message, icon: 'none' })
    this.onShow()
  }
})
