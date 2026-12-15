const catalog = require('../../utils/catalog')
const calendar = require('../../utils/calendar')
const media = require('../../utils/media')
const remote = require('../../utils/lddRemote')
const api = require('../../utils/remote')
const store = require('../../utils/store')

async function trackBless(tplId, action) {
  if (!tplId || !action) return
  try {
    await store.ready()
    await api.invoke('/api/bless/track', 'POST', { tplId, action })
  } catch (_) {}
}

const THEME = {
  dawn: ['#f6c98a', '#e07a4c'],
  sun: ['#ffe08a', '#f0a202'],
  night: ['#314e89', '#17233f'],
  rose: ['#e7a0b4', '#9d3d5d'],
  term: ['#8fbf8a', '#2f6b4f'],
  fest: ['#f08a7a', '#b42318'],
  birth: ['#f3c6d6', '#c2416b'],
  gift: ['#d9c4f0', '#6d4aa8']
}

Page({
  data: {
    tpl: null,
    lineIndex: 0,
    line: '',
    photo: '',
    dateText: '',
    lunarText: ''
  },

  async onLoad(query) {
    await remote.pull()
    const list = catalog.blessingList()
    const index = Math.max(0, list.findIndex((item) => item.id === query.id))
    const day = calendar.today()
    this.list = list
    this.index = index
    this.setData({
      dateText: `${day.year}年${day.month}月${day.day}日 ${day.week}`,
      lunarText: `${day.lunarText}${day.jieqi ? ' · ' + day.jieqi : ''}`
    })
    this.show(index)
    if (this.list[index] && this.list[index].id) trackBless(this.list[index].id, 'use')
  },

  show(index) {
    const tpl = this.list[index]
    this.index = index
    this.setData({ tpl, lineIndex: 0, line: tpl.lines[0], photo: tpl.image || '' })
  },

  markShare(event) {
    const kind = event.currentTarget.dataset.share
    const tpl = this.data.tpl
    if (!tpl) return
    trackBless(tpl.id, 'share_btn')
    if (kind === 'group') trackBless(tpl.id, 'share_group')
    else trackBless(tpl.id, 'share_friend')
  },

  cycleLine() {
    const next = (this.data.lineIndex + 1) % this.data.tpl.lines.length
    this.setData({ lineIndex: next, line: this.data.tpl.lines[next] })
  },

  nextTpl() {
    this.show((this.index + 1) % this.list.length)
  },

  async addPhoto() {
    try {
      const photo = await media.chooseImage()
      this.setData({ photo })
    } catch (err) {
      /* 取消选择 */
    }
  },

  copyLine() {
    wx.setClipboardData({ data: this.data.line })
  },

  async saveImage() {
    wx.showLoading({ title: '生成中' })
    try {
      const path = await this.draw()
      await media.saveToAlbum(path)
      if (this.data.tpl) trackBless(this.data.tpl.id, 'save')
      wx.showToast({ title: '已保存到相册' })
    } catch (err) {
      wx.showToast({ title: '没能保存', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  draw() {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery().select('#card').fields({ node: true, size: true }).exec(async (res) => {
        try {
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const dpr = wx.getWindowInfo().pixelRatio || 2
          const width = 320
          const height = 460
          canvas.width = width * dpr
          canvas.height = height * dpr
          ctx.scale(dpr, dpr)
          const colors = THEME[this.data.tpl.theme] || THEME.dawn
          const gradient = ctx.createLinearGradient(0, 0, width, height)
          gradient.addColorStop(0, colors[0])
          gradient.addColorStop(1, colors[1])
          ctx.fillStyle = gradient
          ctx.fillRect(0, 0, width, height)
          if (this.data.photo) {
            const image = canvas.createImage()
            await new Promise((done, fail) => {
              image.onload = done
              image.onerror = fail
              image.src = this.data.photo
            })
            ctx.drawImage(image, 0, 0, width, height)
            ctx.fillStyle = 'rgba(0,0,0,.35)'
            ctx.fillRect(0, 0, width, height)
          }
          ctx.fillStyle = '#fff'
          ctx.font = '16px sans-serif'
          ctx.fillText(this.data.tpl.kicker, 24, 64)
          ctx.font = 'bold 36px sans-serif'
          ctx.fillText(this.data.tpl.title, 24, 112)
          ctx.font = '18px sans-serif'
          this.wrap(ctx, this.data.line, 272).forEach((text, i) => {
            ctx.fillText(text, 24, 250 + i * 30)
          })
          ctx.font = '14px sans-serif'
          ctx.fillText(this.data.dateText, 24, 410)
          ctx.fillText(this.data.lunarText, 24, 432)
          wx.canvasToTempFilePath({
            canvas,
            destWidth: width * dpr,
            destHeight: height * dpr,
            success: (file) => resolve(file.tempFilePath),
            fail: reject
          })
        } catch (err) {
          reject(err)
        }
      })
    })
  },

  wrap(ctx, text, max) {
    const lines = []
    let current = ''
    text.split('').forEach((char) => {
      if (ctx.measureText(current + char).width > max) {
        lines.push(current)
        current = char
      } else current += char
    })
    if (current) lines.push(current)
    return lines.slice(0, 4)
  },

  onShareAppMessage() {
    const tpl = this.data.tpl
    if (tpl && tpl.id) trackBless(tpl.id, 'share_friend')
    return {
      title: this.data.line || '乐多多祝福',
      path: `/pages/bless-detail/bless-detail?id=${tpl ? tpl.id : ''}`
    }
  },

  onShareTimeline() {
    const tpl = this.data.tpl
    if (tpl && tpl.id) trackBless(tpl.id, 'share_timeline')
    return {
      title: this.data.line || '乐多多祝福',
      query: tpl && tpl.id ? `id=${tpl.id}` : ''
    }
  }
})
