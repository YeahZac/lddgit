const catalog = require('../../utils/catalog')
const store = require('../../utils/store')
const media = require('../../utils/media')
const remote = require('../../utils/lddRemote')

Page({
  data: { moods: catalog.moodList(), mood: 'calm', text: '', image: '' },

  async onShow() {
    await remote.pull()
    const moods = catalog.moodList()
    const mood = moods.some((item) => item.id === this.data.mood) ? this.data.mood : (moods[0] && moods[0].id)
    this.setData({ moods, mood })
  },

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
