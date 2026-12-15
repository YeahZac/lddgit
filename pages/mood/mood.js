const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')
const authSession = require('../../utils/authSession')

function formatTime(time) {
  const date = new Date(time)
  const diff = Date.now() - time
  if (diff < 3600000) return '刚刚'
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

Page({
  data: { moods: [{ id: 'all', name: '全部' }].concat(catalog.moodList()), mood: 'all', posts: [] },

  async onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 })
    }
    await store.ready()
    await remote.pull()
    this.setData({ moods: [{ id: 'all', name: '全部' }].concat(catalog.moodList()) })
    this.load()
  },

  load() {
    const mood = this.data.mood
    const posts = store.read().posts
      .filter((item) => mood === 'all' || item.mood === mood)
      .map((item) => {
        const avatar = String(item.avatar || '').trim()
        return Object.assign({}, item, {
          timeText: formatTime(item.time),
          avatarUrl: avatar || '/assets/ui/avatar-default.png'
        })
      })
    this.setData({ posts })
  },

  async gate(tip, redirect) {
    return authSession.ensureAuthed({
      tip: tip || '授权手机号后使用心情',
      redirect: redirect || '/pages/mood/mood'
    })
  },

  filter(event) {
    this.setData({ mood: event.currentTarget.dataset.id })
    this.load()
  },

  async like(event) {
    const ok = await this.gate('授权手机号后点赞')
    if (!ok) return
    await store.toggleLike(event.currentTarget.dataset.id)
    this.load()
  },

  async remove(event) {
    const id = event.currentTarget.dataset.id
    const ok = await this.gate('授权手机号后删除心情')
    if (!ok) return
    wx.showModal({
      title: '删除这条心情？',
      success: async (res) => {
        if (!res.confirm) return
        await store.removePost(id)
        this.load()
      }
    })
  },

  async publish() {
    const url = '/pages/mood-edit/mood-edit'
    const ok = await this.gate('授权手机号后发布心情', url)
    if (!ok) return
    wx.navigateTo({ url })
  }
})
