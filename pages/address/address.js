const store = require('../../utils/store')

Page({
  data: { name: '', phone: '', detail: '' },
  async onLoad() {
    await store.ready()
    const address = store.read().address || {}
    this.setData({
      name: address.name || '',
      phone: address.phone || '',
      detail: address.detail || ''
    })
  },
  onInput(event) {
    this.setData({ [event.currentTarget.dataset.key]: event.detail.value })
  },
  async save() {
    if (!this.data.name || !/^1\d{10}$/.test(this.data.phone) || !this.data.detail) {
      wx.showToast({ title: '请填写姓名、11 位手机号和地址', icon: 'none' })
      return
    }
    const result = await store.saveAddress({ name: this.data.name, phone: this.data.phone, detail: this.data.detail })
    if (result && result.ok === false) {
      wx.showToast({ title: result.message, icon: 'none' })
      return
    }
    wx.navigateBack()
  }
})
