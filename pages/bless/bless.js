const catalog = require('../../utils/catalog')
const calendar = require('../../utils/calendar')
const remote = require('../../utils/lddRemote')

Page({
  data: {
    cats: ['全部', '早安', '晚安', '节日', '生日'],
    cat: '全部',
    list: [],
    dateText: ''
  },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 })
    }
    await remote.pull()
    const day = calendar.today()
    const cats = ['全部'].concat(catalog.blessingList().map((item) => item.cat).filter((cat, index, all) => all.indexOf(cat) === index))
    this.setData({ dateText: `${day.lunarText}${day.jieqi ? ' · ' + day.jieqi : ''}`, cats })
    this.apply(cats.indexOf(this.data.cat) >= 0 ? this.data.cat : '全部')
  },

  apply(cat) {
    const list = catalog.blessingList().filter((item) => cat === '全部' || item.cat === cat)
    this.setData({ cat, list })
  },

  pickCat(event) {
    this.apply(event.currentTarget.dataset.cat)
  },

  open(event) {
    wx.navigateTo({ url: `/pages/bless-detail/bless-detail?id=${event.currentTarget.dataset.id}` })
  }
})
