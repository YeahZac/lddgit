const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const calendar = require('../../utils/calendar')
const werun = require('../../utils/werun')
const remote = require('../../utils/lddRemote')
const api = require('../../utils/remote')
const location = require('../../utils/location')
const authSession = require('../../utils/authSession')
const scanPay = require('../../utils/scanPay')

Page({
  data: {
    banners: catalog.bannerList(),
    copy: catalog.homeCopy(),
    todayText: '',
    nextText: '记一个重要的日子',
    checked: false,
    gain: 5,
    checkinStreak: 0,
    checkinWeek: [],
    checkinCta: '签到',
    points: 0,
    coupons: [],
    wxCouponCount: 0,
    couponEmptyHint: '',
    goods: [],
    clock: '',
    stepsCount: 0,
    stepsTarget: 3000,
    stepsPct: 0,
    stepsCta: '授权后兑换',
    stepsHint: '',
    stepsReady: false,
    stepsGranted: false,
    showTodayCoupon: true,
    locHint: '',
    phoneAuthed: false,
    showPrivacyPopup: false,
    privacyContractName: ''
  },

  onLoad() {
    this.resolvePrivacyAuthorization = null
    if (typeof wx.onNeedPrivacyAuthorization === 'function') {
      wx.onNeedPrivacyAuthorization((resolve, eventInfo) => {
        this.onAppNeedPrivacyAuthorization(resolve, eventInfo)
      })
    }
    if (typeof wx.getPrivacySetting === 'function') {
      wx.getPrivacySetting({
        success: (res) => {
          if (res && res.privacyContractName) {
            this.setData({ privacyContractName: res.privacyContractName })
          }
        }
      })
    }
  },

  onAppNeedPrivacyAuthorization(resolve) {
    this.resolvePrivacyAuthorization = resolve
    this.setData({ showPrivacyPopup: true })
  },

  onAgreePrivacyAuthorization() {
    const resolve = this.resolvePrivacyAuthorization
    this.resolvePrivacyAuthorization = null
    if (typeof resolve === 'function') {
      resolve({ buttonId: 'home-agree-btn', event: 'agree' })
    }
    // 延迟隐藏，保证微信能校验到同意点击
    setTimeout(() => this.setData({ showPrivacyPopup: false }), 320)
  },

  onDisagreePrivacy() {
    const resolve = this.resolvePrivacyAuthorization
    this.resolvePrivacyAuthorization = null
    if (typeof resolve === 'function') {
      resolve({ event: 'disagree' })
    }
    this.setData({ showPrivacyPopup: false })
    wx.showToast({ title: '需同意隐私指引后才能同步步数', icon: 'none' })
  },

  openPrivacyDoc() {
    if (typeof wx.openPrivacyContract === 'function') {
      wx.openPrivacyContract({})
      return
    }
    wx.navigateTo({ url: '/pages/privacy/privacy' })
  },

  noop() {},

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }
    await store.ready()
    const catalogDoc = await remote.pull()
    await this.refreshAuth()
    this.refresh()
    await this.loadWxCoupons()
    if (!catalogDoc) {
      const st = remote.status && remote.status()
      if (st && st.message) console.warn('[ldd catalog]', st.message)
    }
    // 测试期：关闭广州/佛山地缘限制，始终展示今日券
    this.setData({ showTodayCoupon: true, locHint: '' })
    // this.refreshLocation()
    // 未登录不读/不展示步数；登录后才同步真实微信运动
    if (authSession.isPhoneAuthed()) {
      this.syncSteps()
    } else {
      this.resetStepsGuest()
    }
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  },

  onHide() {
    clearInterval(this.timer)
  },

  onUnload() {
    clearInterval(this.timer)
  },

  async refreshLocation() {
    const result = await location.resolveCity()
    this.applyLocation(result)
  },

  applyLocation(result) {
    const allowed = !!(result && result.allowed)
    let locHint = ''
    if (!result || !result.ok) {
      locHint = '点此授权定位：广州/佛山可领今日券'
    } else if (!allowed) {
      locHint = result.message || '今日券仅对广州、佛山菜市场开放'
    }
    this.setData({
      showTodayCoupon: allowed,
      locHint
    })
  },

  async askLocation() {
    const picked = await location.pickCity()
    if (picked.allowed) {
      this.applyLocation(picked)
      wx.showToast({ title: `已定位 ${picked.city}`, icon: 'none' })
      return
    }
    const again = await location.resolveCity({ forcePick: true })
    this.applyLocation(again)
    if (!again.allowed) {
      wx.showToast({ title: again.message || '未在广州/佛山', icon: 'none' })
    }
  },

  async refreshAuth() {
    const st = await authSession.refreshPhoneAuth()
    this.setData({ phoneAuthed: !!(st && st.ok) })
    return !!(st && st.ok)
  },

  needsPhoneGate(url) {
    return authSession.needsAuthPath(url)
  },

  async gateCore(url, tip) {
    return authSession.ensureAuthed({
      tip: tip || authSession.tipForPath(url, '授权手机号后继续'),
      redirect: url || ''
    })
  },

  refresh() {
    const data = store.read()
    const checkin = store.checkinView(data)
    const day = calendar.today()
    const next = store.nearestCountdown()
    const copy = catalog.homeCopy()
    const banners = (catalog.bannerList() || []).filter((item) => {
      const url = String((item && (item.url || (item.link && item.link.url))) || '')
      return !/exchange|goods\/goods|限时兑换/.test(url + String((item && item.title) || ''))
    })
    const phoneAuthed = authSession.isPhoneAuthed()
    // 未登录也展示奖池预览（对齐全民优享：默认高亮第 1 天）
    const preview = phoneAuthed
      ? checkin
      : store.checkinView({ checkin: { last: '', streak: 0 }, points: 0 })
    this.setData({
      copy,
      banners,
      todayText: `${day.month}月${day.day}日 ${day.lunarText}`,
      nextText: next ? `${next.title} ${next.label} ${next.abs} 天` : '记一个重要的日子',
      checked: phoneAuthed ? !!checkin.checked : false,
      gain: preview.gain,
      checkinStreak: phoneAuthed ? Number(checkin.streak) || 0 : 0,
      checkinWeek: preview.week || [],
      checkinCta: phoneAuthed
        ? (checkin.ctaText || (checkin.checked ? '今日已签到' : '签到'))
        : '登录后签到',
      points: data.points,
      goods: [],
      phoneAuthed
    })
    if (phoneAuthed) this.paintSteps()
    else this.resetStepsGuest()
  },

  goCheckinLogin() {
    authSession.openPhoneLogin({
      tip: '授权手机号后签到领礼',
      redirect: '/pages/home/home'
    })
  },

  async doCheckin() {
    if (this.data.checked) {
      wx.showToast({ title: '今天已经签过了，请明天 0 点后再来', icon: 'none' })
      return
    }
    const ok = await authSession.ensureAuthed({
      tip: '授权手机号后签到领礼',
      redirect: '/pages/home/home'
    })
    if (!ok) return
    const result = await store.doCheckin()
    if (result && /手机号|登录|NEED_PHONE|403/.test(String(result.message || ''))) {
      this.goCheckinLogin()
      return
    }
    if (result && result.ok === false) {
      wx.showToast({ title: result.message || '今天已经签过了', icon: 'none' })
      this.refresh()
      return
    }
    wx.showToast({ title: (result && result.message) || '完成', icon: 'none' })
    this.refresh()
  },

  async loadWxCoupons() {
    try {
      if (!api.enabled()) {
        this.setData({
          coupons: [],
          wxCouponCount: 0,
          couponEmptyHint: '未配置后台地址，无法加载现金券'
        })
        return
      }
      const res = await api.invoke('/api/public/wx-coupons', 'GET')
      if (!res || res.ok === false) {
        this.setData({
          coupons: [],
          wxCouponCount: 0,
          couponEmptyHint: (res && res.message) || '现金券加载失败，请下拉重试'
        })
        return
      }
      const body = res.data != null ? res.data : res
      const list = (body && body.list) || []
      this.setData({
        coupons: list.slice(0, 6),
        wxCouponCount: list.length,
        couponEmptyHint: list.length ? '' : '暂无可领现金券，请确认后台已启用且微信运营中'
      })
    } catch (err) {
      console.warn('[home wx-coupons]', err && err.message)
      this.setData({
        coupons: [],
        wxCouponCount: 0,
        couponEmptyHint: (err && err.message) || '现金券加载失败'
      })
    }
  },

  resetStepsGuest() {
    const target = (store.stepsView(store.read()) || {}).target || 3000
    this.setData({
      stepsCount: 0,
      stepsTarget: target,
      stepsPct: 0,
      stepsCta: '登录后兑换',
      stepsReady: false,
      stepsGranted: false,
      stepsHint: '登录并授权微信运动后显示真实步数'
    })
  },

  paintSteps(view) {
    const v = view || store.stepsView(store.read())
    this.setData({
      stepsCount: v.count,
      stepsTarget: v.target,
      stepsPct: v.pct,
      stepsCta: v.cta,
      stepsReady: v.ready && !v.done
    })
  },

  async syncSteps(event) {
    const force = !!(event && event.type === 'tap')
    if (!authSession.isPhoneAuthed()) {
      this.resetStepsGuest()
      if (force) {
        const ok = await this.gateCore('/pages/home/home', '授权手机号后同步步数')
        if (!ok) return
      } else {
        return
      }
    }
    if (force) {
      const ok = await this.gateCore('/pages/home/home', '授权手机号后同步步数')
      if (!ok) return
    }

    if (force) wx.showLoading({ title: '同步中', mask: true })
    let result
    try {
      result = await werun.syncSteps({ force })
    } finally {
      if (force) wx.hideLoading()
    }

    // 未授权：不展示历史假步数（如旧模拟 4280），避免和微信运动对不上
    if (!result.ok && !result.encrypted) {
      const target = (store.stepsView(store.read()) || {}).target || 3000
      this.setData({
        stepsGranted: false,
        stepsCount: 0,
        stepsTarget: target,
        stepsPct: 0,
        stepsReady: false,
        stepsCta: '授权后兑换',
        stepsHint: result.message || '点击「授权」同步微信运动真实步数'
      })
      // needSetting 时 werun 已弹过对话框；无开关说明（较长）用 modal
      if (force && result.message && !result.needSetting) {
        wx.showToast({ title: result.message, icon: 'none', duration: 2800 })
      } else if (force && result.noToggle && result.message) {
        wx.showModal({
          title: '还不能同步步数',
          content: result.message,
          showCancel: false,
          confirmText: '知道了'
        })
      }
      return
    }

    let saved = await store.setSteps(result.count || 0, result.source, {
      encryptedData: result.encryptedData,
      iv: result.iv
    })
    // 解密失败：整链再拉一次（prepare 新 key + 新密文）
    if (
      saved &&
      saved.ok === false &&
      (/解密|session_key|无效|重新|会话/i.test(String(saved.message || '')) || saved.needRelogin)
    ) {
      const again = await werun.syncSteps({ force: false })
      if (again && (again.ok || again.encrypted)) {
        saved = await store.setSteps(again.count || 0, again.source, {
          encryptedData: again.encryptedData,
          iv: again.iv
        })
      }
    }
    if (saved && saved.ok === false) {
      let tip = saved.message || '同步失败'
      if (/解密|session/i.test(tip)) {
        tip = '步数解密失败，请退出小程序重进后点「授权同步」'
      } else if (werun.isIOS && werun.isIOS() && /没有读到|0|健康/.test(tip)) {
        tip = '未读到步数。请确认微信运动有今日数据，且系统「健康」已允许微信读取步数'
      }
      this.setData({
        stepsGranted: !!result.granted,
        stepsHint: tip
      })
      this.paintSteps(saved.view)
      if (force) wx.showToast({ title: tip, icon: 'none', duration: 3200 })
      return
    }

    const hint = werun.isDevtools && werun.isDevtools()
      ? '开发者工具读不到真实步数，请用真机授权微信运动'
      : '已同步微信运动今日步数'
    this.setData({
      stepsGranted: true,
      stepsHint: hint
    })
    this.paintSteps(saved && saved.view)
    if (force) {
      const n = (saved && saved.count) || (saved && saved.view && saved.view.count) || 0
      wx.showToast({ title: n ? `已同步 ${n} 步` : '已同步', icon: 'success' })
    }
  },

  async claimSteps() {
    const ok = await this.gateCore('/pages/home/home', '授权手机号后兑换步数乐豆')
    if (!ok) return
    const result = await store.claimSteps()
    if (result && /手机号|登录|NEED_PHONE|403/.test(String(result.message || ''))) {
      authSession.openPhoneLogin({ tip: '授权手机号后兑换步数乐豆' })
      return
    }
    wx.showToast({ title: (result && result.message) || '完成', icon: 'none' })
    this.refresh()
  },

  tick() {
    const goods = store.goodsView('')
    const clock = goods[0] ? goods[0].remain : ''
    this.setData({ goods, clock })
  },

  async open(event) {
    const url = event.currentTarget.dataset.url
    if (this.needsPhoneGate(url)) {
      const ok = await this.gateCore(url, '授权手机号后继续使用')
      if (!ok) return
    }
    wx.navigateTo({ url })
  },

  async scanPay() {
    try {
      await scanPay.scanStallPay()
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '扫码失败', icon: 'none' })
    }
  },

  async openBanner(event) {
    const id = event.currentTarget.dataset.id
    const item = (this.data.banners || []).find((row) => row.id === id) || {}
    const link = item.link || {}
    const type = link.type || (item.url ? 'path' : 'path')
    if (type === 'html' && link.htmlUrl) {
      wx.navigateTo({ url: `/pages/article/article?url=${encodeURIComponent(link.htmlUrl)}` })
      return
    }
    if (type === 'article' && link.articleId) {
      wx.navigateTo({ url: `/pages/article/article?id=${encodeURIComponent(link.articleId)}` })
      return
    }
    if (type === 'miniprogram' && link.appId) {
      wx.navigateToMiniProgram({
        appId: link.appId,
        path: link.mpPath || '',
        fail: () => wx.showToast({ title: '无法打开小程序', icon: 'none' })
      })
      return
    }
    const path = link.path || item.url || ''
    if (!path) return
    if (path.indexOf('/pages/') === 0) {
      if (this.needsPhoneGate(path)) {
        const ok = await this.gateCore(path)
        if (!ok) return
      }
      const tabRoots = ['/pages/home/home', '/pages/memo/memo', '/pages/bless/bless', '/pages/mood/mood', '/pages/mine/mine']
      const pure = path.split('?')[0]
      if (tabRoots.indexOf(pure) >= 0) wx.switchTab({ url: pure })
      else wx.navigateTo({ url: path })
      return
    }
    wx.navigateTo({ url: path })
  },

  async goMemo() {
    const url = '/pages/memo-edit/memo-edit?type=note'
    const ok = await this.gateCore(url, '授权手机号后新建备忘')
    if (!ok) return
    wx.navigateTo({ url })
  },

  async goWxCoupon(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    if (ds.soldout === true || ds.soldout === 'true' || ds.soldout === 1 || ds.soldout === '1') {
      wx.showToast({ title: '明天再来', icon: 'none' })
      return
    }
    const id = ds.id
    const hit = (this.data.coupons || []).find((row) => row.id === id)
    if (hit && hit.soldOut) {
      wx.showToast({ title: '明天再来', icon: 'none' })
      return
    }
    const url = id
      ? `/pages/wx-coupon/wx-coupon?a=${encodeURIComponent(id)}`
      : '/pages/wx-coupon/wx-coupon'
    if (!this.data.phoneAuthed && !authSession.isPhoneAuthed()) {
      await this.gateCore(url, '授权手机号后领取优惠券')
      return
    }
    wx.navigateTo({ url })
  },

  async claim(event) {
    this.goWxCoupon(event)
  },

  onShareAppMessage() {
    return { title: '乐多多：今天的日子，和能换的日用品', path: '/pages/home/home' }
  }
})
