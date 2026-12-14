const store = require('../../utils/store')
const remote = require('../../utils/remote')
const authSession = require('../../utils/authSession')

function parseScene(scene) {
  const raw = decodeURIComponent(String(scene || '').trim())
  if (!raw) return {}
  if (raw.indexOf('q=') === 0) return { couponId: raw.slice(2) }
  if (raw.indexOf('o=') === 0) return { orgCode: raw.slice(2) }
  const parts = {}
  raw.split('&').forEach((pair) => {
    const idx = pair.indexOf('=')
    if (idx < 0) return
    parts[pair.slice(0, idx)] = pair.slice(idx + 1)
  })
  return {
    couponId: parts.q || parts.id || '',
    orgCode: parts.o || parts.org || ''
  }
}

Page({
  data: {
    coupon: null,
    tip: '',
    busy: false,
    owned: false
  },

  async onLoad(query) {
    const fromScene = parseScene(query.scene)
    const id = query.id || fromScene.couponId || ''
    this.couponId = id
    await store.ready()
    if (fromScene.orgCode) {
      try {
        await store.bindChannel({ code: fromScene.orgCode })
      } catch (_) {}
    }
    if (!id) {
      this.setData({ tip: '缺少优惠券编号' })
      return
    }
    await this.load()
  },

  async load() {
    try {
      const res = await remote.invoke(`/api/public/bend-coupons/${encodeURIComponent(this.couponId)}`, 'GET')
      if (!res.ok) throw new Error(res.message || '加载失败')
      const data = res.data || {}
      const coupon = data.coupon || data
      const mine = (store.read().bendCoupons || []).find((item) => item.couponId === coupon.id && !item.used && item.expireAt > Date.now())
      this.setData({
        coupon,
        owned: !!mine,
        tip: mine ? '这张券已在卡包' : ''
      })
    } catch (err) {
      this.setData({ coupon: null, tip: err.message || '加载失败' })
    }
  },

  async claim() {
    if (this.data.busy || this.data.owned || !this.data.coupon) return
    const ok = await authSession.ensureAuthed({
      tip: '授权手机号后领取优惠券',
      redirect: `/pages/coupon-detail/coupon-detail?id=${encodeURIComponent(this.couponId || '')}`
    })
    if (!ok) return
    this.setData({ busy: true, tip: '' })
    try {
      const result = await store.claimBendCoupon(this.data.coupon.id)
      this.setData({
        busy: false,
        owned: !!(result && result.ok),
        tip: (result && result.message) || ''
      })
      wx.showToast({ title: (result && result.message) || '完成', icon: 'none' })
      this.load()
    } catch (err) {
      this.setData({ busy: false, tip: err.message || '领取失败' })
      wx.showToast({ title: err.message || '领取失败', icon: 'none' })
    }
  }
})
