Component({
  properties: {
    list: { type: Array, value: [] }
  },

  data: {
    openId: '',
    dragId: '',
    dragX: 0,
    actionW: 140
  },

  lifetimes: {
    attached() {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      this.setData({ actionW: Math.round(260 * info.windowWidth / 750) })
    }
  },

  methods: {
    swipeStart(event) {
      if (event.currentTarget.dataset.kind !== 'memo') return
      const touch = event.touches[0]
      this.sx = touch.clientX
      this.sy = touch.clientY
      this.sid = event.currentTarget.dataset.id
      this.lock = ''
      this.moved = false
    },

    swipeMove(event) {
      if (!this.sid || event.currentTarget.dataset.id !== this.sid) return
      const touch = event.touches[0]
      const dx = touch.clientX - this.sx
      const dy = touch.clientY - this.sy
      if (!this.lock) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
        this.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      }
      if (this.lock !== 'x') return
      this.moved = true
      const base = this.data.openId === this.sid ? -this.data.actionW : 0
      let next = base + dx
      if (next > 0) next = 0
      if (next < -this.data.actionW) next = -this.data.actionW
      this.setData({ dragId: this.sid, dragX: next })
    },

    swipeEnd() {
      if (this.lock !== 'x') {
        this.setData({ dragId: '', dragX: 0 })
        this.sid = ''
        return
      }
      const open = this.data.dragX < -this.data.actionW / 2
      this.setData({
        openId: open ? this.sid : '',
        dragId: '',
        dragX: 0
      })
      this.sid = ''
      this.lock = ''
    },

    onRowTap(event) {
      if (this.moved) {
        this.moved = false
        return
      }
      if (this.data.openId && this.data.openId === event.currentTarget.dataset.id) {
        this.setData({ openId: '' })
      }
    },

    finish(event) {
      this.setData({ openId: '', dragId: '', dragX: 0 })
      this.triggerEvent('finish', {
        noteId: event.currentTarget.dataset.note,
        itemId: event.currentTarget.dataset.item
      })
    },

    cancel(event) {
      this.setData({ openId: '', dragId: '', dragX: 0 })
      this.triggerEvent('cancel', {
        noteId: event.currentTarget.dataset.note,
        itemId: event.currentTarget.dataset.item
      })
    },

    remove(event) {
      this.setData({ openId: '', dragId: '', dragX: 0 })
      this.triggerEvent('remove', {
        noteId: event.currentTarget.dataset.note,
        itemId: event.currentTarget.dataset.item
      })
    }
  }
})
