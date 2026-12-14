const config = require('../../utils/config')
const remote = require('../../utils/remote')
const authSession = require('../../utils/authSession')

const PRIVACY_URL = `${String(config.adminBase || '').replace(/\/$/, '')}/privacy.html`

Page({
  data: {
    tip: '授权手机号后可领取优惠券、签到与兑换',
    busy: false,
    privacyAgreed: false,
    showPrivacyPopup: false,
    phoneHint: ''
  },

  onLoad(options) {
    const tip = options && options.tip ? decodeURIComponent(options.tip) : ''
    this._redirect = options && options.redirect ? decodeURIComponent(options.redirect) : ''
    if (tip) this.setData({ tip })
    this.initPrivacy()
    this.precheck()
  },

  noop() {},

  async precheck() {
    const st = await authSession.refreshPhoneAuth()
    if (st.ok && authSession.isPhoneAuthed()) this.leaveAfterLogin()
  },

  initPrivacy() {
    try {
      if (typeof wx.getPrivacySetting === 'function') {
        wx.getPrivacySetting({
          success: (res) => {
            // needAuthorization=false 表示微信侧已同意，可直接选号
            this.setData({ privacyAgreed: !!(res && !res.needAuthorization) })
          },
          fail: () => this.setData({ privacyAgreed: false })
        })
        return
      }
    } catch (_) {}
    this.setData({ privacyAgreed: false })
  },

  /** 主按钮：未同意隐私时弹出底栏；已同意则走 getPhoneNumber 按钮 */
  onTapPhone() {
    if (this.data.busy) return
    this.setData({ showPrivacyPopup: true, phoneHint: '' })
  },

  onDisagreePrivacy() {
    this.setData({ showPrivacyPopup: false })
    wx.showToast({ title: '需同意隐私指引后才能登录', icon: 'none' })
  },

  onAgreePrivacy() {
    this.setData({
      showPrivacyPopup: false,
      privacyAgreed: true,
      phoneHint: '请再点「授权手机号」，在微信弹窗里选一个号码'
    })
  },

  openPrivacyDoc() {
    // 优先打开微信官方隐私合同；失败则打开云端指引页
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
      fail: () => {
        wx.setClipboardData({
          data: PRIVACY_URL,
          success: () => wx.showToast({ title: '链接已复制，请到浏览器打开', icon: 'none' })
        })
      }
    })
  },

  onCancel() {
    this.setData({ showPrivacyPopup: false })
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
      return '你取消了选号。请再点「授权手机号」并选择号码'
    }
    if (this.isPrivacyError(detail)) {
      return '请先同意隐私保护指引'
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
        this.setData({
          privacyAgreed: false,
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
