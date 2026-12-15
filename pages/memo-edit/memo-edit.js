const store = require('../../utils/store')
const calendar = require('../../utils/calendar')
const authSession = require('../../utils/authSession')

const TITLE_PRESETS = store.NOTE_TITLE_PRESETS || ['重要待办', '紧急待办', '日常待办', '生活待办']
const BG_COLORS = store.NOTE_BG_COLORS || [
  '#FFF6C8',
  '#FFDADA',
  '#FFE6C4',
  '#D6F0D8',
  '#D2E8FF',
  '#EBD6F5',
  '#EEEEEE',
  '#D4F3F6'
]
const TITLE_OPTIONS = TITLE_PRESETS.concat(['自定义…'])

function hexToRgba(hex, alpha) {
  const raw = String(hex || '').replace('#', '')
  if (!/^[0-9A-Fa-f]{6}$/.test(raw)) return `rgba(255, 246, 200, ${alpha})`
  const r = parseInt(raw.slice(0, 2), 16)
  const g = parseInt(raw.slice(2, 4), 16)
  const b = parseInt(raw.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function buildColorOptions() {
  return BG_COLORS.map((hex) => ({
    hex,
    soft: hexToRgba(hex, 0.55)
  }))
}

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

function resolveTitleState(title) {
  const text = String(title || '').trim()
  const presetIndex = TITLE_PRESETS.indexOf(text)
  if (presetIndex >= 0) {
    return {
      title: text,
      titleMode: 'preset',
      titleIndex: presetIndex,
      customTitle: ''
    }
  }
  if (!text) {
    return {
      title: TITLE_PRESETS[2] || '日常待办',
      titleMode: 'preset',
      titleIndex: Math.min(2, TITLE_PRESETS.length - 1),
      customTitle: ''
    }
  }
  return {
    title: text,
    titleMode: 'custom',
    titleIndex: TITLE_OPTIONS.length - 1,
    customTitle: text
  }
}

Page({
  data: {
    id: '',
    title: TITLE_PRESETS[2] || '日常待办',
    titleMode: 'preset',
    titleIndex: Math.min(2, TITLE_PRESETS.length - 1),
    titleOptions: TITLE_OPTIONS,
    customTitle: '',
    bgColor: BG_COLORS[0],
    sheetBg: hexToRgba(BG_COLORS[0], 0.42),
    bgColorOptions: buildColorOptions(),
    items: [],
    showRemind: false,
    remindItemId: '',
    years: [],
    months: [],
    days: [],
    hours: [],
    minutes: [],
    pickerValue: [0, 0, 0, 9, 0],
    saving: false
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
    await store.ready()
    this.loadForm(query)
  },

  loadForm(query) {
    wx.setNavigationBarTitle({ title: query.id ? '编辑备忘' : '新建备忘' })
    const found = query.id ? store.read().notes.find((item) => item.id === query.id) : null
    const preset = query.date ? `${query.date} 09:00` : ''
    let items = []
    if (found) {
      const list = Array.isArray(found.items) ? found.items : []
      items = list.length
        ? list.map((row) => Object.assign({}, row))
        : String(found.content || '')
            .split('\n')
            .map((text) => text.trim())
            .filter(Boolean)
            .map((text, index) => ({
              id: `${found.id}_${index}`,
              text,
              done: false,
              remindAt: found.remindDate ? `${found.remindDate} ${found.remindTime || '09:00'}` : ''
            }))
    }
    if (!items.length) items = [blankItem(preset), blankItem(preset), blankItem(preset)]
    this.fromDay = !!query.date
    this.defaultDate = query.date || calendar.ymd(new Date())
    const titleState = resolveTitleState(found ? found.title : (TITLE_PRESETS[2] || '日常待办'))
    const bgColor = store.normalizeNoteBgColor(found ? found.bgColor : BG_COLORS[0])
    this.setData({
      id: found ? found.id : '',
      title: titleState.title,
      titleMode: titleState.titleMode,
      titleIndex: titleState.titleIndex,
      customTitle: titleState.customTitle,
      bgColor,
      sheetBg: hexToRgba(bgColor, 0.42),
      bgColorOptions: buildColorOptions(),
      items,
      saving: false
    })
  },

  onTitlePick(event) {
    const index = Number(event.detail.value) || 0
    if (index >= TITLE_PRESETS.length) {
      this.setData({
        titleMode: 'custom',
        titleIndex: TITLE_OPTIONS.length - 1,
        customTitle: this.data.customTitle || '',
        title: this.data.customTitle || ''
      })
      return
    }
    const title = TITLE_PRESETS[index]
    this.setData({
      titleMode: 'preset',
      titleIndex: index,
      title,
      customTitle: ''
    })
  },

  onCustomTitle(event) {
    const customTitle = event.detail.value || ''
    this.setData({ customTitle, title: customTitle })
  },

  pickColor(event) {
    const color = store.normalizeNoteBgColor(event.currentTarget.dataset.color)
    this.setData({
      bgColor: color,
      sheetBg: hexToRgba(color, 0.42)
    })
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

  removeItem(event) {
    const id = event.currentTarget.dataset.id
    const items = this.data.items.filter((row) => row.id !== id)
    this.setData({ items: items.length ? items : [blankItem('')] })
  },

  openRemind(event) {
    const id = event.currentTarget.dataset.id
    const row = this.data.items.find((item) => item.id === id)
    const now = new Date()
    const source = row && row.remindAt
      ? new Date(row.remindAt.replace(/-/g, '/'))
      : new Date(`${this.defaultDate.replace(/-/g, '/')} 09:00`)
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

  resolveSaveTitle() {
    if (this.data.titleMode === 'custom') {
      return String(this.data.customTitle || this.data.title || '').trim()
    }
    return String(this.data.title || '').trim() || (TITLE_PRESETS[2] || '日常待办')
  },

  async save() {
    if (this.data.saving) return
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后保存备忘' })
    if (!ok) return
    const title = this.resolveSaveTitle()
    this.setData({ saving: true })
    const result = await store.saveNote({
      id: this.data.id,
      title,
      items: this.data.items,
      bgColor: this.data.bgColor
    })
    this.setData({ saving: false })
    if (!result || result.ok === false) {
      wx.showToast({ title: (result && result.message) || '保存失败', icon: 'none' })
      return
    }
    wx.showToast({ title: '已保存', icon: 'success' })
    setTimeout(() => wx.navigateBack(), 400)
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
      content: '删除后不可恢复，其中的待办事项也会一并删除。',
      confirmColor: '#e23b32',
      success: async (res) => {
        if (!res.confirm) return
        const result = await store.removeNote(this.data.id)
        if (!result || result.ok === false) {
          wx.showToast({ title: (result && result.message) || '删除失败', icon: 'none' })
          return
        }
        wx.showToast({ title: '已删除', icon: 'none' })
        setTimeout(() => wx.navigateBack(), 300)
      }
    })
  }
})
