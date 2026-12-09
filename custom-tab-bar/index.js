Component({
  data: {
    selected: 0,
    list: [
      { pagePath: '/pages/home/home', text: '首页', key: 'home' },
      { pagePath: '/pages/memo/memo', text: '备忘', key: 'memo' },
      { pagePath: '/pages/bless/bless', text: '祝福', key: 'bless' },
      { pagePath: '/pages/mood/mood', text: '心情', key: 'mood' },
      { pagePath: '/pages/mine/mine', text: '我的', key: 'mine' }
    ]
  },
  methods: {
    switchTab(event) {
      const index = Number(event.currentTarget.dataset.index)
      const url = this.data.list[index].pagePath
      wx.switchTab({ url })
    }
  }
})
