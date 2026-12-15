const remote = require('../../utils/remote')

function take(res) {
  if (!res) throw new Error('请求失败')
  if (res.ok === false) throw new Error(res.message || res.msg || '请求失败')
  if (res.status === 401) throw new Error(res.message || '请先登录')
  if (res.data != null) return res.data
  return res
}

function parseStallMchid(options) {
  const q = options || {}
  if (q.m) return String(q.m)
  if (q.mchid) return String(q.mchid)
  const scene = decodeURIComponent(String(q.scene || ''))
  if (scene.indexOf('m=') === 0) return scene.slice(2).split('&')[0]
  const parts = {}
  scene.split('&').forEach((pair) => {
    const i = pair.indexOf('=')
    if (i > 0) parts[pair.slice(0, i)] = pair.slice(i + 1)
  })
  return parts.m || parts.mchid || ''
}

Page({
  data: {
    stallMchid: '',
    displayName: '',
    payMchid: '',
    hint: '',
    amount: '',
    canPay: false,
    busy: false,
    loadError: '',
    focusAmount: true
  },

  onLoad(options) {
    const stallMchid = parseStallMchid(options)
    this.setData({ stallMchid })
    if (!stallMchid) {
      this.setData({ loadError: '无效的收款码，请联系档口重新打印' })
      return
    }
    this.loadInfo(stallMchid)
  },

  async loadInfo(stallMchid) {
    try {
      const data = take(await remote.invoke(`/api/public/stall-pay?mchid=${encodeURIComponent(stallMchid)}`, 'GET'))
      const name = data.stallName ? `${data.name} · ${data.stallName}` : data.name
      this.setData({
        displayName: name || '档口收款',
        payMchid: data.payMchid || '',
        hint: data.hint || '',
        loadError: data.payReady === false ? '收款能力未就绪，请稍后再试' : ''
      })
    } catch (err) {
      this.setData({ loadError: (err && err.message) || '加载档口信息失败' })
    }
  },

  onAmountInput(e) {
    const amount = String((e.detail && e.detail.value) || '')
    const n = Number(amount)
    this.setData({
      amount,
      canPay: Number.isFinite(n) && n >= 0.01
    })
  },

  async onPay() {
    if (this.data.busy || !this.data.canPay) return
    const amountYuan = Number(this.data.amount)
    if (!Number.isFinite(amountYuan) || amountYuan < 0.01) {
      wx.showToast({ title: '请输入有效金额', icon: 'none' })
      return
    }
    this.setData({ busy: true })
    try {
      const login = await remote.ensureLogin()
      if (!login || !login.ok) {
        throw new Error((login && login.message) || '登录失败，请重试')
      }
      const data = take(
        await remote.invoke('/api/pay/jsapi', 'POST', {
          stallMchid: this.data.stallMchid,
          amountYuan
        })
      )
      const payment = data.payment || {}
      await new Promise((resolve, reject) => {
        wx.requestPayment({
          timeStamp: payment.timeStamp,
          nonceStr: payment.nonceStr,
          package: payment.package,
          signType: payment.signType || 'RSA',
          paySign: payment.paySign,
          success: resolve,
          fail: (err) => {
            const msg = (err && (err.errMsg || err.message)) || '支付未完成'
            if (/cancel/i.test(msg)) reject(new Error('已取消支付'))
            else reject(new Error(msg))
          }
        })
      })
      wx.showToast({ title: '支付成功', icon: 'success' })
      this.setData({ amount: '', canPay: false })
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '支付失败', icon: 'none' })
    } finally {
      this.setData({ busy: false })
    }
  }
})
