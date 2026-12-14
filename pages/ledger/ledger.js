const store = require('../../utils/store')
const authSession = require('../../utils/authSession')

function timeText(time) {
  const date = new Date(time)
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${p(date.getHours())}:${p(date.getMinutes())}`
}

Page({
  data: { points: 0, list: [] },
  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后查看乐豆明细',
      redirect: '/pages/ledger/ledger'
    })
    if (!ok) return
    await store.ready()
    const data = store.read()
    this.setData({
      points: data.points,
      list: data.ledger.map((item) => Object.assign({}, item, { timeText: timeText(item.time) }))
    })
  }
})
