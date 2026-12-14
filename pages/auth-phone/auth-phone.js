const remote = require('../../utils/remote')
const authSession = require('../../utils/authSession')

Page({
  data: {
    tip: '授权手机号后可领取优惠券、签到与兑换',
    busy: false,
    privacyAgreed: false,
    phoneHint: ''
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
    if (st.ok && authSession.isPhoneAuthed()) this.leaveAfterLogin()
  },

  initPrivacy() {
    try {
      if (typeof wx.getPrivacySetting === 'function') {
        wx.getPrivacySetting({
          success: (res) => {
            const need = !!(res && res.needAuthorization)
            // 本页仍要求走过「同意」按钮，避免 needAuthorization=false 时直接点 getPhoneNumber 卡死
            if (!need) {
              this._privacyLocked = true
              this.setData({ privacyAgreed: true })
            } else {
              this.setData({ privacyAgreed: false })
            }
          },
          fail: () => this.setData({ privacyAgreed: false })
        })
        return
      }
    } catch (_) {}
    this._privacyLocked = true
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
    this._privacyLocked = true
    this.setData({
      privacyAgreed: true,
      phoneHint: '请点下方按钮，在微信弹窗里选一个手机号'
    })
  },

  /** 卡在选号步时，允许用户主动重新走隐私同意 */
  backToPrivacy() {
    this._privacyLocked = false
    this.setData({
      privacyAgreed: false,
      phoneHint: ''
    })
  },

  recoverPrivacy() {
    if (typeof wx.requirePrivacyAuthorize !== 'function') {
      this.backToPrivacy()
      wx.showToast({ title: '请重新同意隐私政策', icon: 'none' })
      return
    }
    wx.requirePrivacyAuthorize({
      success: () => {
        this._privacyLocked = true
        this.setData({
          privacyAgreed: true,
          phoneHint: '隐私已更新，请再点「微信授权手机号」'
        })
        wx.showToast({ title: '请再点授权手机号', icon: 'none' })
      },
      fail: () => {
        this.backToPrivacy()
        wx.showToast({ title: '请先同意隐私政策', icon: 'none' })
      }
    })
  },

  onCancel() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
  },

  isPrivacyError(detail) {
    const msg = String((detail && detail.errMsg) || '')
    const errno = Number(detail && detail.errno)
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
      return '隐私授权未生效，请点下方「重新同意隐私」后再试'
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
      if (this.isPrivacyError(detail)) {
        this.setData({ phoneHint: this.explainPhoneFail(detail) })
        this.recoverPrivacy()
        return
      }
      const tip = this.explainPhoneFail(detail)
      this.setData({ phoneHint: tip })
      wx.showToast({ title: tip, icon: 'none', duration: 2800 })
      return
    }

    const phoneCode = detail.code || ''
    if (!phoneCode) {
      const tip = detail.encryptedData && detail.iv
        ? '微信版本偏旧，请升级后重试'
        : '未拿到授权码。请用真机，并确认已开通手机号快速验证'
      this.setData({ phoneHint: tip })
      wx.showToast({ title: tip, icon: 'none', duration: 2800 })
      return
    }

    this.setData({ busy: true, phoneHint: '登录中…' })
    try {
      const login = await remote.loginWithPhone(phoneCode)
      if (!login || !login.ok) {
        const tip = (login && login.message) || '手机号登录失败'
        this.setData({ phoneHint: tip })
        wx.showToast({ title: tip, icon: 'none' })
        return
      }
      const synced = authSession.syncFromProfile(
        (login.profile && login.profile) || { phone: login.phone, hasPhone: !!login.phone }
      )
      if (!synced && login.phone) {
        authSession.writeHasPhone(true, login.phone)
      } else if (!authSession.isPhoneAuthed() && login.token) {
        // 兜底：接口已成功返回，强制标记已绑定，避免立刻被门禁踢回
        authSession.writeHasPhone(true, login.phone || '1')
      }
      if (!authSession.isPhoneAuthed()) {
        const tip = '登录结果未生效，请再试一次'
        this.setData({ phoneHint: tip })
        wx.showToast({ title: tip, icon: 'none' })
        return
      }
      this.setData({ phoneHint: '' })
      wx.showToast({ title: '登录成功', icon: 'success' })
      setTimeout(() => this.leaveAfterLogin(), 400)
    } finally {
      this.setData({ busy: false })
    }
  },

  leaveAfterLogin() {
    const redirect = this._redirect
    // 优先回到上一页，避免 redirectTo 叠出空白壳页 / 再次触发 guardPage
    const goBack = () => {
      wx.navigateBack({
        fail: () => {
          if (redirect) this.goRedirect(redirect)
          else wx.switchTab({ url: '/pages/home/home' })
        }
      })
    }
    if (!redirect) {
      goBack()
      return
    }
    // 有明确目标时：先回退登录页，再打开目标（tab 用 switchTab）
    const tabRoots = [
      '/pages/home/home',
      '/pages/mine/mine',
      '/pages/memo/memo',
      '/pages/bless/bless',
      '/pages/mood/mood'
    ]
    const pure = redirect.split('?')[0]
    if (tabRoots.indexOf(pure) >= 0) {
      wx.switchTab({ url: pure, fail: goBack })
      return
    }
    wx.navigateBack({
      success: () => {
        setTimeout(() => {
          wx.navigateTo({
            url: redirect,
            fail: () => wx.redirectTo({ url: redirect, fail: () => {} })
          })
        }, 80)
      },
      fail: () => this.goRedirect(redirect)
    })
  },

  goRedirect(redirect) {
    const tabRoots = [
      '/pages/home/home',
      '/pages/mine/mine',
      '/pages/memo/memo',
      '/pages/bless/bless',
      '/pages/mood/mood'
    ]
    const pure = String(redirect || '').split('?')[0]
    if (tabRoots.indexOf(pure) >= 0) {
      wx.switchTab({ url: pure, fail: () => wx.switchTab({ url: '/pages/home/home' }) })
      return
    }
    wx.redirectTo({
      url: redirect,
      fail: () => wx.reLaunch({ url: redirect.split('?')[0] || '/pages/home/home' })
    })
  }
})
