/** 旧链接兼容：连续签到已并入首页一级界面，不再单独落地页 */
Page({
  onShow() {
    wx.switchTab({ url: '/pages/home/home' })
  }
})
