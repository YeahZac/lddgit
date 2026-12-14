const config = require('../../utils/config')
const remote = require('../../utils/remote')
const authSession = require('../../utils/authSession')

const PRIVACY_URL = `${String(config.adminBase || '').replace(/\/$/, '')}/privacy.html`

Page({
  data: {
    tip: '注册后可享受完整优质的服务',
    busy: false,
    showPrivacyPopup: false,
    phoneHint: '',
    privacyContractName: '小程序隐私保护指引'
  },

  onLoad(options) {
    const tip = options && options.tip ? decodeURIComponent(options.tip) : ''
    this._redirect = options && options.redirect ? decodeURIComponent(options.redirect) : ''
    if (tip) this.setData({ tip })
    this.resolvePrivacyAuthorization = null
    this.bindPrivacyListener()
    this.loadPrivacySetting()
    this.precheck()
  },

  onUnload() {},

  noop() {},

  async precheck() {
    const st = await authSession.refreshPhoneAuth()
    if (st.ok && authSession.isPhoneAuthed()) this.leaveAfterLogin()
  },

  loadPrivacySetting() {
    if (typeof wx.getPrivacySetting !== 'function') return
    wx.getPrivacySetting({
      success: (res) => {
        const name = (res && res.privacyContractName) || ''
        if (name) this.setData({ privacyContractName: String(name).replace(/^《|》$/g, '') })
      }
    })
  },

  bindPrivacyListener() {
    if (typeof wx.onNeedPrivacyAuthorization !== 'function') return
    wx.onNeedPrivacyAuthorization((resolve, eventInfo) => {
      this.onAppNeedPrivacyAuthorization(resolve, eventInfo)
    })
  },

  /**
   * 被动隐私授权：只保存 resolve 并展示底栏。
   * 不要在这里提前 resolve('agree'/'exposure')，否则点「同意」会无反应。
   */
  onAppNeedPrivacyAuthorization(resolve, eventInfo) {
    console.log('[auth-phone] needPrivacy', eventInfo && eventInfo.referrer)
    this.resolvePrivacyAuthorization = resolve
    this.setData({ showPrivacyPopup: true, phoneHint: '' })
  },

  onDisagreePrivacy() {
    if (typeof this.resolvePrivacyAuthorization === 'function') {
      try {
        this.resolvePrivacyAuthorization({ event: 'disagree' })
      } catch (_) {}
      this.resolvePrivacyAuthorization = null
    }
    this.setData({ showPrivacyPopup: false })
    wx.showToast({ title: '需同意隐私指引后才能登录', icon: 'none' })
  },

  /**
   * 同意按钮仅 open-type=agreePrivacyAuthorization。
   * resolve 后微信会继续未完成的 getPhoneNumber 并弹出选号。
   */
  onAgreePrivacyAuthorization() {
    if (typeof this.resolvePrivacyAuthorization === 'function') {
      try {
        this.resolvePrivacyAuthorization({ buttonId: 'agree-btn', event: 'agree' })
      } catch (err) {
        console.warn('[auth-phone] resolve agree failed', err)
      }
      this.resolvePrivacyAuthorization = null
    }
    // 主按钮仍在页面上，可安全关闭底栏
    this.setData({ showPrivacyPopup: false })
  },

  openPrivacyDoc() {
    if (typeof wx.openPrivacyContract === 'function') {
      wx.openPrivacyContract({
        fail: () => this.openLocalPrivacy()
      })
      return
    }
    this.openLocalPrivacy()
  },

  openLocalPrivacy() {
    wx.navigateTo({
      url: '/pages/privacy/privacy',
      fail: () => {
        if (PRIVACY_URL) {
          wx.navigateTo({
            url: `/pages/article/article?url=${encodeURIComponent(PRIVACY_URL)}`
          })
        }
      }
    })
  },

  onCancel() {
    if (typeof this.resolvePrivacyAuthorization === 'function') {
      try {
        this.resolvePrivacyAuthorization({ event: 'disagree' })
      } catch (_) {}
      this.resolvePrivacyAuthorization = null
    }
    this.setData({ showPrivacyPopup: false })
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/home/home' }) })
  },

  isQuotaError(detail) {
    return Number(detail && detail.errno) === 1400001
  },

  isPrivacyError(detail) {
    if (this.isQuotaError(detail)) return false
    const msg = String((detail && detail.errMsg) || '')
    const errno = Number(detail && detail.errno)
    if (/privacy permission|privacy authorize|未授权.*隐私|隐私.*未/i.test(msg)) return true
    if (errno === 112) return true
    return false
  },

  isUserCancel(detail) {
    const msg = String((detail && detail.errMsg) || '')
    const errno = Number(detail && detail.errno)
    return /deny|cancel|拒绝|取消|user deny/i.test(msg) || errno === 103
  },

  explainPhoneFail(detail) {
    if (this.isQuotaError(detail)) {
      return '手机号验证次数已用完，请到公众平台「付费管理」购买资源包'
    }
    if (this.isUserCancel(detail)) {
      return '你取消了选号。请再点「授权手机号」并选择号码'
    }
    if (this.isPrivacyError(detail)) {
      return '请先同意隐私保护指引后再授权'
    }
    const msg = String((detail && detail.errMsg) || '')
    if (/no permission|not allow|未开通|no privilege|auth deny/i.test(msg)) {
      return '账号无手机号快速验证权限（需非个人主体且已认证）'
    }
    if (/fail/i.test(msg)) {
      return msg.slice(0, 48) || '授权失败，请用真机重试'
    }
    return '请在微信弹窗里选择手机号'
  },

  async onGetPhoneNumber(e) {
    if (this.data.busy) return
    const detail = (e && e.detail) || {}
    console.log('[auth-phone] getPhoneNumber', {
      errMsg: detail.errMsg,
      errno: detail.errno,
      hasCode: !!detail.code
    })

    const errMsg = String(detail.errMsg || '')
    if (errMsg && errMsg.indexOf('ok') < 0) {
      if (this.isPrivacyError(detail)) {
        this.setData({
          showPrivacyPopup: true,
          phoneHint: '请先同意隐私保护指引'
        })
        return
      }
      const tip = this.explainPhoneFail(detail)
      this.setData({ phoneHint: tip, showPrivacyPopup: false })
      wx.showToast({ title: tip, icon: 'none', duration: 2800 })
      return
    }

    const phoneCode = detail.code || ''
    if (!phoneCode) {
      const tip = detail.encryptedData && detail.iv
        ? '微信版本偏旧，请升级后重试'
        : '未拿到授权码。请确认已用真机，且隐私指引已声明「手机号」'
      this.setData({ phoneHint: tip })
      wx.showToast({ title: tip, icon: 'none', duration: 2800 })
      return
    }

    this.setData({ busy: true, phoneHint: '登录中…', showPrivacyPopup: false })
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
