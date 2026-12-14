const remote = require('../../utils/remote')
const authSession = require('../../utils/authSession')

Page({
  data: {
    tip: '授权手机号后可领取优惠券、签到与兑换',
    busy: false,
    privacyAgreed: false
  },

  onLoad(options) {
    const tip = options && options.tip ? decodeURIComponent(options.tip) : ''
    this._redirect = options && options.redirect ? decodeURIComponent(options.redirect) : ''
    if (tip) this.setData({ tip })
    this._privacyLocked = false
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
            // 已同意过则直接进选号；未同意只显示页面内「同意」按钮（不再弹第二层）
            const need = !!(res && res.needAuthorization)
            this.setData({ privacyAgreed: !need })
          },
          fail: () => this.setData({ privacyAgreed: false })
        })
        return
      }
    } catch (_) {}
    this.setData({ privacyAgreed: true })
  },

  openPrivacyContract() {
    if (typeof wx.openPrivacyContract === 'function') {
      wx.openPrivacyContract({
        fail: () => wx.showToast({ title: '暂时无法打开隐私指引', icon: 'none' })
      })
    }
  },

  onAgreePrivacy() {
    // 用户点同意后锁定，后续手机号失败不再把界面打回步骤 1
    this._privacyLocked = true
    this.setData({ privacyAgreed: true })
  },

  onCancel() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
  },

  isPrivacyError(detail) {
    const msg = String((detail && detail.errMsg) || '')
    const errno = Number(detail && detail.errno)
    // 仅识别明确的隐私未授权；不要用宽泛 errno 误伤「用户取消选号」
    if (/privacy permission|privacy authorize|未授权.*隐私|隐私.*未|1400001/i.test(msg)) return true
    if (errno === 112) return true
    return false
  },

  isUserCancel(detail) {
    const msg = String((detail && detail.errMsg) || '')
    const errno = Number(detail && detail.errno)
    return /deny|cancel|拒绝|取消|user deny/i.test(msg) || errno === 103
  },

  explainPhoneFail(detail) {
    if (this.isUserCancel(detail)) {
      return '你取消了选号。请再点「微信授权手机号」，在弹窗里选一个号码'
    }
    if (this.isPrivacyError(detail)) {
      return '隐私授权未生效，请返回上一步重新同意后再试'
    }
    const msg = String((detail && detail.errMsg) || '')
    if (/no permission|not allow|未开通|no privilege|auth deny/i.test(msg)) {
      return '尚未开通「手机号快速验证」，请在公众平台开通后用真机重试'
    }
    if (/fail/i.test(msg)) {
      return '未能完成授权。请用真机预览（模拟器经常弹不出选号）'
    }
    return '请在微信弹窗里选择手机号'
  },

  async onGetPhoneNumber(e) {
    if (this.data.busy) return
    const detail = (e && e.detail) || {}
    const errMsg = String(detail.errMsg || '')

    if (errMsg && errMsg.indexOf('ok') < 0) {
      // 隐私类错误：最多用系统 API 补一次授权，绝不把 UI 打回步骤 1 造成来回跳
      if (this.isPrivacyError(detail) && !this._privacyLocked) {
        if (typeof wx.requirePrivacyAuthorize === 'function') {
          wx.requirePrivacyAuthorize({
            success: () => {
              this._privacyLocked = true
              this.setData({ privacyAgreed: true })
              wx.showToast({ title: '已同意，请再点授权手机号', icon: 'none' })
            },
            fail: () => {
              this.setData({ privacyAgreed: false })
              wx.showToast({ title: '请先点击「同意隐私政策并继续」', icon: 'none' })
            }
          })
          return
        }
      }
      wx.showToast({ title: this.explainPhoneFail(detail), icon: 'none', duration: 2800 })
      return
    }

    const phoneCode = detail.code || ''
    if (!phoneCode) {
      if (detail.encryptedData && detail.iv) {
        wx.showToast({
          title: '微信版本偏旧，请升级后重试',
          icon: 'none',
          duration: 2800
        })
        return
      }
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
