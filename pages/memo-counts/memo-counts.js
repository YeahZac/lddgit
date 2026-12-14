const store = require('../../utils/store')
const calendar = require('../../utils/calendar')
const authSession = require('../../utils/authSession')

Page({
  data: { list: [] },

  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后查看倒数日',
      redirect: '/pages/memo-counts/memo-counts'
    })
    if (!ok) return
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

  async finishCount(event) {
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后管理备忘' })
    if (!ok) return
    store.finishMemoItem(event.detail.noteId, event.detail.itemId)
    this.render()
  },

  async cancelCount(event) {
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后管理备忘' })
    if (!ok) return
    store.hideMemoCountdown(event.detail.noteId, event.detail.itemId)
    this.render()
  },

  async removeCount(event) {
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后管理备忘' })
    if (!ok) return
    store.removeMemoItem(event.detail.noteId, event.detail.itemId)
    this.render()
  }
})
