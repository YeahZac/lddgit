const remote = require('../../utils/remote')

function take(res) {
  if (!res) throw new Error('请求失败')
  if (res.ok === false) throw new Error(res.message || res.msg || '请求失败')
  if (res.data != null && res.list == null) return res.data
  return res
}

Page({
  data: {
    tip: '本券仅可在以下指定商户付款时自动抵扣',
    list: [],
    loading: true
  },

  onLoad(query) {
    this._activityId = String((query && (query.a || query.activityId)) || '').trim()
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const qs = this._activityId
        ? `?activityId=${encodeURIComponent(this._activityId)}`
        : ''
      const body = take(await remote.invoke(`/api/wx-coupons/available-merchants${qs}`, 'GET'))
      this.setData({
        tip: body.tip || this.data.tip,
        list: body.list || [],
        loading: false
      })
      if (body.title) wx.setNavigationBarTitle({ title: body.title })
    } catch (err) {
      this.setData({ loading: false, list: [] })
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
    }
  }
})
