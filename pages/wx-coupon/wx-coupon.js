const remote = require('../../utils/remote')
const location = require('../../utils/location')

function take(res) {
  if (!res) throw new Error('请求失败')
  if (res.ok === false) throw new Error(res.message || res.msg || '请求失败')
  // invoke：有 ok 字段的用户接口会原样展开；否则在 data 里
  if (res.data != null && (res.list == null && res.title == null && res.send_coupon_params == null)) {
    return res.data
  }
  return res
}

Page({
  data: {
    title: '领取今日券',
    hint: '',
    ymd: '',
    tiers: [],
    open: false,
    pluginReady: false,
    payHint: '',
    canShowPlugin: false,
    readyToSend: false,
    send_coupon_params: [],
    sign: '',
    send_coupon_merchant: '',
    pickedFace: '',
    outRequestNo: '',
    closedReason: '',
    mine: [],
    busy: false,
    regionAllowed: false
  },

  onShow() {
    this.reload()
  },

  async reload() {
    try {
      // 测试期：关闭地域限制
      // const geo = await location.resolveCity()
      // if (!geo.allowed) { ... }
      const offer = take(await remote.invoke('/api/wx-coupons/today', 'GET'))
      let mine = []
      try {
        const mineBody = take(await remote.invoke('/api/wx-coupons/mine', 'GET'))
        mine = (mineBody.list || []).map((item) =>
          Object.assign({}, item, {
            receiveText: item.receiveTime ? new Date(item.receiveTime).toLocaleString() : ''
          })
        )
      } catch (_) {}
      const closedReason =
        offer.tiers && offer.tiers.length
          ? (offer.tiers.find((t) => t.reason) || {}).reason || ''
          : '请先在后台配置批次映射'
      this.setData({
        title: offer.title || '领取今日券',
        hint: offer.hint || '',
        ymd: offer.ymd || '',
        tiers: offer.tiers || [],
        open: !!offer.open,
        pluginReady: !!offer.pluginReady,
        payHint: offer.payHint || '',
        canShowPlugin: !!(offer.open && offer.pluginReady),
        readyToSend: false,
        send_coupon_params: [],
        sign: '',
        send_coupon_merchant: '',
        pickedFace: '',
        outRequestNo: '',
        closedReason,
        mine,
        regionAllowed: true
      })
    } catch (err) {
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
    }
  },

  async prepare() {
    if (this.data.busy) return
    // 测试期：关闭地域限制
    this.setData({ busy: true })
    try {
      const data = take(await remote.invoke('/api/wx-coupons/prepare', 'POST', { scene: 'today' }))
      if (!data.ok) {
        wx.showToast({ title: data.message || '暂不可领', icon: 'none' })
        await this.reload()
        return
      }
      this.setData({
        readyToSend: true,
        send_coupon_params: data.send_coupon_params || [],
        sign: data.sign || '',
        send_coupon_merchant: data.send_coupon_merchant || '',
        pickedFace: (data.activity && data.activity.faceYuan) || '',
        outRequestNo: data.outRequestNo || ''
      })
      wx.showToast({ title: data.message || '已抽中', icon: 'none' })
    } catch (err) {
      wx.showToast({ title: err.message || '抽档失败', icon: 'none' })
    } finally {
      this.setData({ busy: false })
    }
  },

  async onSendCoupon(event) {
    const detail = (event && event.detail) || {}
    const results = [].concat(detail.send_coupon_result || [])
    try {
      await remote.invoke('/api/wx-coupons/confirm', 'POST', {
        outRequestNo: this.data.outRequestNo,
        detail,
        send_coupon_result: results
      })
    } catch (_) {}
    const ok = results.some((item) => String(item.code || '').toUpperCase() === 'SUCCESS')
    wx.showToast({
      title: ok ? '领取成功' : detail.msg || '请查看领券结果',
      icon: 'none'
    })
    this.setData({ readyToSend: false })
    this.reload()
  },

  onUserConfirm() {
    wx.showToast({ title: '请扫档口收款码付款；订单金额须满门槛，每笔仅用1张券', icon: 'none' })
  }
})
