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
            this.setData({
              privacyAgreed: !need,
              showPrivacyPopup: need
            })
          },
          fail: () => this.setData({ privacyAgreed: false, showPrivacyPopup: true })
        })
        return
      }
    } catch (_) {}
    // 无隐私 API 的旧基础库：直接进入手机号步骤
    this.setData({ privacyAgreed: true, showPrivacyPopup: false })
  },

  /** 主动拉起隐私授权（点主按钮前后都可补一次） */
  ensurePrivacy(done) {
    if (typeof wx.requirePrivacyAuthorize !== 'function') {
      if (typeof done === 'function') done(true)
      return
    }
    wx.requirePrivacyAuthorize({
      success: () => {
        this.setData({ privacyAgreed: true, showPrivacyPopup: false })
        if (typeof done === 'function') done(true)
      },
      fail: () => {
        this.setData({ privacyAgreed: false, showPrivacyPopup: true })
        if (typeof done === 'function') done(false)
      }
    })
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
    wx.showToast({ title: '请继续点「微信授权手机号」', icon: 'none' })
  },

  onDisagreePrivacy() {
    this.setData({ privacyAgreed: false, showPrivacyPopup: false })
    wx.showToast({ title: '需同意隐私政策后才能授权手机号', icon: 'none' })
  },

  onCancel() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
  },

  noop() {},

  explainPhoneFail(detail) {
    const msg = String((detail && detail.errMsg) || '')
    const errno = detail && detail.errno
    if (/deny|cancel|拒绝|取消/i.test(msg) || errno === 103 || errno === 104) {
      return '你取消了授权。请再点「微信授权手机号」，在弹窗里选一个号码'
    }
    if (/privacy|隐私|1400001/i.test(msg) || errno === 104) {
      return '请先同意隐私政策，再授权手机号'
    }
    if (/no permission|not allow|未开通|no privilege/i.test(msg)) {
      return '该小程序尚未开通「手机号快速验证」，请用企业主体并在公众平台开通'
    }
    if (/fail/i.test(msg)) {
      return '未能授权。请用真机预览再试；开发者工具里可能弹不出选号'
    }
    return '需要在微信弹窗里选择手机号才能继续'
  },

  async onGetPhoneNumber(e) {
    if (this.data.busy) return
    const detail = (e && e.detail) || {}
    const errMsg = String(detail.errMsg || '')

    // 隐私未同意时，微信会直接 fail；引导回步骤 1
    if (/privacy|隐私|1400001/i.test(errMsg)) {
      this.setData({ privacyAgreed: false, showPrivacyPopup: true })
      wx.showToast({ title: '请先同意隐私政策', icon: 'none' })
      return
    }

    if (errMsg && errMsg.indexOf('ok') < 0) {
      wx.showToast({ title: this.explainPhoneFail(detail), icon: 'none', duration: 2800 })
      return
    }

    const phoneCode = detail.code || ''
    if (!phoneCode) {
      // 旧基础库可能返回 encryptedData；当前服务端走 code 接口
      if (detail.encryptedData && detail.iv) {
        wx.showToast({
          title: '当前基础库偏旧，请升级微信后重试（需返回 code）',
          icon: 'none',
          duration: 2800
        })
        return
      }
      wx.showToast({
        title: '未拿到授权码。请确认已开通手机号快速验证，并用真机操作',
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
      if (
        redirect.indexOf('/pages/home/') === 0 ||
        redirect.indexOf('/pages/mine/') === 0 ||
        redirect.indexOf('/pages/memo/') === 0 ||
        redirect.indexOf('/pages/bless/') === 0 ||
        redirect.indexOf('/pages/mood/') === 0
      ) {
        wx.switchTab({
          url: redirect.split('?')[0],
          fail: () => wx.navigateBack({ fail: () => {} })
        })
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
