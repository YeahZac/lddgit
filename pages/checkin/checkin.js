const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')

Page({
  data: {
    points: 0,
    checked: false,
    streak: 0,
    gain: 5,
    giftLabel: '',
    week: [],
    copy: {}
  },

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
      giftLabel: view.giftLabel || '',
      week: view.week
    })
  },

  async sign() {
    const result = await store.doCheckin()
    wx.showToast({ title: (result && result.message) || '完成', icon: 'none' })
    this.onShow()
  }
})
