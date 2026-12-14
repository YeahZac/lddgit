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
    week: [],
    copy: {},
    phoneAuthed: false,
    needLogin: false
  },

  async onShow() {
    const st = await authSession.refreshPhoneAuth()
    const phoneAuthed = !!(st && st.ok)
    if (!phoneAuthed) {
      this.setData({
        copy: catalog.homeCopy(),
        phoneAuthed: false,
        needLogin: true
      })
      return
    }
    await store.ready()
    await remote.pull()
    const data = store.read()
    const view = store.checkinView(data)
    this.setData({
      copy: catalog.homeCopy(),
      points: data.points,
      checked: view.checked,
      streak: view.streak,
      gain: view.gain,
      giftLabel: view.giftLabel || '',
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
    this.onShow()
  }
})
