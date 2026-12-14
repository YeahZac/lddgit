const store = require('../../utils/store')
const calendar = require('../../utils/calendar')
const authSession = require('../../utils/authSession')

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

  async gate(tip, redirect) {
    return authSession.ensureAuthed({
      tip: tip || '授权手机号后管理备忘',
      redirect: redirect || '/pages/memo/memo'
    })
  },

  changeMonth(event) {
    const next = calendar.shiftMonth(this.data.year, this.data.month, Number(event.currentTarget.dataset.delta))
    this.setData(next)
    this.render()
  },

  async pickDay(event) {
    const key = event.currentTarget.dataset.key
    const cell = this.data.cells.find((item) => item.key === key)
    if (!cell || !cell.inMonth) return
    const ok = await this.gate('授权手机号后查看备忘', `/pages/memo-day/memo-day?date=${key}`)
    if (!ok) return
    wx.navigateTo({ url: `/pages/memo-day/memo-day?date=${key}` })
  },

  async openCounts() {
    const ok = await this.gate('授权手机号后查看倒数日', '/pages/memo-counts/memo-counts')
    if (!ok) return
    wx.navigateTo({ url: '/pages/memo-counts/memo-counts' })
  },

  async create() {
    const url = '/pages/memo-edit/memo-edit?type=note'
    const ok = await this.gate('授权手机号后新建备忘', url)
    if (!ok) return
    wx.navigateTo({ url })
  },

  async openNote(event) {
    const url = `/pages/memo-edit/memo-edit?type=note&id=${event.currentTarget.dataset.id}`
    const ok = await this.gate('授权手机号后编辑备忘', url)
    if (!ok) return
    wx.navigateTo({ url })
  },

  async toggle(event) {
    const ok = await this.gate()
    if (!ok) return
    store.toggleMemoItem(event.currentTarget.dataset.note, event.currentTarget.dataset.item)
    this.render()
  },

  async finishCount(event) {
    const ok = await this.gate()
    if (!ok) return
    store.finishMemoItem(event.detail.noteId, event.detail.itemId)
    this.render()
  },

  async cancelCount(event) {
    const ok = await this.gate()
    if (!ok) return
    store.hideMemoCountdown(event.detail.noteId, event.detail.itemId)
    this.render()
  },

  async removeCount(event) {
    const ok = await this.gate()
    if (!ok) return
    store.removeMemoItem(event.detail.noteId, event.detail.itemId)
    this.render()
  }
})
