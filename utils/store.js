const catalog = require('./catalog.js')
const remote = require('./remote')

const KEY = 'ldd_v1'
const GAINS = catalog.CHECKIN_GAINS

function ymd(date) {
  const d = date instanceof Date ? date : new Date(date)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function yesterday() {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return ymd(d)
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function blank() {
  return {
    profile: {
      nickName: '乐多多用户',
      signature: '把今天过清楚',
      avatar: '',
      phone: ''
    },
    points: 100,
    checkin: { last: '', streak: 0 },
    coupons: [],
    orders: [],
    address: null,
    notes: [],
    countdowns: [],
    posts: [],
    stock: {},
    ledger: [
      {
        id: 'welcome',
        title: '新用户见面礼',
        delta: 100,
        time: Date.now()
      }
    ]
  }
}

let cache = null

function readStored() {
  let data = null
  try {
    data = wx.getStorageSync(KEY)
  } catch (err) {
    data = null
  }
  if (!data || !data.profile) data = blank()
  catalog.GOODS.forEach((goods) => {
    if (typeof data.stock[goods.id] !== 'number') data.stock[goods.id] = goods.stock
  })
  return data
}

function write(data) {
  wx.setStorageSync(KEY, data)
  cache = data
  return data
}

function read() {
  if (remote.enabled()) {
    if (!cache) cache = blank()
    return cache
  }
  if (!cache) cache = readStored()
  return cache
}

async function commit(path, body) {
  try {
    const res = await remote.request(path, 'POST', body || {})
    if (res.data) cache = res.data
    return res
  } catch (err) {
    return { ok: false, message: '网络不好，请稍后再试' }
  }
}

async function ready() {
  if (!remote.enabled()) {
    cache = null
    return ensure()
  }
  try {
    const res = await remote.request('/api/state', 'GET')
    cache = res.data
    return cache
  } catch (err) {
    cache = null
    return ensure()
  }
}

function ensure() {
  return write(read())
}

function addLedger(data, title, delta) {
  data.ledger.unshift({ id: uid('lg'), title, delta, time: Date.now() })
  data.points += delta
}

function checkinView(data) {
  const today = ymd(new Date())
  const checked = data.checkin.last === today
  const streak = data.checkin.streak || 0
  const continued = data.checkin.last === yesterday()
  const slot = checked ? (streak - 1) % GAINS.length : (continued ? streak % GAINS.length : 0)
  const doneUntil = checked ? slot : (continued ? streak % GAINS.length : 0)
  const week = GAINS.map((value, index) => ({
    dayNo: index + 1,
    gain: value,
    done: index < doneUntil || (checked && index === slot),
    current: index === slot
  }))
  return { checked, streak: checked || continued ? streak : 0, gain: GAINS[slot], week }
}

async function doCheckin() {
  if (remote.enabled()) return commit('/api/checkin', {})
  const data = read()
  const view = checkinView(data)
  if (view.checked) return { ok: false, message: '今天已经签过了', data }
  const today = ymd(new Date())
  data.checkin.streak = data.checkin.last === yesterday() ? data.checkin.streak + 1 : 1
  data.checkin.last = today
  addLedger(data, `连续签到 ${data.checkin.streak} 天`, view.gain)
  write(data)
  return { ok: true, message: `+${view.gain} 乐豆`, gain: view.gain, data }
}

function couponCards(data) {
  return catalog.COUPONS.map((coupon) => {
    const owned = data.coupons.find((item) => item.id === coupon.id && !item.used)
    const used = data.coupons.find((item) => item.id === coupon.id && item.used)
    return Object.assign({}, coupon, {
      owned: !!owned,
      used: !!used && !owned
    })
  })
}

async function claimCoupon(id) {
  if (remote.enabled()) return commit('/api/coupons/claim', { id })
  const data = read()
  const coupon = catalog.findCoupon(id)
  if (!coupon) return { ok: false, message: '券不存在' }
  if (data.coupons.some((item) => item.id === id && !item.used)) {
    return { ok: false, message: '这张券还没用' }
  }
  data.coupons.unshift({ id, claimedAt: Date.now(), used: false, orderId: '' })
  write(data)
  return { ok: true, message: '已放入卡包' }
}

function usableCoupons(data, goods) {
  return data.coupons
    .filter((item) => !item.used)
    .map((item) => catalog.findCoupon(item.id))
    .filter((coupon) => catalog.couponFits(coupon, goods))
}

function quote(goodsId, couponId) {
  const goods = catalog.findGoods(goodsId)
  const coupon = couponId ? catalog.findCoupon(couponId) : null
  if (!goods) return null
  const fit = coupon && catalog.couponFits(coupon, goods)
  const off = fit ? coupon.off : 0
  return {
    goods,
    coupon: fit ? coupon : null,
    off,
    pay: Math.max(goods.points - off, 0)
  }
}

async function exchange(payload) {
  if (remote.enabled()) return commit('/api/exchange', payload)
  const data = read()
  const priced = quote(payload.goodsId, payload.couponId)
  if (!priced) return { ok: false, message: '商品不存在' }
  const left = data.stock[priced.goods.id]
  if (!left) return { ok: false, message: '今天换完了' }
  if (data.points < priced.pay) return { ok: false, message: '乐豆不够，先去签到' }
  const address = payload.address || data.address
  if (!address || !address.name || !/^1\d{10}$/.test(address.phone || '') || !address.detail) {
    return { ok: false, message: '请填写收货人和 11 位手机号、详细地址' }
  }
  data.address = address
  data.stock[priced.goods.id] = left - 1
  addLedger(data, `兑换${priced.goods.name}`, -priced.pay)
  if (priced.coupon) {
    const owned = data.coupons.find((item) => item.id === priced.coupon.id && !item.used)
    if (owned) owned.used = true
  }
  const order = {
    id: uid('od'),
    goodsId: priced.goods.id,
    name: priced.goods.name,
    spec: priced.goods.spec,
    cover: priced.goods.cover,
    pay: priced.pay,
    off: priced.off,
    address,
    status: '待发货',
    time: Date.now()
  }
  data.orders.unshift(order)
  write(data)
  return { ok: true, message: '兑换成功，等待发货', order }
}

function countdownWhen(item) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const source = new Date(item.date.replace(/-/g, '/'))
  let target = source
  if (item.repeat) {
    target = new Date(today.getFullYear(), source.getMonth(), source.getDate())
    if (target < today) target = new Date(today.getFullYear() + 1, source.getMonth(), source.getDate())
  }
  target.setHours(0, 0, 0, 0)
  const days = Math.round((target.getTime() - today.getTime()) / 86400000)
  return { days, when: ymd(target) }
}

function decorateCountdown(item) {
  const when = countdownWhen(item)
  let label = '就是今天'
  if (when.days > 0) label = '还有'
  if (when.days < 0) label = '已过'
  return Object.assign({}, item, when, { label, abs: Math.abs(when.days) })
}

function listCountdowns() {
  return read().countdowns.map(decorateCountdown).sort((a, b) => {
    if (a.days >= 0 && b.days < 0) return -1
    if (a.days < 0 && b.days >= 0) return 1
    return Math.abs(a.days) - Math.abs(b.days)
  })
}

async function saveCountdown(input) {
  if (remote.enabled()) return commit('/api/countdowns/save', input)
  const data = read()
  const item = {
    id: input.id || uid('cd'),
    title: (input.title || '').trim(),
    date: input.date,
    repeat: !!input.repeat,
    note: (input.note || '').trim()
  }
  if (!item.title || !item.date) return { ok: false, message: '请填写名称和日期' }
  const index = data.countdowns.findIndex((row) => row.id === item.id)
  if (index >= 0) data.countdowns.splice(index, 1, item)
  else data.countdowns.unshift(item)
  write(data)
  return { ok: true, item }
}

async function removeCountdown(id) {
  if (remote.enabled()) return commit('/api/countdowns/remove', { id })
  const data = read()
  data.countdowns = data.countdowns.filter((item) => item.id !== id)
  write(data)
}

async function saveNote(input) {
  if (remote.enabled()) return commit('/api/notes/save', input)
  const data = read()
  const item = {
    id: input.id || uid('nt'),
    title: (input.title || '').trim() || '未命名便签',
    content: (input.content || '').trim(),
    image: input.image || '',
    remind: input.remind || '',
    updatedAt: Date.now()
  }
  const index = data.notes.findIndex((row) => row.id === item.id)
  if (index >= 0) data.notes.splice(index, 1, item)
  else data.notes.unshift(item)
  write(data)
  return { ok: true, item }
}

async function removeNote(id) {
  if (remote.enabled()) return commit('/api/notes/remove', { id })
  const data = read()
  data.notes = data.notes.filter((item) => item.id !== id)
  write(data)
}

async function savePost(input) {
  if (remote.enabled()) return commit('/api/posts/save', input)
  const data = read()
  const mood = catalog.MOODS.find((item) => item.id === input.mood) || catalog.MOODS[0]
  if (!(input.text || '').trim() && !input.image) return { ok: false, message: '写一句，或放一张图' }
  const item = {
    id: uid('md'),
    mood: mood.id,
    moodName: mood.name,
    color: mood.color,
    text: (input.text || '').trim(),
    image: input.image || '',
    likes: 0,
    liked: false,
    nickName: data.profile.nickName,
    avatar: data.profile.avatar,
    time: Date.now()
  }
  data.posts.unshift(item)
  write(data)
  return { ok: true, item }
}

async function toggleLike(id) {
  if (remote.enabled()) return commit('/api/posts/like', { id })
  const data = read()
  const post = data.posts.find((item) => item.id === id)
  if (!post) return
  post.liked = !post.liked
  post.likes += post.liked ? 1 : -1
  if (post.likes < 0) post.likes = 0
  write(data)
}

async function removePost(id) {
  if (remote.enabled()) return commit('/api/posts/remove', { id })
  const data = read()
  data.posts = data.posts.filter((item) => item.id !== id)
  write(data)
}

async function updateProfile(partial) {
  if (remote.enabled()) return commit('/api/profile', partial)
  const data = read()
  data.profile = Object.assign({}, data.profile, partial)
  write(data)
  return data.profile
}

async function saveAddress(address) {
  if (remote.enabled()) return commit('/api/address', address)
  const data = read()
  data.address = address
  write(data)
}

function nearestCountdown() {
  const list = listCountdowns().filter((item) => item.days >= 0)
  return list[0] || null
}

function goodsView(keyword) {
  const data = read()
  const text = (keyword || '').trim()
  return catalog.GOODS.filter((goods) => !text || `${goods.name}${goods.spec}`.indexOf(text) >= 0).map((goods) => {
    const end = catalog.saleEnd(goods.cycleHours)
    return Object.assign({}, goods, {
      left: data.stock[goods.id],
      end,
      remain: catalog.remainText(end)
    })
  })
}

module.exports = {
  ensure,
  ready,
  read,
  checkinView,
  doCheckin,
  couponCards,
  claimCoupon,
  usableCoupons,
  quote,
  exchange,
  listCountdowns,
  saveCountdown,
  removeCountdown,
  saveNote,
  removeNote,
  savePost,
  toggleLike,
  removePost,
  updateProfile,
  saveAddress,
  nearestCountdown,
  goodsView,
  ymd
}
