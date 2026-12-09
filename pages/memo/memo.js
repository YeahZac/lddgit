const store = require('../../utils/store')
const calendar = require('../../utils/calendar')

Page({
  data: {
    tab: 'cal',
    year: 2026,
    month: 12,
    cells: [],
    selected: '',
    selectedInfo: null,
    dayItems: [],
    countdowns: [],
    notes: [],
    weekNames: ['日', '一', '二', '三', '四', '五', '六']
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
    await store.ready()
    const now = new Date()
    const selected = this.data.selected || calendar.ymd(now)
    this.setData({
      year: this.data.selected ? this.data.year : now.getFullYear(),
      month: this.data.selected ? this.data.month : now.getMonth() + 1,
      selected
    })
    this.render()
  },

  render() {
    const cells = calendar.monthGrid(this.data.year, this.data.month).map((cell) => {
      return Object.assign({}, cell, { isToday: cell.key === calendar.ymd(new Date()), isSelected: cell.key === this.data.selected })
    })
    const countdowns = store.listCountdowns()
    const notes = store.read().notes
    const selectedInfo = calendar.describe(this.data.selected)
    const dayItems = []
    countdowns.forEach((item) => {
      if (item.when === this.data.selected || item.date === this.data.selected) {
        dayItems.push({ kind: '倒计时', title: item.title, id: item.id, type: 'count' })
      }
    })
    notes.forEach((item) => {
      if (item.remind === this.data.selected) {
        dayItems.push({ kind: '便签', title: item.title, id: item.id, type: 'note' })
      }
    })
    this.setData({ cells, countdowns, notes, selectedInfo, dayItems })
  },

  switchTab(event) {
    this.setData({ tab: event.currentTarget.dataset.tab })
  },

  changeMonth(event) {
    const next = calendar.shiftMonth(this.data.year, this.data.month, Number(event.currentTarget.dataset.delta))
    this.setData(next)
    this.render()
  },

  pickDay(event) {
    const key = event.currentTarget.dataset.key
    const cell = this.data.cells.find((item) => item.key === key)
    this.setData({
      selected: key,
      year: cell ? cell.year : this.data.year,
      month: cell ? cell.month : this.data.month
    })
    this.render()
  },

  create(event) {
    const type = event.currentTarget.dataset.type
    const date = this.data.selected || calendar.ymd(new Date())
    wx.navigateTo({ url: `/pages/memo-edit/memo-edit?type=${type}&date=${date}` })
  },

  openItem(event) {
    const { type, id } = event.currentTarget.dataset
    wx.navigateTo({ url: `/pages/memo-edit/memo-edit?type=${type}&id=${id}` })
  }
})
