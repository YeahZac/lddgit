const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')

Page({
  data: { points: 0, checked: false, streak: 0, gain: 5, week: [], copy: {} },

  async onShow() {
    await store.ready()
    await remote.pull()
    const data = store.read()
    const view = store.checkinView(data)
    this.setData({
      copy: catalog.homeCopy(),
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
