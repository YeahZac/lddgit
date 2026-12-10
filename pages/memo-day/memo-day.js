const store = require('../../utils/store')
const calendar = require('../../utils/calendar')

Page({
  data: { date: '', title: '', lunar: '', notes: [] },

  async onLoad(query) {
    this.date = query.date || calendar.ymd(new Date())
  },

  async onShow() {
    await store.ready()
    this.paint()
  },

  paint() {
    const info = calendar.describe(this.date)
    const notes = []
    store.read().notes.forEach((note) => {
      const items = (note.items || []).filter((row) => (row.remindAt || '').slice(0, 10) === this.date)
      if (items.length) notes.push(Object.assign({}, note, { items }))
    })
    this.setData({
      date: this.date,
      title: `${info.month}月${info.day}日 ${info.week}`,
      lunar: info.lunarText,
      notes
    })
    wx.setNavigationBarTitle({ title: `${info.month}月${info.day}日` })
  },

  toggle(event) {
    store.toggleMemoItem(event.currentTarget.dataset.note, event.currentTarget.dataset.item)
    this.paint()
  },

  create() {
    wx.navigateTo({ url: `/pages/memo-edit/memo-edit?type=note&date=${this.date}` })
  }
})
