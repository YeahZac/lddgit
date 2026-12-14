/** 兼容旧入口：可领券统一进入微信现金券页 */
Page({
  onLoad(options) {
    const a = (options && (options.a || options.activityId)) || ''
    const url = a
      ? `/pages/wx-coupon/wx-coupon?a=${encodeURIComponent(a)}`
      : '/pages/wx-coupon/wx-coupon'
    wx.redirectTo({ url })
  }
})
