const store = require('../../utils/store')
const media = require('../../utils/media')

Page({
  data: {
    type: 'note',
    id: '',
    title: '',
    content: '',
    note: '',
    date: '',
    remind: '',
    repeat: false,
    image: ''
  },

  async onLoad(query) {
    await store.ready()
    const type = query.type === 'count' ? 'count' : 'note'
    const data = store.read()
    let found = null
    if (query.id) {
      const list = type === 'count' ? data.countdowns : data.notes
      found = list.find((item) => item.id === query.id)
    }
    wx.setNavigationBarTitle({ title: type === 'count' ? '倒计时' : '便签' })
    this.setData({
      type,
      id: found ? found.id : '',
      title: found ? found.title : '',
      content: found && found.content ? found.content : '',
      note: found && found.note ? found.note : '',
      date: found ? found.date : (query.date || store.ymd(new Date())),
      remind: found && found.remind ? found.remind : '',
      repeat: !!(found && found.repeat),
      image: found && found.image ? found.image : ''
    })
  },

  onInput(event) {
    this.setData({ [event.currentTarget.dataset.key]: event.detail.value })
  },

  onDate(event) {
    this.setData({ date: event.detail.value })
  },

  onRemind(event) {
    this.setData({ remind: event.detail.value })
  },

  onRepeat(event) {
    this.setData({ repeat: event.detail.value })
  },

  async addImage() {
    try {
      const image = await media.chooseImage()
      this.setData({ image })
    } catch (err) {
      /* 用户取消时不提示 */
    }
  },

  clearImage() {
    this.setData({ image: '' })
  },

  async save() {
    const result = this.data.type === 'count'
      ? await store.saveCountdown(this.data)
      : await store.saveNote(this.data)
    if (!result.ok) {
      wx.showToast({ title: result.message, icon: 'none' })
      return
    }
    wx.navigateBack()
  },

  remove() {
    if (!this.data.id) {
      wx.navigateBack()
      return
    }
    wx.showModal({
      title: '删除这条记录？',
      success: async (res) => {
        if (!res.confirm) return
        if (this.data.type === 'count') await store.removeCountdown(this.data.id)
        else await store.removeNote(this.data.id)
        wx.navigateBack()
      }
    })
  }
})
