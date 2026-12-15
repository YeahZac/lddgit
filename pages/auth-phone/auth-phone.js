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
    privacyContractName: '小程序隐私保护指引',
    devLoginBypass: !!config.devLoginBypass
  },

  onLoad(options) {
    const tip = options && options.tip ? decodeURIComponent(options.tip) : ''
    this._redirect = options && options.redirect ? decodeURIComponent(options.redirect) : ''
    if (tip) this.setData({ tip })
    this.resolvePrivacyAuthorization = null
    this._pendingAgreeBtnId = ''
    this.bindPrivacyListener()
    this.loadPrivacySetting()
    this.precheck()
  },

  /**
   * 临时测试登录：wx.login → /api/auth/login 拿 token（不依赖隐私声明/getPhoneNumber）
   */
  async onDevLogin() {
    if (this.data.busy || !config.devLoginBypass) return
    this.setData({ busy: true, phoneHint: '测试登录中…', showPrivacyPopup: false })
    try {
      const login = await remote.ensureLogin(true, { devBypass: true })
      if (!login || !login.ok || !login.token) {
        const tip = (login && login.message) || '测试登录失败，请检查云托管 WX_SECRET'
        this.setData({ phoneHint: tip })
        wx.showToast({ title: tip, icon: 'none' })
        return
      }
      const profile = (login.profile && login.profile) || {}
      authSession.syncFromProfile({
        phone: profile.phone || '19900000000',
        hasPhone: true
      })
      if (!authSession.isPhoneAuthed()) {
        authSession.writeHasPhone(true, profile.phone || '19900000000')
      }
      this.setData({ phoneHint: '' })
      wx.showToast({ title: '测试登录成功', icon: 'success' })
      setTimeout(() => this.leaveAfterLogin(), 400)
    } catch (err) {
      const tip = (err && err.message) || '测试登录失败'
      this.setData({ phoneHint: tip })
      wx.showToast({ title: tip, icon: 'none' })
    } finally {
      this.setData({ busy: false })
    }
  },

  onShow() {
    // onNeedPrivacyAuthorization 是覆盖式监听，回页时重新注册，避免被其他页冲掉
    this.bindPrivacyListener()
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
   * 被动隐私：保存 resolve 并展示底栏。
   * 可先 exposure；agree 必须在 bindagreeprivacyauthorization 之后、且同意按钮仍在 DOM 时调用。
   * @see https://developers.weixin.qq.com/miniprogram/dev/api/open-api/privacy/wx.onNeedPrivacyAuthorization.html
   */
  onAppNeedPrivacyAuthorization(resolve, eventInfo) {
    console.log('[auth-phone] needPrivacy', eventInfo && eventInfo.referrer)
    this.resolvePrivacyAuthorization = resolve
    try {
      resolve({ event: 'exposureAuthorization' })
    } catch (_) {}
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
   * 必须在用户真实点击 open-type 含 agreePrivacyAuthorization 的按钮后调用 resolve。
   * 此处不要立刻销毁同意按钮（用 hidden 保活），否则微信校验 buttonId 失败，选号半屏不会出现。
   */
  onAgreePrivacyAuthorization(e) {
    const fromPopup = !!this.data.showPrivacyPopup
    const btnId = fromPopup ? 'agree-btn' : 'phone-login-btn'
    this._pendingAgreeBtnId = btnId
    console.log('[auth-phone] agreePrivacy', { btnId, detail: e && e.detail })

    if (typeof this.resolvePrivacyAuthorization === 'function') {
      try {
        this.resolvePrivacyAuthorization({ buttonId: btnId, event: 'agree' })
      } catch (err) {
        console.warn('[auth-phone] resolve agree failed', err)
      }
      this.resolvePrivacyAuthorization = null
    }
    // 不在这里关弹层：等 getPhoneNumber 回调再关，保证同意按钮仍可被基础库校验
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
      return '你取消了选号。请再点「手机号登录」并选择号码'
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
      hasCode: !!detail.code,
      agreeBtn: this._pendingAgreeBtnId
    })

    // 拿到手机号回调后再关隐私层（同意按钮用 hidden 保活到此刻）
    if (this.data.showPrivacyPopup) {
      this.setData({ showPrivacyPopup: false })
    }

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
      this.setData({ phoneHint: tip })
      wx.showToast({ title: tip, icon: 'none', duration: 2800 })
      return
    }

    // 官方：getPhoneNumber 的 code 用于换手机号；与 wx.login 的 code 不同，不能混用。
    // 换号接口只需小程序 access_token + 该 code，不要求用户先持有 openid/业务 token。
    // 我们业务侧再额外用 wx.login code 换 openid，并签发自己的 Bearer token。
    const phoneCode = detail.code || ''
    if (!phoneCode) {
      const tip = detail.encryptedData && detail.iv
        ? '微信版本偏旧，请升级后重试'
        : '未拿到授权码。请确认已用真机，且隐私指引已声明「手机号」'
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
        authSession.writeHasPhone(true, login.phone || '1')
      }
      if (!authSession.isPhoneAuthed()) {
        const tip = '登录结果未生效，请再试一次'
        this.setData({ phoneHint: tip })
        wx.showToast({ title: tip, icon: 'none' })
        return
      }
      this.setData({ phoneHint: '' })
      try {
        const store = require('../../utils/store')
        await store.flushPendingChannel()
      } catch (_) {}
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
