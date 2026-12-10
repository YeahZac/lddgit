const config = require('../../utils/config')
const remote = require('../../utils/remote')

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
      return
    }
    const base = String(config.adminBase || '').replace(/\/$/, '')
    if (!base) {
      this.setData({ message: '未配置后台地址' })
      return
    }
    try {
      const res = await remote.invoke(`/api/articles/${encodeURIComponent(id)}`, 'GET')
      if (!res.ok || !res.data) throw new Error(res.message || '文章不存在')
      if (res.data.externalUrl) {
        this.setData({ src: res.data.externalUrl })
        return
      }
      this.setData({ src: `${base}/article/${encodeURIComponent(id)}` })
    } catch (err) {
      this.setData({ message: (err && err.message) || '加载失败' })
    }
  }
})
