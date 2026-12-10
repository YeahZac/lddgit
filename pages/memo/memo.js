const store = require('../../utils/store')
const calendar = require('../../utils/calendar')

Page({
  data: {
    year: 2026,
    month: 12,
    cells: [],
    countdowns: [],
    countdownMore: false,
    notes: [],
    weekNames: ['日', '一', '二', '三', '四', '五', '六']
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
    await store.ready()
    const now = new Date()
    if (!this._monthReady) {
      this._monthReady = true
      this.setData({ year: now.getFullYear(), month: now.getMonth() + 1 }, () => this.render())
    } else {
      this.render()
    }
    this.timer = setInterval(() => this.render(), 30000)
  },

  onHide() {
    clearInterval(this.timer)
  },

  onUnload() {
    clearInterval(this.timer)
  },

  render() {
    const notes = store.read().notes.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    const marked = {}
    notes.forEach((note) => {
      ;(note.items || []).forEach((row) => {
        if (row.remindAt) marked[row.remindAt.slice(0, 10)] = true
      })
    })
    const todayKey = calendar.ymd(new Date())
    const cells = calendar.monthGrid(this.data.year, this.data.month).map((cell) => Object.assign({}, cell, {
      isToday: cell.key === todayKey,
      hasMemo: !!marked[cell.key]
    }))
    const all = calendar.memoCountdowns(notes)
    this.setData({
      cells,
      notes,
      countdowns: all.slice(0, 5),
      countdownMore: all.length > 5
    })
  },

  changeMonth(event) {
    const next = calendar.shiftMonth(this.data.year, this.data.month, Number(event.currentTarget.dataset.delta))
    this.setData(next)
    this.render()
  },

  pickDay(event) {
    const key = event.currentTarget.dataset.key
    const cell = this.data.cells.find((item) => item.key === key)
    if (!cell || !cell.inMonth) return
    wx.navigateTo({ url: `/pages/memo-day/memo-day?date=${key}` })
  },

  openCounts() {
    wx.navigateTo({ url: '/pages/memo-counts/memo-counts' })
  },

  create() {
    wx.navigateTo({ url: '/pages/memo-edit/memo-edit?type=note' })
  },

  openNote(event) {
    wx.navigateTo({ url: `/pages/memo-edit/memo-edit?type=note&id=${event.currentTarget.dataset.id}` })
  },

  toggle(event) {
    store.toggleMemoItem(event.currentTarget.dataset.note, event.currentTarget.dataset.item)
    this.render()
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
