const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const authSession = require('../../utils/authSession')

function timeText(time) {
  const date = new Date(time)
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`
}

Page({
  data: { orders: [], emptyText: '', pointsName: '乐豆' },
  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后查看兑换订单',
      redirect: '/pages/orders/orders'
    })
    if (!ok) return
    await store.ready()
    await remote.pull()
    const copy = catalog.homeCopy()
    const orders = store.read().orders.map((item) => {
      const goods = catalog.findGoods(item.goodsId)
      return Object.assign({}, item, {
        timeText: timeText(item.time),
        image: item.image || (goods && goods.image) || ''
      })
    })
    this.setData({ orders, emptyText: copy.ordersEmpty, pointsName: copy.pointsName })
  }
})
