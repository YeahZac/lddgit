const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const authSession = require('../../utils/authSession')

const LOCAL = {
  title: '乐豆抽奖',
  cost: 20,
  dailyLimit: 3,
  prizes: [
    { id: 'lp1', name: '5 乐豆', type: 'points', value: 5 },
    { id: 'lp2', name: '20 乐豆', type: 'points', value: 20 },
    { id: 'lp3', name: '家用抽纸', type: 'goods', value: 0, goodsId: 'g1' },
    { id: 'lp4', name: '谢谢参与', type: 'empty', value: 0 }
  ]
}

function pickLocal(prizes) {
  const weights = [40, 25, 8, 27]
  const total = weights.reduce((sum, n) => sum + n, 0)
  let cursor = Math.random() * total
  for (let i = 0; i < prizes.length; i += 1) {
    cursor -= weights[i] || 1
    if (cursor < 0) return prizes[i]
  }
  return prizes[prizes.length - 1]
}

Page({
  data: {
    title: '乐豆抽奖',
    cost: 20,
    points: 0,
    prizes: [],
    spinning: false,
    result: '',
    online: false
  },

  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后参与抽奖',
      redirect: '/pages/lottery/lottery'
    })
    if (!ok) return
    await store.ready()
    const doc = await remote.pull()
    const lottery = (doc && doc.lottery) || catalog.lotteryConfig() || LOCAL
    this.lottery = lottery
    this.online = !!(doc && doc.lottery)
    this.setData({
      title: lottery.title || '乐豆抽奖',
      cost: lottery.cost,
      points: store.read().points,
      prizes: lottery.prizes || [],
      online: this.online,
      result: this.online ? '奖池以后台配置为准' : '还没连上后台，这次只记在本机'
    })
  },

  async draw() {
    if (this.data.spinning) return
    const ok = await authSession.ensureAuthed({
      tip: '授权手机号后参与抽奖',
      redirect: '/pages/lottery/lottery'
    })
    if (!ok) return
    const data = store.read()
    if (data.points < this.lottery.cost) {
      wx.showToast({ title: '乐豆不够', icon: 'none' })
      return
    }
    this.setData({ spinning: true, result: '正在抽…' })
    const actionId = `draw_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    let payload = null
    if (this.online) {
      const remoteResult = await remote.draw(data.clientId, actionId)
      if (remoteResult && remoteResult.prize) {
        payload = { actionId, cost: remoteResult.cost, prize: remoteResult.prize }
      }
    }
    if (!payload) {
      payload = { actionId, cost: this.lottery.cost, prize: pickLocal(this.lottery.prizes) }
    }
    const settled = store.settleLottery(payload)
    this.setData({
      spinning: false,
      points: store.read().points,
      result: settled.message || '抽完了'
    })
    wx.showToast({ title: settled.message || '抽完了', icon: 'none' })
  }
})
