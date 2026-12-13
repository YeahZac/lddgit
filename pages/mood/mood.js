const store = require('../../utils/store')
const catalog = require('../../utils/catalog')
const remote = require('../../utils/lddRemote')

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
        const nick = String(item.nickName || '乐')
        return Object.assign({}, item, {
          timeText: formatTime(item.time),
          nickLetter: nick.slice(0, 1) || '乐'
        })
      })
    this.setData({ posts })
  },

  filter(event) {
    this.setData({ mood: event.currentTarget.dataset.id })
    this.load()
  },

  async like(event) {
    await store.toggleLike(event.currentTarget.dataset.id)
    this.load()
  },

  remove(event) {
    const id = event.currentTarget.dataset.id
    wx.showModal({
      title: '删除这条心情？',
      success: async (res) => {
        if (!res.confirm) return
        await store.removePost(id)
        this.load()
      }
    })
  },

  publish() {
    wx.navigateTo({ url: '/pages/mood-edit/mood-edit' })
  }
})
