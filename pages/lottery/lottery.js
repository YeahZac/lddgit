const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const authSession = require('../../utils/authSession')
const config = require('../../utils/config')

const SLICE_A = '#1e293b'
const SLICE_B = '#334155'
const SLICE_C = '#1e3a5f'

function shortName(name) {
  const s = String(name || '').trim()
  if (!s) return '奖'
  if (/^乐豆|能量/.test(s)) return s.length > 8 ? s.slice(0, 8) : s
  return s.slice(0, 6)
}

function slicePalette(n) {
  if (n % 2 === 0) return [SLICE_A, SLICE_B]
  return [SLICE_A, SLICE_B, SLICE_C]
}

function resolvePrizeImage(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (/^https?:\/\//i.test(s) || /^\/\//.test(s) || s.indexOf('data:') === 0) return s
  if (s.indexOf('/assets/') === 0) return s
  const base = String(config.adminBase || '').replace(/\/$/, '')
  if (!base) return s
  if (s.indexOf('/api/media') === 0 || s.indexOf('/') === 0) return `${base}${s}`
  return `${base}/${s}`
}

function buildPool(prizes) {
  const seen = {}
  const list = (prizes || []).filter((p) => {
    if (!p || p.status === 'off') return false
    const name = String(p.name || '').trim()
    if (!name) return false
    const id = String(p.id || name)
    if (seen[id]) return false
    seen[id] = true
    return true
  })
  const n = Math.max(1, list.length)
  const per = 360 / n
  // 扇区视觉中心：略靠外缘，保证图文落在扇形正中
  const pinRadius = n <= 4 ? 200 : n <= 6 ? 188 : 176
  return list.map((p, i) => {
    const type = p.type || p.prizeType || ''
    const name = String(p.name || '奖品').trim()
    let label = shortName(name)
    if (type === 'points' && Number(p.value) > 0) label = shortName(`乐豆×${p.value}`)
    let image = resolvePrizeImage(p.image || '')
    if (!image && (p.goodsId || p.materialId)) {
      const g = catalog.findGoods(p.goodsId || p.materialId)
      if (g && g.image) image = resolvePrizeImage(g.image)
    }
    return {
      id: p.id || `p${i}`,
      name,
      type,
      value: Number(p.value) || 0,
      goodsId: p.goodsId || '',
      image,
      label,
      shortType: type === 'points' ? '豆' : type === 'goods' ? '物' : '谢',
      mid: -90 + (i + 0.5) * per,
      pinRadius
    }
  })
}

function beadsDeg() {
  const arr = []
  for (let i = 0; i < 16; i += 1) arr.push((i / 16) * 360)
  return arr
}

Page({
  data: {
    title: '乐豆抽奖',
    cost: 20,
    points: 0,
    pool: [],
    discImage: '',
    beads: beadsDeg(),
    beadOn: [],
    rotate: 0,
    spinning: false,
    hubPulse: false,
    ruleLines: [],
    todayLeft: null,
    dailyLimit: 15,
    todayLeftLabel: '15',
    winShow: false,
    loseShow: false,
    winPrize: { name: '', image: '' }
  },

  onUnload() {
    this.stopTimers()
  },

  async onShow() {
    const ok = await authSession.guardPage(this, {
      tip: '授权手机号后参与抽奖',
      redirect: '/pages/lottery/lottery'
    })
    if (!ok) return
    await this.reload()
  },

  stopTimers() {
    if (this._beadTimer) clearTimeout(this._beadTimer)
    if (this._spinTimer) clearTimeout(this._spinTimer)
    if (this._cruiseTimer) clearTimeout(this._cruiseTimer)
    this._beadTimer = null
    this._spinTimer = null
    this._cruiseTimer = null
    this._cruiseActive = false
  },

  async reload() {
    await store.ready()
    const doc = await remote.pull()
    const lottery = (doc && doc.lottery) || catalog.lotteryConfig() || {}
    const pool = buildPool(lottery.prizes || [])
    this.lottery = lottery
    this.online = !!(doc && doc.lottery)
    this.setData(
      {
        title: lottery.title || '乐豆抽奖',
        cost: Number(lottery.cost) || 20,
        points: store.read().points,
        pool,
        discImage: '',
        dailyLimit: Number(lottery.dailyLimit) || 15
      },
      () => this.drawDisc(pool.length)
    )
    wx.setNavigationBarTitle({ title: lottery.title || '抽奖' })
    await this.loadRules()
  },

  drawDisc(count) {
    const n = Math.max(1, Number(count) || 1)
    const palette = slicePalette(n)
    this._discDrawToken = (this._discDrawToken || 0) + 1
    const token = this._discDrawToken
    const run = () => {
      if (token !== this._discDrawToken) return
      wx.createSelectorQuery()
        .in(this)
        .select('#wheelDisc')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (token !== this._discDrawToken) return
          const info = res && res[0]
          if (!info || !info.node) return
          const canvas = info.node
          const width = Math.max(292, info.width || 292)
          const height = Math.max(292, info.height || 292)
          let dpr = 2
          try {
            dpr = Math.min(3, (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || wx.getSystemInfoSync().pixelRatio || 2)
          } catch (e) {
            dpr = 2
          }
          canvas.width = Math.floor(width * dpr)
          canvas.height = Math.floor(height * dpr)
          const ctx = canvas.getContext('2d')
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          ctx.clearRect(0, 0, width, height)

          const cx = width / 2
          const cy = height / 2
          const radius = Math.min(cx, cy)
          const startBase = -Math.PI / 2

          ctx.beginPath()
          ctx.arc(cx, cy, radius, 0, Math.PI * 2)
          ctx.fillStyle = palette[0]
          ctx.fill()

          for (let i = 0; i < n; i += 1) {
            const a0 = startBase + (i / n) * Math.PI * 2
            const a1 = startBase + ((i + 1) / n) * Math.PI * 2
            ctx.beginPath()
            ctx.moveTo(cx, cy)
            ctx.arc(cx, cy, radius, a0, a1, false)
            ctx.closePath()
            ctx.fillStyle = palette[i % palette.length]
            ctx.fill()
          }

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
          ctx.lineWidth = Math.max(2, width * 0.005)
          ctx.lineCap = 'round'
          for (let i = 0; i < n; i += 1) {
            const a = startBase + (i / n) * Math.PI * 2
            ctx.beginPath()
            ctx.moveTo(cx, cy)
            ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius)
            ctx.stroke()
          }

          wx.canvasToTempFilePath({
            canvas,
            destWidth: Math.floor(width * dpr),
            destHeight: Math.floor(height * dpr),
            success: (r) => {
              if (token !== this._discDrawToken) return
              if (r && r.tempFilePath) this.setData({ discImage: r.tempFilePath })
            }
          })
        })
    }
    setTimeout(run, 40)
  },

  onPrizeImgError(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id
    if (!id) return
    const pool = (this.data.pool || []).map((row) => {
      if (String(row.id) !== String(id)) return row
      return Object.assign({}, row, { image: '' })
    })
    this.setData({ pool })
  },

  async loadRules() {
    const clientId = (store.read() || {}).clientId || ''
    let rules = null
    if (this.online) rules = await remote.lotteryRules(clientId)
    const lottery = this.lottery || {}
    const dailyLimit = Number((rules && rules.dailyLimit) || lottery.dailyLimit) || 15
    const cost = Number((rules && (rules.cost != null ? rules.cost : rules.energyCost)) || lottery.cost) || 20
    const todayLeft = rules && rules.todayLeft != null ? Number(rules.todayLeft) : dailyLimit
    const lines =
      rules && Array.isArray(rules.lines) && rules.lines.length
        ? rules.lines
        : [
            `每次抽奖消耗 ${cost} 乐豆`,
            `每人每日最多抽奖 ${dailyLimit} 次`,
            '完成签到、步数兑换可获得乐豆，用于继续抽奖',
            '抽奖结果以实际开奖为准；谢谢参与不返还乐豆'
          ]
    this.setData({
      cost,
      dailyLimit,
      todayLeft,
      todayLeftLabel: `${todayLeft}/${dailyLimit}`,
      ruleLines: lines
    })
  },

  startBeadChase() {
    if (this._beadTimer) clearTimeout(this._beadTimer)
    let tick = 0
    const step = () => {
      tick = (tick + 1) % 16
      const beadOn = []
      for (let i = 0; i < 16; i += 1) beadOn[i] = ((tick + i) % 4) < 2
      this.setData({ beadOn })
      this._beadTimer = setTimeout(step, this._beadIntervalMs || 90)
    }
    this._beadIntervalMs = 70
    step()
  },

  startCruise() {
    this._cruiseActive = true
    const tick = () => {
      if (!this._cruiseActive) return
      this.setData({ rotate: this.data.rotate + 16 })
      this._cruiseTimer = setTimeout(tick, 16)
    }
    tick()
  },

  stopCruise() {
    this._cruiseActive = false
    if (this._cruiseTimer) clearTimeout(this._cruiseTimer)
    this._cruiseTimer = null
  },

  animateTo(targetDeg, duration = 4200) {
    return new Promise((resolve) => {
      this.stopCruise()
      const start = this.data.rotate
      const delta = targetDeg - start
      const t0 = Date.now()
      const step = () => {
        const t = Math.min(1, (Date.now() - t0) / duration)
        const e = 1 - Math.pow(1 - t, 5)
        if (t < 0.45) this._beadIntervalMs = 70
        else if (t < 0.75) this._beadIntervalMs = 110
        else this._beadIntervalMs = 180
        this.setData({ rotate: start + delta * e })
        if (t >= 1) {
          this.setData({ rotate: targetDeg, hubPulse: true })
          setTimeout(() => this.setData({ hubPulse: false }), 320)
          resolve()
          return
        }
        this._spinTimer = setTimeout(step, 16)
      }
      step()
    })
  },

  indexForPrize(prize) {
    const list = this.data.pool || []
    if (!prize) return 0
    let idx = list.findIndex((p) => String(p.id) === String(prize.id))
    if (idx >= 0) return idx
    idx = list.findIndex((p) => p.type === 'empty' || /谢谢|未中|参与/.test(p.name || ''))
    if (idx >= 0 && (prize.type === 'empty' || !prize.type)) return idx
    idx = list.findIndex((p) => p.name === prize.name)
    return idx >= 0 ? idx : 0
  },

  targetRotate(index) {
    const n = (this.data.pool || []).length || 1
    const per = 360 / n
    const mid = -90 + (index + 0.5) * per
    const base = ((this.data.rotate % 360) + 360) % 360
    const need = (((-mid - base) % 360) + 360) % 360
    const loops = 5 + Math.floor(Math.random() * 2)
    return this.data.rotate + loops * 360 + need
  },

  isWin(prize) {
    if (!prize) return false
    if (prize.type === 'empty') return false
    return !/谢谢|未中|参与/.test(String(prize.name || ''))
  },

  closeWin() {
    this.setData({ winShow: false })
  },
  closeLose() {
    this.setData({ loseShow: false })
  },
  retrySpin() {
    this.setData({ loseShow: false })
    this.onSpin()
  },
  noop() {},

  async onSpin() {
    if (this.data.spinning) return
    const ok = await authSession.ensureAuthed({
      tip: '授权手机号后参与抽奖',
      redirect: '/pages/lottery/lottery'
    })
    if (!ok) return
    const data = store.read()
    if (this.data.todayLeft != null && this.data.todayLeft <= 0) {
      wx.showToast({ title: '今日次数已用完', icon: 'none' })
      return
    }
    if (data.points < this.data.cost) {
      wx.showToast({ title: '乐豆不够', icon: 'none' })
      return
    }
    if (!(this.data.pool || []).length) {
      wx.showToast({ title: '奖池未配置', icon: 'none' })
      return
    }

    this.setData({ spinning: true, winShow: false, loseShow: false })
    this.startBeadChase()
    this.startCruise()

    const actionId = `draw_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const drawClientId = data.openid || data.clientId
    let payload = null
    let failMsg = ''
    if (this.online) {
      const remoteResult = await remote.draw(drawClientId, actionId)
      if (remoteResult && remoteResult.ok === false) {
        failMsg = remoteResult.msg || '抽奖失败'
      } else if (remoteResult && remoteResult.prize) {
        payload = {
          actionId,
          cost: remoteResult.cost != null ? remoteResult.cost : this.data.cost,
          prize: remoteResult.prize,
          todayLeft: remoteResult.todayLeft,
          todayUsed: remoteResult.todayUsed,
          dailyLimit: remoteResult.dailyLimit,
          points: remoteResult.points
        }
      } else {
        failMsg = '开奖失败，请稍后重试'
      }
    } else {
      failMsg = '未连接后台，暂不可抽奖'
    }

    if (!payload) {
      this.stopCruise()
      this.stopTimers()
      this.setData({ spinning: false })
      wx.showToast({ title: failMsg || '抽奖失败', icon: 'none' })
      return
    }

    const idx = this.indexForPrize(payload.prize)
    await this.animateTo(this.targetRotate(idx))
    this.stopTimers()

    const settled = store.settleLottery(payload)
    const nextLeft =
      payload.todayLeft != null
        ? Number(payload.todayLeft)
        : Math.max(0, (this.data.todayLeft != null ? this.data.todayLeft : this.data.dailyLimit) - 1)
    const win = this.isWin(payload.prize)
    const prizeImage =
      payload.prize.image ||
      ((this.data.pool.find((p) => String(p.id) === String(payload.prize.id)) || {}).image || '')

    this.setData({
      spinning: false,
      points: store.read().points,
      todayLeft: nextLeft,
      todayLeftLabel: `${nextLeft}/${payload.dailyLimit || this.data.dailyLimit}`,
      winShow: win,
      loseShow: !win,
      winPrize: win
        ? { name: payload.prize.name || settled.message || '奖品', image: prizeImage }
        : { name: '', image: '' }
    })
  }
})
