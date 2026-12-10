const store = require('../../utils/store')
const config = require('../../utils/config')

function request(path, method, data, openid) {
  return new Promise((resolve, reject) => {
    const header = { 'content-type': 'application/json' }
    if (openid) header['x-openid'] = openid
    if (config.env && config.service) {
      wx.cloud.callContainer({
        config: { env: config.env },
        path,
        method: method || 'GET',
        data: data || {},
        header: Object.assign({ 'X-WX-SERVICE': config.service }, header),
        success(res) {
          const body = res.data || {}
          if (res.statusCode >= 400 || (body.code && body.code !== 0)) {
            reject(new Error(body.msg || body.message || '请求失败'))
            return
          }
          resolve(body.data != null ? body.data : body)
        },
        fail: reject
      })
      return
    }
    wx.request({
      url: `${config.adminBase}${path}`,
      method: method || 'GET',
      data: data || {},
      header,
      timeout: 10000,
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 400 || (body.code && body.code !== 0)) {
          reject(new Error(body.msg || body.message || '请求失败'))
          return
        }
        resolve(body.data != null ? body.data : body)
      },
      fail: reject
    })
  })
}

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
      await store.ready()
      const data = await request(`/api/public/bend-coupons/${encodeURIComponent(this.couponId)}`, 'GET')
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
