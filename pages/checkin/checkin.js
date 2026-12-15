const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const authSession = require('../../utils/authSession')

Page({
  data: {
    points: 0,
    checked: false,
    streak: 0,
    gain: 5,
    giftLabel: '',
    todayLabel: '',
    ctaText: '签到',
    week: [],
    copy: {},
    phoneAuthed: false,
    needLogin: false
  },

  async onShow() {
    const st = await authSession.refreshPhoneAuth()
    const phoneAuthed = !!(st && st.ok)
    if (!phoneAuthed) {
      const copy = catalog.homeCopy()
      // 未登录也展示奖池预览（对齐全民优享：默认高亮第 1 天）
      await store.ready()
      await remote.pull()
      const view = store.checkinView({
        checkin: { last: '', streak: 0 },
        points: 0
      })
      this.setData({
        copy,
        phoneAuthed: false,
        needLogin: true,
        streak: 0,
        checked: false,
        week: view.week,
        todayLabel: view.todayLabel,
        ctaText: '登录后签到',
        giftLabel: view.giftLabel || ''
      })
      return
    }
    await store.ready()
    await remote.pull()
    this.paint()
  },

  paint() {
    const data = store.read()
    const view = store.checkinView(data)
    this.setData({
      copy: catalog.homeCopy(),
      points: data.points,
      checked: view.checked,
      streak: view.streak,
      gain: view.gain,
      giftLabel: view.giftLabel || '',
      todayLabel: view.todayLabel || '',
      ctaText: view.ctaText || (view.checked ? '今日已签到' : '签到'),
      week: view.week,
      phoneAuthed: true,
      needLogin: false
    })
  },

  goLogin() {
    authSession.openPhoneLogin({
      tip: '授权手机号后领取签到奖励',
      redirect: '/pages/checkin/checkin'
    })
  },

  async sign() {
    if (this.data.checked) return
    const ok = await authSession.ensureAuthed({
      tip: '授权手机号后领取签到奖励',
      redirect: '/pages/checkin/checkin'
    })
    if (!ok) return
    const result = await store.doCheckin()
    if (result && /手机号|登录|NEED_PHONE|403/.test(String(result.message || ''))) {
      this.goLogin()
      return
    }
    wx.showToast({ title: (result && result.message) || '完成', icon: 'none' })
    this.paint()
  }
})
