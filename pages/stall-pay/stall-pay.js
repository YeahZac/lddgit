const remote = require('../../utils/remote')
const store = require('../../utils/store')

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

function normalizeAmount(raw) {
  let s = String(raw || '')
  if (!s) return ''
  s = s.replace(/[^\d.]/g, '')
  const firstDot = s.indexOf('.')
  if (firstDot >= 0) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '')
  }
  if (s.startsWith('.')) s = `0${s}`
  if (/^0\d/.test(s)) s = s.replace(/^0+/, '') || '0'
  const parts = s.split('.')
  if (parts[1] != null) s = `${parts[0]}.${parts[1].slice(0, 2)}`
  if (s.length > 10) s = s.slice(0, 10)
  return s
}

function canPayAmount(amount) {
  const n = Number(amount)
  return Number.isFinite(n) && n >= 0.01 && n <= 5000
}

function pickDiscountText(mineList, fallbackHint) {
  const list = Array.isArray(mineList) ? mineList : []
  const now = Date.now()
  const usable = list
    .filter((item) => {
      const exp = Number(item.expireTime) || 0
      if (exp > 0 && exp < now) return false
      return Number(item.faceYuan) > 0
    })
    .sort((a, b) => Number(b.faceYuan || 0) - Number(a.faceYuan || 0))
  const best = usable[0]
  if (best) {
    const face = Number(best.faceYuan)
    const name = String(best.name || '现金立减券').replace(/\s+/g, '') || '现金立减券'
    return `${name}${face}元优惠${face}元`
  }
  return String(fallbackHint || '').trim()
}

Page({
  data: {
    stallMchid: '',
    payeeName: '商家',
    stallName: '',
    regionText: '',
    avatarUrl: '',
    discountText: '',
    discountHint: '',
    amount: '',
    note: '',
    noteEditing: false,
    canPay: false,
    busy: false,
    loadError: '',
    caretOn: true
  },

  onLoad(options) {
    const stallMchid = parseStallMchid(options)
    this.setData({ stallMchid })
    if (!stallMchid) {
      this.setData({ loadError: '无效的收款码，请联系档口重新打印' })
      return
    }
    this.loadInfo(stallMchid)
    this._caretTimer = setInterval(() => {
      this.setData({ caretOn: !this.data.caretOn })
    }, 500)
  },

  onUnload() {
    if (this._caretTimer) clearInterval(this._caretTimer)
  },

  async bindStallChannel(info) {
    const organizationId = Number(info && info.organizationId) || 0
    const organizationName = String((info && info.organizationName) || '').trim()
    if (!organizationId && !organizationName) return
    store.rememberPendingChannel({ organizationId, organizationName, channel: organizationName })
    try {
      await store.ready()
      await remote.ensureLogin()
      await store.bindChannel({
        organizationId,
        organizationName,
        channel: organizationName
      })
      await store.flushPendingChannel()
    } catch (_) {
      /* 登录后再由 flushPendingChannel 补绑 */
    }
  },

  async loadInfo(stallMchid) {
    try {
      const data = take(await remote.invoke(`/api/public/stall-pay?mchid=${encodeURIComponent(stallMchid)}`, 'GET'))
      const payeeName = String(data.payeeName || data.name || data.stallName || '商家').trim() || '商家'
      const discountHint = String(data.discountHint || '').trim()
      this._stallChannel = {
        organizationId: Number(data.organizationId) || 0,
        organizationName: String(data.organizationName || '').trim()
      }
      this.setData({
        payeeName,
        stallName: data.stallName || '',
        regionText: data.regionText || '',
        avatarUrl: data.logo || '',
        discountHint,
        discountText: discountHint,
        loadError: data.payReady === false ? '收款能力未就绪，请稍后再试' : ''
      })
      wx.setNavigationBarTitle({ title: '付款' })
      this.bindStallChannel(this._stallChannel)
      this.refreshMineDiscount(discountHint)
    } catch (err) {
      this.setData({ loadError: (err && err.message) || '加载档口信息失败' })
    }
  },

  async refreshMineDiscount(fallbackHint) {
    try {
      const login = await remote.ensureLogin()
      if (!login || !login.ok) return
      if (this._stallChannel) await this.bindStallChannel(this._stallChannel)
      const mine = take(await remote.invoke('/api/wx-coupons/mine', 'GET'))
      const text = pickDiscountText(mine.list || mine, fallbackHint || this.data.discountHint)
      if (text) this.setData({ discountText: text })
    } catch (_) {
      /* 未登录则保留公开优惠提示 */
    }
  },

  setAmount(next) {
    const amount = normalizeAmount(next)
    this.setData({
      amount,
      canPay: canPayAmount(amount),
      caretOn: true
    })
  },

  onKey(e) {
    if (this.data.busy) return
    const key = String((e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key) || '')
    if (!key) return
    const cur = this.data.amount || ''
    if (key === '.') {
      if (cur.indexOf('.') >= 0) return
      this.setAmount(cur ? `${cur}.` : '0.')
      return
    }
    if (cur.indexOf('.') >= 0) {
      const dec = cur.split('.')[1] || ''
      if (dec.length >= 2) return
    }
    this.setAmount(cur + key)
  },

  onDelete() {
    if (this.data.busy) return
    const cur = this.data.amount || ''
    if (!cur) return
    this.setAmount(cur.slice(0, -1))
  },

  onToggleNote() {
    this.setData({ noteEditing: true })
  },

  onNoteInput(e) {
    this.setData({ note: String((e.detail && e.detail.value) || '').slice(0, 40) })
  },

  onNoteBlur() {
    this.setData({ noteEditing: false })
  },

  onDiscountTap() {
    wx.navigateTo({ url: '/pages/wx-coupon/wx-coupon' })
  },

  async onPay() {
    if (this.data.busy || !this.data.canPay) return
    if (!canPayAmount(this.data.amount)) {
      wx.showToast({ title: '请输入有效金额', icon: 'none' })
      return
    }
    this.setData({ busy: true })
    try {
      const login = await remote.ensureLogin()
      if (!login || !login.ok) {
        throw new Error((login && login.message) || '登录失败，请重试')
      }
      const payload = {
        stallMchid: this.data.stallMchid,
        amountYuan: Number(this.data.amount)
      }
      if (this.data.note) payload.note = this.data.note
      const data = take(await remote.invoke('/api/pay/jsapi', 'POST', payload))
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
      this.setAmount('')
      this.setData({ note: '' })
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '支付失败', icon: 'none' })
    } finally {
      this.setData({ busy: false })
    }
  }
})
