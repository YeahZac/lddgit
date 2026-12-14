const catalog = require('../../utils/catalog')
const store = require('../../utils/store')
const media = require('../../utils/media')
const remote = require('../../utils/lddRemote')
const authSession = require('../../utils/authSession')

Page({
  data: { moods: catalog.moodList(), mood: 'calm', text: '', image: '' },

  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后发布心情',
      redirect: '/pages/mood-edit/mood-edit'
    })
    if (!ok) return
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
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后发布心情' })
    if (!ok) return
    const result = await store.savePost(this.data)
    if (!result.ok) {
      wx.showToast({ title: result.message, icon: 'none' })
      return
    }
    wx.navigateBack()
  }
})
