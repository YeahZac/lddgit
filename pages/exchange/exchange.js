const store = require('../../utils/store')
const authSession = require('../../utils/authSession')

Page({
  data: { goods: [], points: 0, clock: '', phoneAuthed: false },
  onShow() { this.load() },
  onHide() { clearInterval(this.timer) },
  onUnload() { clearInterval(this.timer) },
  async load() {
    await store.ready()
    const st = await authSession.refreshPhoneAuth()
    const goods = store.goodsView('')
    this.setData({
      goods,
      points: store.read().points,
      clock: goods[0] ? goods[0].remain : '',
      phoneAuthed: !!(st && st.ok)
    })
    clearInterval(this.timer)
    this.timer = setInterval(() => {
      const next = store.goodsView('')
      this.setData({ goods: next, clock: next[0] ? next[0].remain : '' })
    }, 1000)
  },
  async open(event) {
    const id = event.currentTarget.dataset.id
    const url = `/pages/goods/goods?id=${id}`
    if (!this.data.phoneAuthed && !authSession.isPhoneAuthed()) {
      const st = await authSession.requirePhone({
        tip: '授权手机号后兑换商品',
        redirect: url
      })
      if (!st.ok) return
    }
    wx.navigateTo({ url })
  }
})
