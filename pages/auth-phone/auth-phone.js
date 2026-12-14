const remote = require('../../utils/remote')
const authSession = require('../../utils/authSession')

Page({
  data: {
    tip: '授权手机号后可领取优惠券、签到与兑换',
    busy: false,
    privacyAgreed: false,
    showPrivacyPopup: false
  },

  onLoad(options) {
    const tip = options && options.tip ? decodeURIComponent(options.tip) : ''
    this._redirect = options && options.redirect ? decodeURIComponent(options.redirect) : ''
    if (tip) this.setData({ tip })
    this.initPrivacy()
    this.precheck()
  },

  async precheck() {
    const st = await authSession.refreshPhoneAuth()
    if (st.ok) this.finishOk()
  },

  initPrivacy() {
    try {
      if (typeof wx.getPrivacySetting === 'function') {
        wx.getPrivacySetting({
          success: (res) => {
            const need = !!(res && res.needAuthorization)
            this.setData({ privacyAgreed: !need, showPrivacyPopup: need })
          },
          fail: () => this.setData({ privacyAgreed: false, showPrivacyPopup: true })
        })
        return
      }
    } catch (_) {}
    this.setData({ privacyAgreed: false, showPrivacyPopup: true })
  },

  openPrivacyContract() {
    if (typeof wx.openPrivacyContract === 'function') {
      wx.openPrivacyContract({
        fail: () => wx.showToast({ title: '暂时无法打开隐私指引', icon: 'none' })
      })
    }
  },

  onAgreePrivacy() {
    this.setData({ privacyAgreed: true, showPrivacyPopup: false })
  },

  onDisagreePrivacy() {
    this.setData({ privacyAgreed: false, showPrivacyPopup: false })
    wx.showToast({ title: '需同意隐私政策后才能授权手机号', icon: 'none' })
  },

  onCancel() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
  },

  noop() {},

  async onGetPhoneNumber(e) {
    if (this.data.busy) return
    const detail = (e && e.detail) || {}
    if (detail.errMsg && detail.errMsg.indexOf('ok') < 0) {
      wx.showToast({ title: '需要授权手机号才能继续', icon: 'none' })
      return
    }
    const phoneCode = detail.code || ''
    if (!phoneCode) {
      wx.showToast({ title: '未拿到手机号授权码，请升级基础库后重试', icon: 'none' })
      return
    }
    this.setData({ busy: true })
    try {
      const login = await remote.loginWithPhone(phoneCode)
      if (!login || !login.ok) {
        wx.showToast({ title: (login && login.message) || '手机号登录失败', icon: 'none' })
        return
      }
      authSession.syncFromProfile(
        (login.profile && login.profile) || { phone: login.phone, hasPhone: !!login.phone }
      )
      wx.showToast({ title: '登录成功', icon: 'success' })
      setTimeout(() => this.finishOk(), 400)
    } finally {
      this.setData({ busy: false })
    }
  },

  finishOk() {
    const redirect = this._redirect
    if (redirect) {
      if (redirect.indexOf('/pages/home/') === 0 || redirect.indexOf('/pages/mine/') === 0 ||
          redirect.indexOf('/pages/memo/') === 0 || redirect.indexOf('/pages/bless/') === 0 ||
          redirect.indexOf('/pages/mood/') === 0) {
        wx.switchTab({ url: redirect.split('?')[0], fail: () => wx.navigateBack({ fail: () => {} }) })
        return
      }
      wx.redirectTo({
        url: redirect,
        fail: () => wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
      })
      return
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
  }
})
