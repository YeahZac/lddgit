const store = require('../../utils/store')
const media = require('../../utils/media')

Page({
  data: { nickName: '', signature: '', phone: '', avatar: '' },

  onLoad() {
    this.setData(store.read().profile)
  },

  onInput(event) {
    this.setData({ [event.currentTarget.dataset.key]: event.detail.value })
  },

  async changeAvatar() {
    try {
      const avatar = await media.chooseImage()
      this.setData({ avatar })
    } catch (err) {
      /* 取消 */
    }
  },

  save() {
    const nickName = (this.data.nickName || '').trim()
    if (!nickName) {
      wx.showToast({ title: '请填写名字', icon: 'none' })
      return
    }
    if (this.data.phone && !/^1\d{10}$/.test(this.data.phone)) {
      wx.showToast({ title: '手机号是 11 位', icon: 'none' })
      return
    }
    store.updateProfile({
      nickName,
      signature: (this.data.signature || '').trim(),
      phone: this.data.phone,
      avatar: this.data.avatar
    })
    wx.navigateBack()
  }
})
