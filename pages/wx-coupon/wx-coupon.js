const config = require('../../utils/config')
const remote = require('../../utils/remote')
const store = require('../../utils/store')
const authSession = require('../../utils/authSession')

async function bindActivityChannel(tier) {
  const organizationId = Number(tier && tier.organizationId) || 0
  if (!organizationId) return
  try {
    store.rememberPendingChannel({ organizationId })
    await store.bindChannel({ organizationId })
    await store.flushPendingChannel()
  } catch (_) {}
}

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

function formatReceiveTime(ms) {
  const n = Number(ms) || 0
  if (!n) return ''
  const d = new Date(n)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (x) => (x < 10 ? '0' + x : '' + x)
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes()) +
    ':' +
    pad(d.getSeconds())
  )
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
    pickedId: '',
    outRequestNo: '',
    preparingAll: false,
    closedReason: '',
    mine: [],
    mineClaimed: [],
    mineClosed: [],
    busy: false,
    loggedIn: false,
    needLogin: false,
    showPrivacyPopup: false,
    activityId: '',
    claimStep: 'idle'
  },

  onLoad(options) {
    this._activityId = parseActivityId(options)
    this.setData({ activityId: this._activityId || '' })
    this.resolvePrivacyAuthorization = null
    this.bindPrivacyListener()
  },

  onShow() {
    this.reload()
  },

  bindPrivacyListener() {
    if (typeof wx.onNeedPrivacyAuthorization !== 'function') return
    wx.onNeedPrivacyAuthorization((resolve, eventInfo) => {
      this.onAppNeedPrivacyAuthorization(resolve, eventInfo)
    })
  },

  onAppNeedPrivacyAuthorization(resolve, eventInfo) {
    console.log('[wx-coupon] needPrivacy', eventInfo && eventInfo.referrer)
    this.resolvePrivacyAuthorization = resolve
    try {
      resolve({ event: 'exposureAuthorization' })
    } catch (_) {}
    this.setData({ showPrivacyPopup: true })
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

  onAgreePrivacyAuthorization() {
    // 勿立刻关弹层销毁同意按钮，否则微信校验 buttonId 失败
    if (typeof this.resolvePrivacyAuthorization === 'function') {
      try {
        const btnId = this.data.showPrivacyPopup ? 'coupon-agree-btn' : 'coupon-phone-btn'
        this.resolvePrivacyAuthorization({ buttonId: btnId, event: 'agree' })
      } catch (_) {}
      this.resolvePrivacyAuthorization = null
    }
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

  onCancelLogin() {
    if (typeof this.resolvePrivacyAuthorization === 'function') {
      try {
        this.resolvePrivacyAuthorization({ event: 'disagree' })
      } catch (_) {}
      this.resolvePrivacyAuthorization = null
    }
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
    if (this.data.showPrivacyPopup) this.setData({ showPrivacyPopup: false })
    const errMsg = String(detail.errMsg || '')
    if (errMsg && errMsg.indexOf('ok') < 0) {
      let tip = '请在微信弹窗里选择手机号'
      const errno = Number(detail.errno)
      if (errno === 1400001) {
        tip = '手机号验证次数已用完，请到公众平台「付费管理」购买资源包'
      } else if (/deny|cancel|拒绝|取消|user deny/i.test(errMsg)) {
        tip = '你取消了授权，请再点「手机号登录」并选号'
      } else if (/privacy permission|privacy authorize/i.test(errMsg) || errno === 112) {
        this.setData({ showPrivacyPopup: true })
        tip = '请先同意隐私保护指引'
      } else if (/fail/i.test(errMsg)) {
        tip = errMsg.slice(0, 48) || '未能完成授权，请用真机再试'
      }
      console.log('[wx-coupon] getPhoneNumber fail', { errMsg, errno })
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
      let mineClaimed = []
      let mineClosed = []
      try {
        const mineBody = take(await remote.invoke('/api/wx-coupons/mine', 'GET'))
        mine = (mineBody.list || []).map((item) => {
          const status = item.status || item.useStatus || 'claimed'
          const statusText =
            item.statusText ||
            (status === 'used' ? '已使用' : status === 'expired' ? '已过期' : '已领取')
          return Object.assign({}, item, {
            status,
            statusText,
            receiveText: item.receiveText || formatReceiveTime(item.receiveTime) || ''
          })
        })
      } catch (_) {}

      const activityId = this._activityId || ''
      let tiers = offer.tiers || []
      let focusTier = null
      if (activityId) {
        focusTier = tiers.find((t) => t.id === activityId) || null
        if (focusTier) {
          tiers = [focusTier]
          await bindActivityChannel(focusTier)
        }
      }
      await store.flushPendingChannel()
      // 从单张券入口进入时，已领列表只展示该批次，避免与上方票券数量观感不一致
      const focusStock = focusTier && focusTier.stockId ? String(focusTier.stockId) : ''
      const mineScoped = focusStock
        ? mine.filter((item) => String(item.stockId || '') === focusStock)
        : mine
      mineClaimed = mineScoped.filter((item) => item.status === 'claimed')
      mineClosed = mineScoped.filter((item) => item.status === 'used' || item.status === 'expired')

      const drawable = tiers.filter((t) => t.canDraw)
      const closedReason =
        !tiers.length
          ? offer.hint || '暂无可领活动，请确认已从正确渠道进入'
          : drawable.length
            ? ''
            : (tiers.find((t) => t.reason) || {}).reason || '暂不可领'

      const canShowPlugin = !!(offer.open && offer.pluginReady && drawable.length)
      const tiersWithSend = (tiers || []).map((row) =>
        Object.assign({}, row, {
          sendReady: false,
          send_coupon_params: [],
          sign: '',
          send_coupon_merchant: '',
          outRequestNo: ''
        })
      )
      this.setData({
        title: focusTier
          ? focusTier.displayTitle || focusTier.name || '领取优惠券'
          : offer.title || '领取优惠券',
        hint: offer.hint || '',
        ymd: offer.ymd || '',
        tiers: tiersWithSend,
        focusTier,
        open: !!offer.open && drawable.length > 0,
        pluginReady: !!offer.pluginReady,
        payHint: offer.payHint || '',
        canShowPlugin,
        readyToSend: false,
        send_coupon_params: [],
        sign: '',
        send_coupon_merchant: '',
        pickedFace: '',
        pickedId: '',
        outRequestNo: '',
        preparingAll: !!canShowPlugin,
        closedReason,
        mine: mineScoped,
        mineClaimed,
        mineClosed,
        claimStep: 'idle',
        activityId
      })
      // 每张可领券都预签发并挂上 send-coupon，避免「先点一次准备、再点一次才弹窗」
      if (canShowPlugin) {
        await this.prepareAllDrawable(drawable.map((t) => t.id).filter(Boolean))
      }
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
    if (this.data.preparingAll) {
      wx.showToast({ title: '领券准备中，请稍候再点', icon: 'none' })
      return
    }
    this.prepare(event)
  },

  async prepare(event) {
    const fromTier = event && event.currentTarget && event.currentTarget.dataset
    if (fromTier && (fromTier.soldout === true || fromTier.soldout === 'true')) {
      this.onSoldOutTap()
      return
    }
    const activityId =
      (fromTier && fromTier.id) || this._activityId || (this.data.focusTier && this.data.focusTier.id) || ''
    const ok = await this.prepareForTier(activityId, { silent: false })
    if (ok) {
      wx.showToast({ title: '请再点一下票券领取', icon: 'none' })
    }
  },

  patchTierSend(activityId, patch) {
    const id = String(activityId || '')
    if (!id) return
    const tiers = (this.data.tiers || []).map((row) => {
      if (String(row.id) !== id) return row
      return Object.assign({}, row, patch)
    })
    const readyCount = tiers.filter((row) => row.sendReady).length
    this.setData({
      tiers,
      readyToSend: readyCount > 0,
      claimStep: readyCount > 0 ? 'ready' : 'idle',
      pickedId: id,
      pickedFace: (patch && patch.pickedFace) || this.data.pickedFace,
      outRequestNo: (patch && patch.outRequestNo) || this.data.outRequestNo,
      send_coupon_params: (patch && patch.send_coupon_params) || this.data.send_coupon_params,
      sign: (patch && patch.sign) || this.data.sign,
      send_coupon_merchant: (patch && patch.send_coupon_merchant) || this.data.send_coupon_merchant
    })
  },

  async prepareAllDrawable(ids) {
    const list = (ids || []).filter(Boolean)
    if (!list.length) {
      this.setData({ preparingAll: false })
      return
    }
    this.setData({ preparingAll: true })
    try {
      // 串行准备，复用服务端 PENDING，避免并发抢同一批次签名
      for (let i = 0; i < list.length; i += 1) {
        await this.prepareForTier(list[i], { silent: true, keepBusy: true })
      }
    } finally {
      this.setData({ preparingAll: false, busy: false })
    }
  },

  async prepareForTier(activityId, opts) {
    const silent = !!(opts && opts.silent)
    const keepBusy = !!(opts && opts.keepBusy)
    if (this.data.busy && !keepBusy) return false
    if (!keepBusy) this.setData({ busy: true })
    try {
      const ok = await this.ensureUserLogin()
      if (!ok) {
        if (!silent) wx.showToast({ title: '请先登录后再领取', icon: 'none' })
        return false
      }
      const payload = { scene: activityId ? 'qr' : 'today' }
      if (activityId) payload.activityId = activityId
      const data = take(await remote.invoke('/api/wx-coupons/prepare', 'POST', payload))
      if (!data.ok) {
        this.patchTierSend(activityId, {
          sendReady: false,
          send_coupon_params: [],
          sign: '',
          send_coupon_merchant: '',
          outRequestNo: ''
        })
        if (!silent) {
          wx.showToast({ title: data.message || '暂不可领', icon: 'none' })
          await this.reload()
        }
        return false
      }
      const tierId = activityId || (data.activity && data.activity.id) || ''
      this.patchTierSend(tierId, {
        sendReady: true,
        send_coupon_params: data.send_coupon_params || [],
        sign: data.sign || '',
        send_coupon_merchant: data.send_coupon_merchant || '',
        outRequestNo: data.outRequestNo || '',
        pickedFace: (data.activity && data.activity.faceYuan) || ''
      })
      return true
    } catch (err) {
      const msg = (err && err.message) || '领取失败'
      if (/登录|身份|401/.test(msg)) this.setData({ needLogin: true, loggedIn: false })
      if (!silent) wx.showToast({ title: msg, icon: 'none' })
      return false
    } finally {
      if (!keepBusy) this.setData({ busy: false })
    }
  },

  clearTierSend(activityId) {
    const id = String(activityId || '')
    const tiers = (this.data.tiers || []).map((row) => {
      if (id && String(row.id) !== id) return row
      if (!id && !row.sendReady) return row
      return Object.assign({}, row, {
        sendReady: false,
        send_coupon_params: [],
        sign: '',
        send_coupon_merchant: '',
        outRequestNo: ''
      })
    })
    this.setData({
      tiers,
      readyToSend: tiers.some((row) => row.sendReady),
      claimStep: 'idle',
      pickedId: '',
      send_coupon_params: [],
      sign: '',
      send_coupon_merchant: '',
      outRequestNo: ''
    })
  },

  resetClaimReady(activityId) {
    this.clearTierSend(activityId)
  },

  isSendCancelled(detail, results) {
    const codes = results.map((item) => String(item.code || item.errcode || '').toUpperCase())
    if (codes.some((c) => c === 'USERREJECT' || c === 'USER_CANCEL' || c === 'USER_REJECT')) return true
    const errcode = String((detail && (detail.errcode || detail.errCode)) || '').toUpperCase()
    if (errcode === 'USERREJECT' || errcode === 'USER_CANCEL') return true
    const raw = `${(detail && detail.msg) || ''} ${JSON.stringify(results || [])}`
    if (/USERREJECT|USER_CANCEL|用户主动拒绝|用户取消/i.test(raw) && !/SUCCESS|DUPREQUEST/i.test(raw)) {
      return true
    }
    return false
  },

  /** 插件原生会 toast「领券失败」；这里把官方 code/message 翻成可读说明 */
  explainSendCouponFail(detail, results) {
    const errcode = String((detail && (detail.errcode || detail.errCode)) || '').toUpperCase()
    const msg = String((detail && detail.msg) || '').trim()
    if (errcode && errcode !== 'OK' && errcode !== '0' && errcode !== 'SUCCESS') {
      const map = {
        SIGN_ERROR: '签名错误：请检查云托管 WX_PAY_APIV2_KEY 是否为制券商户 APIv2 密钥',
        PARAM_ERROR: `参数错误：${msg || '请核对 stock_id / 商户号'}`,
        USER_NOT_EXISTS: '登录态失效，请退出小程序重进后再领',
        USER_GET_FAILED: '登录态获取失败，请稍后重试',
        FREQUENCY_LIMITED: '领取太频繁，请稍后再试',
        SYSTEMERROR: msg || '发券超时，请稍后重试'
      }
      return { title: '领券失败', content: `${map[errcode] || msg || errcode}\n（errcode: ${errcode}）` }
    }
    const row = results.find((item) => {
      const c = String(item.code || '').toUpperCase()
      return c && c !== 'SUCCESS' && c !== 'DUPREQUEST'
    })
    if (!row) {
      return { title: '领券失败', content: msg || '插件未返回成功结果，请查看真机调试 Console 中 [wx-coupon] sendcoupon' }
    }
    const code = String(row.code || '').toUpperCase()
    const tip = String(row.message || row.msg || '').trim()
    const map = {
      FAILED: tip || '发券失败，请查看后台批次状态',
      NOTENOUGH: '批次预算已用完',
      DAYLIMIT: '今日领取已达上限',
      NATURELIMIT:
        '触发自然人限领：同一实名用户（含你其他微信号）已领过本批次。请先打开微信「我 → 卡包 → 券和礼品卡」查看是否已有这张券；测试可换未领过的微信号，或后台新建一批并关闭自然人限领。',
      MAXQUOTA: '该用户领取张数已达上限（本微信已领过）',
      NOTRUNNING: '批次未在运营中（需激活/重启）',
      EXPIRED: '批次已过期',
      NOTMONEY: '账户余额不足或批次号有误',
      USERLIMIT: '已超限领额度',
      FREQUENCYLIMIT: '超过频率限制，请稍后重试'
    }
    return {
      title: '领券失败',
      content: `${map[code] || tip || '领取失败'}\n（code: ${code}${tip ? ` · ${tip}` : ''}）`
    }
  },

  resolveSendContext(event, results) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const fromResult = results
      .map((item) => String(item.out_request_no || item.outRequestNo || '').trim())
      .find(Boolean)
    const outRequestNo = String(ds.out || fromResult || this.data.outRequestNo || '').trim()
    let activityId = String(ds.id || '').trim()
    if (!activityId && outRequestNo) {
      const hit = (this.data.tiers || []).find((row) => String(row.outRequestNo || '') === outRequestNo)
      if (hit) activityId = String(hit.id || '')
    }
    if (!activityId) activityId = String(this.data.pickedId || this._activityId || '').trim()
    return { activityId, outRequestNo }
  },

  async onSendCoupon(event) {
    const detail = (event && event.detail) || {}
    const results = [].concat(detail.send_coupon_result || [])
    const ctx = this.resolveSendContext(event, results)
    console.log('[wx-coupon] sendcoupon', detail, ctx)

    // 用户取消领券：卸掉该张 send-coupon 再静默重签，保持一点即弹
    if (this.isSendCancelled(detail, results)) {
      this.resetClaimReady(ctx.activityId)
      if (ctx.activityId) {
        setTimeout(() => this.prepareForTier(ctx.activityId, { silent: true }), 200)
      }
      return
    }

    // 官方：DUPREQUEST 视为已发过，按成功处理
    const pluginOk = results.some((item) => {
      const c = String(item.code || '').toUpperCase()
      return c === 'SUCCESS' || c === 'DUPREQUEST'
    })
    let serverOk = false
    let serverMsg = ''
    try {
      const conf = await remote.invoke('/api/wx-coupons/confirm', 'POST', {
        outRequestNo: ctx.outRequestNo,
        detail,
        send_coupon_result: results
      })
      serverOk = !!(conf && conf.ok !== false && (conf.updated == null || conf.updated > 0 || (conf.data && conf.data.updated > 0)))
      if (conf && conf.ok === false) serverMsg = conf.message || '领取确认失败'
      const updated = conf && (conf.updated != null ? conf.updated : conf.data && conf.data.updated)
      if (updated != null) serverOk = Number(updated) > 0 || pluginOk
    } catch (err) {
      serverMsg = (err && err.message) || '领取确认失败，请稍后在下方已领取列表中查看'
    }
    const ok = pluginOk && (serverOk || !serverMsg)
    if (ok) {
      wx.showModal({
        title: '已领到卡包',
        content:
          '付款时微信会按规则自动抵扣，一般无需手动选券。\n\n请用本微信账号，到已登记档口扫「微信支付商家收款码」付款，且订单金额须满券门槛。',
        showCancel: false,
        confirmText: '知道了'
      })
    } else {
      const fail = this.explainSendCouponFail(detail, results)
      wx.showModal({
        title: fail.title,
        content: serverMsg ? `${fail.content}\n\n服务端：${serverMsg}` : fail.content,
        showCancel: false,
        confirmText: '知道了'
      })
    }
    this.resetClaimReady(ctx.activityId)
    this.reload()
  },

  onUserConfirm() {
    // 领券成功后的官方确认回调：不弹长文案，避免打扰
  },

  openMerchants() {
    const id = this._activityId || (this.data.focusTier && this.data.focusTier.id) || ''
    const qs = id ? `?a=${encodeURIComponent(id)}` : ''
    wx.navigateTo({ url: `/pages/wx-coupon-merchants/wx-coupon-merchants${qs}` })
  }
})
