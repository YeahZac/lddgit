const config = require('../../utils/config')
const remote = require('../../utils/remote')

function leaveEmpty(message) {
  wx.showToast({ title: message || '文章未配置', icon: 'none' })
  setTimeout(() => {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/home/home' })
    })
  }, 400)
}

Page({
  data: {
    src: '',
    message: ''
  },

  async onLoad(query) {
    const external = query.url ? decodeURIComponent(query.url) : ''
    if (external && /^https?:\/\//i.test(external)) {
      this.setData({ src: external })
      return
    }
    const id = String(query.id || '').trim()
    if (!id) {
      this.setData({ message: '缺少文章' })
      leaveEmpty('文章未配置')
      return
    }
    const base = String(config.adminBase || '').replace(/\/$/, '')
    if (!base) {
      this.setData({ message: '未配置后台地址' })
      leaveEmpty('文章未配置')
      return
    }
    try {
      const res = await remote.invoke(`/api/articles/${encodeURIComponent(id)}`, 'GET')
      const article = res && (res.data || res.article || null)
      const ok = !!(res && res.ok !== false && article && (article.id || article.title || article.externalUrl || article.bodyHtml))
      if (!ok) throw new Error((res && res.message) || '文章不存在')
      // 未发布/无正文且无外链：视为未配置，不展示空白页
      const hasBody = !!(String(article.bodyHtml || '').trim() || String(article.externalUrl || '').trim())
      if (article.status === 'off' || !hasBody) throw new Error('文章未发布')
      if (article.externalUrl) {
        this.setData({ src: article.externalUrl })
        wx.setNavigationBarTitle({ title: article.title || '文章' })
        return
      }
      this.setData({ src: `${base}/article/${encodeURIComponent(id)}` })
      wx.setNavigationBarTitle({ title: article.title || '文章' })
    } catch (err) {
      this.setData({ message: (err && err.message) || '加载失败' })
      leaveEmpty((err && err.message) || '文章未配置')
    }
  }
})
