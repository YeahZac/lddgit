const store = require('../../utils/store')
const authSession = require('../../utils/authSession')

Page({
  data: {
    goods: null,
    coupons: [],
    couponId: '',
    pay: 0,
    off: 0,
    points: 0,
    address: { name: '', phone: '', detail: '' },
    phoneAuthed: false
  },

  onLoad(query) {
    this.id = query.id
  },

  async onShow() {
    const redirect = `/pages/goods/goods?id=${encodeURIComponent(this.id || '')}`
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后兑换商品',
      redirect
    })
    if (!ok) {
      this.setData({ phoneAuthed: false })
      return
    }
    await store.ready()
    const data = store.read()
    const goods = store.goodsView('').find((item) => item.id === this.id)
    if (!goods) return
    const coupons = store.usableCoupons(data, goods).map((item) => Object.assign({ checked: false }, item))
    const address = data.address || { name: data.profile.nickName === '乐多多用户' ? '' : data.profile.nickName, phone: data.profile.phone || '', detail: '' }
    this.setData({
      goods,
      coupons,
      points: data.points,
      address,
      couponId: '',
      pay: goods.points,
      off: 0,
      phoneAuthed: true
    })
  },

  pickCoupon(event) {
    const couponId = event.currentTarget.dataset.id
    const next = this.data.couponId === couponId ? '' : couponId
    const priced = store.quote(this.id, next)
    const coupons = this.data.coupons.map((item) => Object.assign({}, item, { checked: item.id === next }))
    this.setData({ couponId: next, coupons, pay: priced.pay, off: priced.off })
  },

  onInput(event) {
    const address = Object.assign({}, this.data.address, { [event.currentTarget.dataset.key]: event.detail.value })
    this.setData({ address })
  },

  async submit() {
    const redirect = `/pages/goods/goods?id=${encodeURIComponent(this.id || '')}`
    const ok = await authSession.ensureAuthed({
      tip: '授权手机号后兑换商品',
      redirect
    })
    if (!ok) return
    const result = await store.exchange({
      goodsId: this.id,
      couponId: this.data.couponId,
      address: this.data.address
    })
    if (!result.ok) {
      if (/手机号|登录|NEED_PHONE|403/.test(String(result.message || ''))) {
        authSession.openPhoneLogin({ tip: '授权手机号后兑换商品', redirect })
        return
      }
      wx.showToast({ title: result.message, icon: 'none' })
      return
    }
    wx.redirectTo({ url: '/pages/orders/orders' })
  }
})
