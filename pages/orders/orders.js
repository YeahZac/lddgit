const store = require('../../utils/store')

function timeText(time) {
  const date = new Date(time)
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`
}

Page({
  data: { orders: [] },
  async onShow() {
    await store.ready()
    const orders = store.read().orders.map((item) => Object.assign({}, item, { timeText: timeText(item.time) }))
    this.setData({ orders })
  }
})
