const store = require('../../utils/store')
const calendar = require('../../utils/calendar')
const authSession = require('../../utils/authSession')

function blankItem(remindAt) {
  return {
    id: `new_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    text: '',
    done: false,
    remindAt: remindAt || ''
  }
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate()
}

Page({
  data: {
    id: '',
    title: '今日待办',
    items: [],
    showRemind: false,
    remindItemId: '',
    years: [],
    months: [],
    days: [],
    hours: [],
    minutes: [],
    pickerValue: [0, 0, 0, 9, 0]
  },

  onLoad(query) {
    this._query = query || {}
  },

  async onShow() {
    const query = this._query || {}
    const redirect = query.id
      ? `/pages/memo-edit/memo-edit?type=note&id=${query.id}`
      : (query.date
        ? `/pages/memo-edit/memo-edit?type=note&date=${query.date}`
        : '/pages/memo-edit/memo-edit?type=note')
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后管理备忘',
      redirect
    })
    if (!ok) return
    if (this._memoLoaded) return
    this._memoLoaded = true
    await store.ready()
    wx.setNavigationBarTitle({ title: query.id ? '编辑备忘' : '新建备忘' })
    const found = query.id ? store.read().notes.find((item) => item.id === query.id) : null
    const preset = query.date ? `${query.date} 09:00` : ''
    const items = found && found.items.length
      ? found.items.map((row) => Object.assign({}, row))
      : [blankItem(preset), blankItem(preset), blankItem(preset)]
    this.fromDay = !!query.date
    this.defaultDate = query.date || calendar.ymd(new Date())
    this.setData({
      id: found ? found.id : '',
      title: found ? found.title : '今日待办',
      items
    })
  },

  onTitle(event) {
    this.setData({ title: event.detail.value })
  },

  onItem(event) {
    const items = this.data.items.map((row) => {
      if (row.id !== event.currentTarget.dataset.id) return row
      return Object.assign({}, row, { text: event.detail.value })
    })
    this.setData({ items })
  },

  toggle(event) {
    const items = this.data.items.map((row) => {
      if (row.id !== event.currentTarget.dataset.id) return row
      return Object.assign({}, row, { done: !row.done })
    })
    this.setData({ items })
  },

  addItem() {
    const preset = this.fromDay ? `${this.defaultDate} 09:00` : ''
    this.setData({ items: this.data.items.concat(blankItem(preset)) })
  },

  openRemind(event) {
    const id = event.currentTarget.dataset.id
    const row = this.data.items.find((item) => item.id === id)
    const now = new Date()
    const source = row && row.remindAt ? new Date(row.remindAt.replace(/-/g, '/')) : new Date(`${this.defaultDate.replace(/-/g, '/')} 09:00`)
    const year = source.getFullYear()
    const month = source.getMonth() + 1
    const startYear = now.getFullYear()
    const years = []
    for (let i = 0; i < 4; i += 1) years.push(String(startYear + i))
    const months = Array.from({ length: 12 }, (_, index) => pad(index + 1))
    const days = Array.from({ length: daysInMonth(year, month) }, (_, index) => pad(index + 1))
    const hours = Array.from({ length: 24 }, (_, index) => pad(index))
    const minutes = Array.from({ length: 60 }, (_, index) => pad(index))
    this.setData({
      showRemind: true,
      remindItemId: id,
      years,
      months,
      days,
      hours,
      minutes,
      pickerValue: [
        Math.max(0, years.indexOf(String(year))),
        month - 1,
        source.getDate() - 1,
        source.getHours(),
        source.getMinutes()
      ]
    })
  },

  onPicker(event) {
    const value = event.detail.value
    const year = Number(this.data.years[value[0]])
    const month = Number(this.data.months[value[1]])
    const days = Array.from({ length: daysInMonth(year, month) }, (_, index) => pad(index + 1))
    if (value[2] > days.length - 1) value[2] = days.length - 1
    this.setData({ days, pickerValue: value })
  },

  closeRemind() {
    this.setData({ showRemind: false, remindItemId: '' })
  },

  noop() {},

  confirmRemind() {
    const value = this.data.pickerValue
    const remindAt = `${this.data.years[value[0]]}-${this.data.months[value[1]]}-${this.data.days[value[2]]} ${this.data.hours[value[3]]}:${this.data.minutes[value[4]]}`
    const items = this.data.items.map((row) => {
      if (row.id !== this.data.remindItemId) return row
      const same = row.remindAt === remindAt
      return Object.assign({}, row, { remindAt, countOff: same ? !!row.countOff : false })
    })
    this.setData({ items, showRemind: false, remindItemId: '' })
  },

  clearItemRemind() {
    const items = this.data.items.map((row) => {
      if (row.id !== this.data.remindItemId) return row
      return Object.assign({}, row, { remindAt: '', countOff: false })
    })
    this.setData({ items, showRemind: false, remindItemId: '' })
  },

  async save() {
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后保存备忘' })
    if (!ok) return
    const result = await store.saveNote({
      id: this.data.id,
      title: this.data.title,
      items: this.data.items
    })
    if (!result.ok) {
      wx.showToast({ title: result.message, icon: 'none' })
      return
    }
    wx.navigateBack()
  },

  async remove() {
    if (!this.data.id) {
      wx.navigateBack()
      return
    }
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后删除备忘' })
    if (!ok) return
    wx.showModal({
      title: '删除这条备忘？',
      success: async (res) => {
        if (!res.confirm) return
        await store.removeNote(this.data.id)
        wx.navigateBack()
      }
    })
  }
})
