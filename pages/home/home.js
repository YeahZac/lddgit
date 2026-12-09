const store = require('../../utils/store')
const calendar = require('../../utils/calendar')

Page({
  data: {
    keyword: '',
    banners: [
      { id: 'b1', kicker: '每日签到', title: '连续签到领乐豆', sub: '第 7 天加得最多', theme: 'gold', url: '/pages/checkin/checkin' },
      { id: 'b2', kicker: '消费领券', title: '日用券可以减乐豆', sub: '纸巾、湿巾、毛巾都能用', theme: 'red', url: '/pages/coupon/coupon' },
      { id: 'b3', kicker: '限时兑换', title: '家用小物正在换', sub: '乐豆够了就能填地址', theme: 'ink', url: '/pages/exchange/exchange' }
    ],
    todayText: '',
    nextText: '记一个重要的日子',
    checked: false,
    gain: 5,
    points: 0,
    coupons: [],
    goods: [],
    clock: ''
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }
    await store.ready()
    this.refresh()
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  },

  onHide() {
    clearInterval(this.timer)
  },

  onUnload() {
    clearInterval(this.timer)
  },

  refresh() {
    const data = store.read()
    const checkin = store.checkinView(data)
    const day = calendar.today()
    const next = store.nearestCountdown()
    const coupons = store.couponCards(data).slice(0, 3)
    this.setData({
      todayText: `${day.month}月${day.day}日 ${day.lunarText}`,
      nextText: next ? `${next.title} ${next.label} ${next.abs} 天` : '记一个重要的日子',
      checked: checkin.checked,
      gain: checkin.gain,
      points: data.points,
      coupons,
      goods: store.goodsView(this.data.keyword)
    })
  },

  tick() {
    const goods = store.goodsView(this.data.keyword)
    const clock = goods[0] ? goods[0].remain : ''
    this.setData({ goods, clock })
  },

  onSearch(event) {
    const keyword = event.detail.value
    this.setData({ keyword, goods: store.goodsView(keyword) })
  },

  open(event) {
    wx.navigateTo({ url: event.currentTarget.dataset.url })
  },

  goMemo() {
    wx.switchTab({ url: '/pages/memo/memo' })
  },

  async claim(event) {
    const result = await store.claimCoupon(event.currentTarget.dataset.id)
    wx.showToast({ title: result.message, icon: 'none' })
    this.refresh()
  },

  onShareAppMessage() {
    return { title: '乐多多：今天的日子，和能换的日用品', path: '/pages/home/home' }
  }
})
