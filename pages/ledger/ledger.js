const store = require('../../utils/store')

function timeText(time) {
  const date = new Date(time)
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${p(date.getHours())}:${p(date.getMinutes())}`
}

Page({
  data: { points: 0, list: [] },
  async onShow() {
    await store.ready()
    const data = store.read()
    this.setData({
      points: data.points,
      list: data.ledger.map((item) => Object.assign({}, item, { timeText: timeText(item.time) }))
    })
  }
})
