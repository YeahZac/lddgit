const store = require('../../utils/store')

Page({
  data: { goods: [], points: 0, clock: '' },
  onShow() { this.load() },
  onHide() { clearInterval(this.timer) },
  onUnload() { clearInterval(this.timer) },
  async load() {
    await store.ready()
    const goods = store.goodsView('')
    this.setData({ goods, points: store.read().points, clock: goods[0] ? goods[0].remain : '' })
    clearInterval(this.timer)
    this.timer = setInterval(() => {
      const next = store.goodsView('')
      this.setData({ goods: next, clock: next[0] ? next[0].remain : '' })
    }, 1000)
  },
  open(event) {
    wx.navigateTo({ url: `/pages/goods/goods?id=${event.currentTarget.dataset.id}` })
  }
})
