const catalog = require('../../utils/catalog')
const calendar = require('../../utils/calendar')

Page({
  data: {
    cats: ['全部', '早安', '晚安', '节日', '生日'],
    cat: '全部',
    list: [],
    dateText: ''
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 })
    }
    const day = calendar.today()
    this.setData({ dateText: `${day.lunarText}${day.jieqi ? ' · ' + day.jieqi : ''}` })
    this.apply(this.data.cat)
  },

  apply(cat) {
    const list = catalog.BLESSINGS.filter((item) => cat === '全部' || item.cat === cat)
    this.setData({ cat, list })
  },

  pickCat(event) {
    this.apply(event.currentTarget.dataset.cat)
  },

  open(event) {
    wx.navigateTo({ url: `/pages/bless-detail/bless-detail?id=${event.currentTarget.dataset.id}` })
  }
})
