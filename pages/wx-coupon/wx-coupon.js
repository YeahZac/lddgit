const config = require('../../utils/config')
const remote = require('../../utils/remote')
const store = require('../../utils/store')
const authSession = require('../../utils/authSession')

const PRIVACY_URL = `${String(config.adminBase || '').replace(/\/$/, '')}/privacy.html`

function take(res) {
  if (!res) throw new Error('请求失败')
  if (res.ok === false) throw new Error(res.message || res.msg || '请求失败')
  if (res.status === 401) throw new Error(res.message || '请先登录')
  if (res.status === 403 || res.code === 'NEED_PHONE') throw new Error(res.message || '请先授权手机号登录')
  if (res.data != null && res.list == null && res.title == null && res.send_coupon_params == null) {
    return res.data
  }
  return res
}

function parseActivityId(options) {
  const q = options || {}
  if (q.a) return String(q.a)
  if (q.activityId) return String(q.activityId)
  const scene = decodeURIComponent(String(q.scene || ''))
  if (scene.indexOf('a=') === 0) return scene.slice(2).split('&')[0]
  const parts = {}
  scene.split('&').forEach((pair) => {
    const i = pair.indexOf('=')
    if (i > 0) parts[pair.slice(0, i)] = pair.slice(i + 1)
  })
  return parts.a || parts.act || ''
}

Page({
  data: {
    title: '领取优惠券',
    hint: '',
    ymd: '',
    tiers: [],
    focusTier: null,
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
    loggedIn: false,
    needLogin: false,
    privacyAgreed: false,
    showPrivacyPopup: false,
    activityId: '',
    claimStep: 'idle'
  },

  onLoad(options) {
    this._activityId = parseActivityId(options)
    this.setData({ activityId: this._activityId || '' })
    this.initPrivacy()
  },

  onShow() {
    this.reload()
  },

  initPrivacy() {
    try {
      if (typeof wx.getPrivacySetting === 'function') {
        wx.getPrivacySetting({
          success: (res) => {
            this.setData({ privacyAgreed: !!(res && !res.needAuthorization) })
          },
          fail: () => this.setData({ privacyAgreed: false })
        })
        return
      }
    } catch (_) {}
    this.setData({ privacyAgreed: false })
  },

  onTapPhone() {
    if (this.data.busy) return
    this.setData({ showPrivacyPopup: true })
  },

  onDisagreePrivacy() {
    this.setData({ showPrivacyPopup: false })
    wx.showToast({ title: '需同意隐私指引后才能登录', icon: 'none' })
  },

  onAgreePrivacy() {
    this.setData({
      showPrivacyPopup: false,
      privacyAgreed: true
    })
    wx.showToast({ title: '请再点「授权手机号」选号', icon: 'none' })
  },

  openPrivacyDoc() {
    if (typeof wx.openPrivacyContract === 'function') {
      wx.openPrivacyContract({
        fail: () => this.openCloudPrivacy()
      })
      return
    }
    this.openCloudPrivacy()
  },

  openCloudPrivacy() {
    if (!PRIVACY_URL || PRIVACY_URL.indexOf('http') !== 0) {
      wx.showToast({ title: '隐私指引暂不可用', icon: 'none' })
      return
    }
    wx.navigateTo({
      url: `/pages/article/article?url=${encodeURIComponent(PRIVACY_URL)}`,
      fail: () => wx.showToast({ title: '无法打开隐私指引', icon: 'none' })
    })
  },

  onCancelLogin() {
    this.setData({ showPrivacyPopup: false })
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
  },

  noop() {},

  async ensureUserLogin() {
    await store.ready()
    // 领券必须手机号登录；仅有静默 openid/token 不够
    if (authSession.isPhoneAuthed()) {
      this.setData({ loggedIn: true, needLogin: false })
      return true
    }
    const st = await authSession.refreshPhoneAuth()
    if (st && st.ok) {
      this.setData({ loggedIn: true, needLogin: false })
      return true
    }
    this.setData({ loggedIn: false, needLogin: true })
    return false
  },

  async onGetPhoneNumber(e) {
    if (this.data.busy) return
    const detail = (e && e.detail) || {}
    const errMsg = String(detail.errMsg || '')
    if (errMsg && errMsg.indexOf('ok') < 0) {
      let tip = '请在微信弹窗里选择手机号'
      if (/deny|cancel|拒绝|取消|user deny/i.test(errMsg)) {
        tip = '你取消了授权，请再点「微信授权手机号」并选号'
      } else if (/privacy permission|privacy authorize|1400001/i.test(errMsg)) {
        this.setData({
          privacyAgreed: false,
          showPrivacyPopup: true
        })
        tip = '请先同意隐私保护指引'
      } else if (/fail/i.test(errMsg)) {
        tip = '未能完成授权，请用真机再试'
      }
      wx.showToast({ title: tip, icon: 'none', duration: 2800 })
      return
    }
    const phoneCode = detail.code || ''
    if (!phoneCode) {
      wx.showToast({
        title: '未拿到授权码。请用真机，并确认已开通手机号快速验证',
        icon: 'none',
        duration: 2800
      })
      return
    }
    this.setData({ busy: true })
    try {
      const login = await remote.loginWithPhone(phoneCode)
      if (!login || !login.ok) {
        wx.showToast({ title: (login && login.message) || '手机号登录失败', icon: 'none' })
        this.setData({ needLogin: true, loggedIn: false })
        return
      }
      authSession.syncFromProfile(
        (login.profile && login.profile) || { phone: login.phone, hasPhone: !!login.phone }
      )
      this.setData({ loggedIn: true, needLogin: false })
      wx.showToast({ title: '登录成功', icon: 'success' })
      await this.reload()
    } finally {
      this.setData({ busy: false })
    }
  },

  async reload() {
    try {
      const ok = await this.ensureUserLogin()
      if (!ok) {
        this.setData({
          title: '领取优惠券',
          hint: '授权手机号登录后才能领取微信支付优惠券',
          open: false,
          canShowPlugin: false,
          tiers: [],
          focusTier: null,
          closedReason: '请先授权手机号登录',
          needLogin: true,
          loggedIn: false
        })
        return
      }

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

      const activityId = this._activityId || ''
      let tiers = offer.tiers || []
      let focusTier = null
      if (activityId) {
        focusTier = tiers.find((t) => t.id === activityId) || null
        if (focusTier) tiers = [focusTier]
      }

      const drawable = tiers.filter((t) => t.canDraw)
      const closedReason =
        !tiers.length
          ? offer.hint || '暂无可领活动，请确认已从正确渠道进入'
          : drawable.length
            ? ''
            : (tiers.find((t) => t.reason) || {}).reason || '暂不可领'

      this.setData({
        title: focusTier
          ? focusTier.displayTitle || focusTier.name || '领取优惠券'
          : offer.title || '领取优惠券',
        hint: offer.hint || '',
        ymd: offer.ymd || '',
        tiers,
        focusTier,
        open: !!offer.open && drawable.length > 0,
        pluginReady: !!offer.pluginReady,
        payHint: offer.payHint || '',
        canShowPlugin: !!(offer.open && offer.pluginReady && drawable.length),
        readyToSend: false,
        send_coupon_params: [],
        sign: '',
        send_coupon_merchant: '',
        pickedFace: '',
        outRequestNo: '',
        closedReason,
        mine,
        claimStep: 'idle',
        activityId
      })
    } catch (err) {
      const msg = (err && err.message) || '加载失败'
      if (/登录|身份|401/.test(msg)) {
        this.setData({ needLogin: true, loggedIn: false, closedReason: '请先登录后再领取' })
      }
      wx.showToast({ title: msg, icon: 'none' })
    }
  },

  onSoldOutTap() {
    wx.showToast({ title: '明天再来', icon: 'none' })
  },

  onTierClaim(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const soldOut = ds.soldout === true || ds.soldout === 'true' || ds.soldout === 1 || ds.soldout === '1'
    const canDraw = ds.candraw === true || ds.candraw === 'true' || ds.candraw === 1 || ds.candraw === '1'
    if (soldOut) {
      this.onSoldOutTap()
      return
    }
    if (!canDraw) {
      const tier = (this.data.tiers || []).find((row) => row.id === ds.id)
      wx.showToast({ title: (tier && tier.reason) || '暂不可领', icon: 'none' })
      return
    }
    if (!this.data.canShowPlugin) {
      wx.showToast({ title: this.data.payHint || '发券能力暂未就绪', icon: 'none' })
      return
    }
    this.prepare(event)
  },

  async prepare(event) {
    if (this.data.busy) return
    const fromTier = event && event.currentTarget && event.currentTarget.dataset
    if (fromTier && (fromTier.soldout === true || fromTier.soldout === 'true')) {
      this.onSoldOutTap()
      return
    }
    const activityId =
      (fromTier && fromTier.id) || this._activityId || (this.data.focusTier && this.data.focusTier.id) || ''

    this.setData({ busy: true })
    try {
      const ok = await this.ensureUserLogin()
      if (!ok) {
        wx.showToast({ title: '请先登录后再领取', icon: 'none' })
        return
      }
      const payload = { scene: activityId ? 'qr' : 'today' }
      if (activityId) payload.activityId = activityId
      const data = take(await remote.invoke('/api/wx-coupons/prepare', 'POST', payload))
      if (!data.ok) {
        wx.showToast({ title: data.message || '暂不可领', icon: 'none' })
        await this.reload()
        return
      }
      this.setData({
        readyToSend: true,
        claimStep: 'ready',
        send_coupon_params: data.send_coupon_params || [],
        sign: data.sign || '',
        send_coupon_merchant: data.send_coupon_merchant || '',
        pickedFace: (data.activity && data.activity.faceYuan) || '',
        outRequestNo: data.outRequestNo || ''
      })
      wx.showToast({ title: data.message || '请点击领取', icon: 'none' })
    } catch (err) {
      const msg = (err && err.message) || '领取失败'
      if (/登录|身份|401/.test(msg)) this.setData({ needLogin: true, loggedIn: false })
      wx.showToast({ title: msg, icon: 'none' })
    } finally {
      this.setData({ busy: false })
    }
  },

  async onSendCoupon(event) {
    const detail = (event && event.detail) || {}
    const results = [].concat(detail.send_coupon_result || [])
    const pluginOk = results.some((item) => String(item.code || '').toUpperCase() === 'SUCCESS')
    let serverOk = false
    let serverMsg = ''
    try {
      const conf = await remote.invoke('/api/wx-coupons/confirm', 'POST', {
        outRequestNo: this.data.outRequestNo,
        detail,
        send_coupon_result: results
      })
      serverOk = !!(conf && conf.ok !== false && (conf.updated == null || conf.updated > 0 || (conf.data && conf.data.updated > 0)))
      if (conf && conf.ok === false) serverMsg = conf.message || '领取确认失败'
      const updated = conf && (conf.updated != null ? conf.updated : conf.data && conf.data.updated)
      if (updated != null) serverOk = Number(updated) > 0 || pluginOk
    } catch (err) {
      serverMsg = (err && err.message) || '领取确认失败，请稍后在「我领到的」中查看'
    }
    const ok = pluginOk && (serverOk || !serverMsg)
    wx.showToast({
      title: ok ? '领取成功' : serverMsg || detail.msg || '领取未完成，请重试',
      icon: 'none'
    })
    this.setData({ readyToSend: false, claimStep: 'idle' })
    this.reload()
  },

  onUserConfirm() {
    wx.showToast({ title: '请扫档口收款码付款；订单金额须满门槛，每笔仅用1张券', icon: 'none' })
  }
})
