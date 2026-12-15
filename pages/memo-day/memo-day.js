const store = require('../../utils/store')
const calendar = require('../../utils/calendar')
const authSession = require('../../utils/authSession')

Page({
  data: { date: '', title: '', lunar: '', notes: [] },

  async onLoad(query) {
    this.date = query.date || calendar.ymd(new Date())
  },

  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后查看备忘',
      redirect: `/pages/memo-day/memo-day?date=${this.date}`
    })
    if (!ok) return
    await store.ready()
    this.paint()
  },

  paint() {
    const info = calendar.describe(this.date)
    const notes = []
    store.read().notes.forEach((note) => {
      const items = (note.items || []).filter((row) => (row.remindAt || '').slice(0, 10) === this.date)
      if (items.length) {
        notes.push(Object.assign({}, note, {
          items,
          bgColor: store.normalizeNoteBgColor(note.bgColor)
        }))
      }
    })
    this.setData({
      date: this.date,
      title: `${info.month}月${info.day}日 ${info.week}`,
      lunar: info.lunarText,
      notes
    })
    wx.setNavigationBarTitle({ title: `${info.month}月${info.day}日` })
  },

  async toggle(event) {
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后管理备忘' })
    if (!ok) return
    await store.toggleMemoItem(event.currentTarget.dataset.note, event.currentTarget.dataset.item)
    this.paint()
  },

  async create() {
    const url = `/pages/memo-edit/memo-edit?type=note&date=${this.date}`
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后新建备忘', redirect: url })
    if (!ok) return
    wx.navigateTo({ url })
  }
})
