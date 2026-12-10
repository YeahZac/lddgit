const store = require('../../utils/store')
const calendar = require('../../utils/calendar')

Page({
  data: { list: [] },

  async onShow() {
    await store.ready()
    this.render()
    this.timer = setInterval(() => this.render(), 30000)
  },

  onHide() {
    clearInterval(this.timer)
  },

  onUnload() {
    clearInterval(this.timer)
  },

  render() {
    this.setData({ list: calendar.memoCountdowns(store.read().notes) })
  },

  finishCount(event) {
    store.finishMemoItem(event.detail.noteId, event.detail.itemId)
    this.render()
  },

  cancelCount(event) {
    store.hideMemoCountdown(event.detail.noteId, event.detail.itemId)
    this.render()
  },

  removeCount(event) {
    store.removeMemoItem(event.detail.noteId, event.detail.itemId)
    this.render()
  }
})
