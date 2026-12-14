const config = require('../../utils/config')

Page({
  data: {
    cloudUrl: `${String(config.adminBase || '').replace(/\/$/, '')}/privacy.html`
  },

  openCloud() {
    const url = this.data.cloudUrl
    if (!url) return
    wx.navigateTo({
      url: `/pages/article/article?url=${encodeURIComponent(url)}`,
      fail: () => {
        wx.setClipboardData({
          data: url,
          success: () => wx.showToast({ title: '链接已复制', icon: 'none' })
        })
      }
    })
  }
})
