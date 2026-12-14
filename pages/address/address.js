const store = require('../../utils/store')
const authSession = require('../../utils/authSession')

Page({
  data: { name: '', phone: '', detail: '', ready: false },
  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后管理收货地址',
      redirect: '/pages/address/address'
    })
    if (!ok) {
      this.setData({ ready: false })
      return
    }
    await store.ready()
    const address = store.read().address || {}
    this.setData({
      ready: true,
      name: address.name || '',
      phone: address.phone || '',
      detail: address.detail || ''
    })
  },
  onInput(event) {
    this.setData({ [event.currentTarget.dataset.key]: event.detail.value })
  },
  async save() {
    if (!this.data.ready) return
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后保存地址' })
    if (!ok) return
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
