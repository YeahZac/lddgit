const store = require('../../utils/store')
const media = require('../../utils/media')
const remote = require('../../utils/remote')
const authSession = require('../../utils/authSession')

const DEFAULT_AVATAR = '/assets/ui/avatar-default.png'

Page({
  data: {
    nickName: '乐多多用户',
    signature: '',
    phone: '',
    phoneBound: false,
    avatar: '',
    avatarUrl: DEFAULT_AVATAR,
    saving: false,
    ready: false
  },

  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后编辑资料',
      redirect: '/pages/profile/profile'
    })
    if (!ok) {
      this.setData({ ready: false })
      return
    }
    await store.ready()
    const profile = store.read().profile || {}
    const avatar = String(profile.avatar || '').trim()
    const phone = String(profile.phone || '').trim()
    this.setData({
      ready: true,
      nickName: profile.nickName || '乐多多用户',
      signature: profile.signature || '',
      phone,
      phoneBound: !!(authSession.isPhoneAuthed() || /^1\d{10}$/.test(phone)),
      avatar,
      avatarUrl: avatar || DEFAULT_AVATAR
    })
  },

  onInput(event) {
    this.setData({ [event.currentTarget.dataset.key]: event.detail.value })
  },

  async onChooseAvatar(event) {
    const temp = event.detail && event.detail.avatarUrl
    if (!temp) return
    wx.showLoading({ title: '上传中', mask: true })
    try {
      const avatar = await media.uploadLocalPath(temp, 'avatars')
      this.setData({ avatar, avatarUrl: avatar || DEFAULT_AVATAR })
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '头像上传失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  onAppNeedPrivacyAuthorization(resolve) {
    this.resolvePrivacyAuthorization = resolve
    authSession.openPhoneLogin({ tip: '请先同意隐私指引后再绑定手机号' })
  },

  async onGetPhoneNumber(event) {
    const detail = event.detail || {}
    if (detail.errMsg && detail.errMsg.indexOf('ok') < 0) {
      const errno = Number(detail.errno)
      const tip = errno === 1400001
        ? '手机号验证次数已用完'
        : '需要授权手机号才能一键填写'
      wx.showToast({ title: tip, icon: 'none' })
      return
    }
    const code = detail.code
    if (!code) {
      wx.showToast({ title: '未拿到授权码，请升级微信后重试', icon: 'none' })
      return
    }
    wx.showLoading({ title: '绑定中', mask: true })
    try {
      await remote.ensureLogin(false)
      const res = await remote.bindPhone(code)
      if (!res.ok) throw new Error(res.message || '绑定失败')
      // 号码仅后台保存，前端不展示明文
      this.setData({ phone: res.phone || this.data.phone || '', phoneBound: true })
      authSession.syncFromProfile({ phone: res.phone, hasPhone: true })
      await store.ready()
      wx.showToast({ title: '已绑定', icon: 'none' })
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '绑定失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  async save() {
    if (this.data.saving || !this.data.ready) return
    const ok = await authSession.ensureAuthed({ tip: '授权手机号后保存资料' })
    if (!ok) return
    const nickName = (this.data.nickName || '').trim() || '乐多多用户'
    this.setData({ saving: true })
    try {
      let avatar = this.data.avatar || ''
      if (avatar && !/^https?:\/\//i.test(avatar) && avatar.indexOf('/api/media') < 0) {
        avatar = await media.uploadLocalPath(avatar, 'avatars')
      }
      const result = await store.updateProfile({
        nickName,
        signature: (this.data.signature || '').trim(),
        phone: this.data.phone || '',
        avatar
      })
      if (result && result.ok === false) {
        wx.showToast({ title: result.message, icon: 'none' })
        return
      }
      wx.showToast({ title: '已保存', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 400)
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' })
    } finally {
      this.setData({ saving: false })
    }
  },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需重新授权手机号。乐豆、订单仍保留在本微信账号下。',
      confirmText: '退出',
      confirmColor: '#d4332a',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '退出中', mask: true })
        try {
          await authSession.logout()
          wx.showToast({ title: '已退出', icon: 'none' })
          setTimeout(() => {
            wx.switchTab({ url: '/pages/mine/mine' })
          }, 400)
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '退出失败', icon: 'none' })
        } finally {
          wx.hideLoading()
        }
      }
    })
  }
})
