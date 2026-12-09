const catalog = require('../../utils/catalog')
const store = require('../../utils/store')
const media = require('../../utils/media')

Page({
  data: { moods: catalog.MOODS, mood: 'calm', text: '', image: '' },

  pick(event) {
    this.setData({ mood: event.currentTarget.dataset.id })
  },

  onText(event) {
    this.setData({ text: event.detail.value })
  },

  async addImage() {
    try {
      const image = await media.chooseImage()
      this.setData({ image })
    } catch (err) {
      /* 取消 */
    }
  },

  async save() {
    const result = await store.savePost(this.data)
    if (!result.ok) {
      wx.showToast({ title: result.message, icon: 'none' })
      return
    }
    wx.navigateBack()
  }
})
