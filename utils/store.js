const catalog = require('./catalog.js')
const remote = require('./remote')

const KEY = 'ldd_v1'
function gains() {
  return catalog.gainList()
}

/** 统一用上海自然日，与服务器签到切日一致（过 00:00 才算新一天） */
function ymd(date) {
  const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date)
  if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d)
    } catch (_) {}
  }
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function yesterday(from) {
  const today = ymd(from == null ? Date.now() : from)
  const noon = Date.parse(`${today}T12:00:00+08:00`)
  if (Number.isFinite(noon)) return ymd(new Date(noon - 24 * 60 * 60 * 1000))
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
    points: catalog.homeCopy().welcomePoints,
    checkin: { last: '', streak: 0 },
    coupons: [],
    bendCoupons: [],
    channel: { code: '', organizationId: 0, organizationName: '' },
    orders: [],
    address: null,
    notes: [],
    steps: { date: '', count: 0, claimed: [] },
    countdowns: [],
    posts: [],
    stock: {},
    ledger: [
      {
        id: 'welcome',
        title: '新用户见面礼',
        delta: catalog.homeCopy().welcomePoints,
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
  catalog.goodsList().forEach((goods) => {
    if (typeof data.stock[goods.id] !== 'number') data.stock[goods.id] = goods.stock
  })
  if (!data.clientId) data.clientId = uid('u')
  if (!Array.isArray(data.lotteryApplied)) data.lotteryApplied = []
  if (!Array.isArray(data.bendCoupons)) data.bendCoupons = []
  if (!data.channel) data.channel = { code: '', organizationId: 0, organizationName: '' }
  data.notes = (data.notes || []).map(normalizeNote)
  if (!data.steps) data.steps = { date: '', count: 0, claimed: [] }
  return data
}

const NOTE_TITLE_PRESETS = ['重要待办', '紧急待办', '日常待办', '生活待办']
const NOTE_BG_COLORS = [
  '#FFF6C8',
  '#FFDADA',
  '#FFE6C4',
  '#D6F0D8',
  '#D2E8FF',
  '#EBD6F5',
  '#EEEEEE',
  '#D4F3F6'
]

function normalizeNoteBgColor(raw) {
  const value = String(raw || '').trim().toUpperCase()
  if (NOTE_BG_COLORS.indexOf(value) >= 0) return value
  if (/^#[0-9A-F]{6}$/.test(value)) return value
  return NOTE_BG_COLORS[0]
}

function normalizeNote(item) {
  const lines = String(item.content || '').split('\n').map((text) => text.trim()).filter(Boolean)
  const own = Array.isArray(item.items) && item.items.some((row) => row.remindAt)
  const fallback = !own && (item.remindDate || item.remind)
    ? `${item.remindDate || item.remind} ${item.remindTime || '09:00'}`.trim()
    : ''
  const items = Array.isArray(item.items) && item.items.length
    ? item.items.map((row, index) => ({
      id: row.id || `${item.id}_${index}`,
      text: row.text || '',
      done: !!row.done,
      countOff: !!row.countOff,
      remindAt: row.remindAt || fallback
    }))
    : lines.map((text, index) => ({ id: `${item.id}_${index}`, text, done: false, remindAt: fallback }))
  const firstRemind = items.map((row) => row.remindAt).filter(Boolean).sort()[0] || ''
  return Object.assign({}, item, {
    items,
    bgColor: normalizeNoteBgColor(item.bgColor || item.bg_color || item.color),
    remindDate: firstRemind.slice(0, 10),
    remindTime: firstRemind.slice(11, 16),
    createdAt: item.createdAt || item.updatedAt || Date.now()
  })
}

function hydrateState(raw) {
  const data = raw && typeof raw === 'object' ? raw : blank()
  if (!data.profile) data.profile = blank().profile
  if (!Array.isArray(data.notes)) data.notes = []
  data.notes = data.notes.map(normalizeNote)
  if (!Array.isArray(data.countdowns)) data.countdowns = []
  if (!Array.isArray(data.bendCoupons)) data.bendCoupons = []
  if (!data.channel) data.channel = { code: '', organizationId: 0, organizationName: '' }
  if (!data.clientId) data.clientId = uid('u')
  return data
}

function write(data) {
  const next = hydrateState(data)
  wx.setStorageSync(KEY, next)
  cache = next
  return next
}

function read() {
  if (remote.enabled()) {
    if (!cache) cache = hydrateState(blank())
    return cache
  }
  if (!cache) cache = readStored()
  return cache
}

async function commit(path, body) {
  try {
    const res = await remote.invoke(path, 'POST', body || {})
    if (res && res.data) cache = hydrateState(res.data)
    return res || { ok: false, message: '请求失败' }
  } catch (err) {
    return { ok: false, message: (err && err.message) || '网络不好，请稍后再试' }
  }
}

async function ready() {
  // 先保证本机有 clientId，再登录拿 token，再拉远端状态
  if (!cache) {
    try {
      cache = readStored()
    } catch (_) {
      cache = blank()
    }
    write(cache)
  }
  if (!remote.enabled()) {
    return ensure()
  }
  try {
    const login = await remote.ensureLogin(false)
    if (login && login.openid) {
      cache.openid = login.openid
      try {
        wx.setStorageSync(KEY, cache)
      } catch (_) {}
    }
    const res = await remote.invoke('/api/state', 'GET')
    if (res && res.status === 401) {
      await remote.ensureLogin(true)
      const retry = await remote.invoke('/api/state', 'GET')
      if (retry && retry.ok && retry.data) {
        cache = hydrateState(retry.data)
        if (login && login.openid) cache.openid = login.openid
        try {
          wx.setStorageSync(KEY, cache)
        } catch (_) {}
        return cache
      }
    }
    if (res && res.ok && res.data) {
      cache = hydrateState(res.data)
      if (login && login.openid) cache.openid = login.openid
      try {
        const authSession = require('./authSession')
        if (cache.profile) authSession.syncFromProfile(cache.profile)
        else if (login && login.profile) authSession.syncFromProfile(login.profile)
      } catch (_) {}
      try {
        wx.setStorageSync(KEY, cache)
      } catch (_) {}
      return cache
    }
  } catch (_) {}
  return ensure()
}

function ensure() {
  return write(read())
}

function addLedger(data, title, delta) {
  data.ledger.unshift({ id: uid('lg'), title, delta, time: Date.now() })
  data.points += delta
}

function truncateLabel(text, max = 5) {
  const s = String(text || '').trim()
  if (!s) return ''
  const chars = [...s]
  if (chars.length <= max) return s
  return `${chars.slice(0, max).join('')}…`
}

function checkinView(data) {
  const today = ymd(new Date())
  const last = String((data.checkin && data.checkin.last) || '').trim()
  const checked = !!last && last === today
  const streak = data.checkin.streak || 0
  const continued = last === yesterday()
  const pointsName = (catalog.homeCopy() || {}).pointsName || '乐豆'
  const gifts = typeof catalog.giftList === 'function' ? catalog.giftList() : gains().map((points, i) => ({
    day: i + 1, type: 'points', name: `${points} ${pointsName}`, points, goodsId: '', image: ''
  }))
  const cycle = Math.max(1, gifts.length)
  const slot = checked ? (streak - 1) % cycle : (continued ? streak % cycle : 0)
  const doneUntil = checked ? slot + 1 : (continued ? streak % cycle : 0)
  const gift = gifts[slot] || gifts[0]
  const goodsMap = {}
  ;(typeof catalog.goodsList === 'function' ? catalog.goodsList() : []).forEach((g) => {
    if (g && g.id) goodsMap[g.id] = g
  })
  const week = gifts.map((item, index) => {
    const isGift = item.type === 'goods'
    const pts = item.type === 'points' ? Number(item.points) || 0 : 0
    let displayLabel = isGift
      ? truncateLabel(item.name || '礼品', 5)
      : `${pointsName}+${pts}`
    if (!String(displayLabel || '').trim()) {
      displayLabel = isGift ? '礼品' : `${pointsName}+${pts || 0}`
    }
    const todaySlot = index === slot && !checked
    const done = index < doneUntil || (checked && index === slot)
    const goodsImg = isGift && item.goodsId && goodsMap[item.goodsId] ? (goodsMap[item.goodsId].image || '') : ''
    const image = item.image || goodsImg || ''
    return {
      dayNo: index + 1,
      gain: pts,
      label: displayLabel,
      displayLabel,
      name: item.name || '',
      type: item.type || 'points',
      isGift,
      image,
      icon: isGift ? image : '/assets/ui/ico-coin.jpg',
      done,
      current: todaySlot,
      today: todaySlot,
      dim: !done && !todaySlot
    }
  })
  const todayLabel = gift
    ? (gift.type === 'goods'
      ? truncateLabel(gift.name || '礼品', 8)
      : `${pointsName}+${Number(gift.points) || 0}`)
    : ''
  const ctaText = checked
    ? '今日已签到'
    : (todayLabel ? `签到 ${todayLabel}` : '签到')
  return {
    checked,
    streak: checked || continued ? streak : 0,
    gain: gift && gift.type === 'points' ? Number(gift.points) || 0 : 0,
    gift,
    giftLabel: (gift && gift.name) || '',
    todayLabel,
    ctaText,
    week
  }
}

async function doCheckin() {
  if (remote.enabled()) return commit('/api/checkin', {})
  const data = read()
  const view = checkinView(data)
  if (view.checked) return { ok: false, message: '今天已经签过了，请明天 0 点后再来', checked: true, data }
  const today = ymd(new Date())
  data.checkin.streak = String(data.checkin.last || '') === yesterday() ? data.checkin.streak + 1 : 1
  data.checkin.last = today
  const gain = view.gain || 0
  addLedger(data, `连续签到第 ${(data.checkin.streak - 1) % Math.max(1, view.week.length) + 1} 天`, gain)
  write(data)
  return {
    ok: true,
    message: view.giftLabel ? `获得 ${view.giftLabel}` : `+${gain} 乐豆`,
    gain,
    gift: view.gift,
    data
  }
}

function couponCards(data) {
  return catalog.couponList().map((coupon) => {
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

function openidOf() {
  const data = read()
  return data.openid || data.clientId || ''
}

async function apiJson(path, method, body) {
  const res = await remote.invoke(path, method || 'GET', body || {})
  if (!res.ok) {
    const err = new Error(res.message || '请求失败')
    throw err
  }
  return { code: 0, data: res.data, ...res }
}

const PENDING_CHANNEL_KEY = 'ldd_pending_channel'

function rememberPendingChannel(input = {}) {
  const payload = {
    code: String(input.code || '').trim(),
    organizationId: Number(input.organizationId) || 0,
    organizationName: String(input.organizationName || input.channel || '').trim()
  }
  if (!payload.code && !payload.organizationId) return
  try {
    wx.setStorageSync(PENDING_CHANNEL_KEY, payload)
  } catch (_) {}
}

function readPendingChannel() {
  try {
    const raw = wx.getStorageSync(PENDING_CHANNEL_KEY)
    if (!raw || typeof raw !== 'object') return null
    return raw
  } catch (_) {
    return null
  }
}

function clearPendingChannel() {
  try {
    wx.removeStorageSync(PENDING_CHANNEL_KEY)
  } catch (_) {}
}

async function bindChannel(input) {
  const data = read()
  const payload = Object.assign({}, input || {})
  if (payload.code || payload.organizationId) rememberPendingChannel(payload)
  try {
    const res = await apiJson('/api/channel/bind', 'POST', payload)
    const result = res.data || res
    if (result && result.ok) {
      data.channel = {
        code: payload.code || data.channel.code || '',
        organizationId: result.organizationId || 0,
        organizationName: result.organizationName || result.channel || ''
      }
      write(data)
      if (result.bound !== false && (data.channel.organizationId || data.channel.organizationName)) {
        clearPendingChannel()
      }
    }
    return result
  } catch (err) {
    if (!remote.enabled()) {
      data.channel = {
        code: (payload && payload.code) || '',
        organizationId: Number(payload && payload.organizationId) || 0,
        organizationName:
          (payload && (payload.organizationName || payload.channel)) || data.channel.organizationName || ''
      }
      write(data)
      clearPendingChannel()
      return { ok: true, bound: true, channel: data.channel.organizationName, message: '本机已记录渠道' }
    }
    return { ok: false, message: err.message || '渠道绑定失败' }
  }
}

/** 登录成功后补绑：扫渠道码/收款码时可能早于拿到 token */
async function flushPendingChannel() {
  const pending = readPendingChannel()
  if (!pending) return { ok: true, skipped: true }
  return bindChannel(pending)
}

async function claimBendCoupon(id) {
  try {
    if (remote.enabled()) {
      const res = await commit('/api/bend-coupons/claim', { id })
      return res
    }
    const res = await apiJson('/api/bend-coupons/claim', 'POST', { id })
    const result = res.data || res
    if (result && result.ok && result.claim) {
      const data = read()
      data.bendCoupons = (data.bendCoupons || []).filter((item) => item.couponId !== id || item.used)
      data.bendCoupons.unshift(result.claim)
      write(data)
    }
    return result
  } catch (err) {
    return { ok: false, message: err.message || '领取失败' }
  }
}

async function refreshBendCoupons() {
  try {
    const res = await apiJson('/api/bend-coupons/mine', 'GET')
    const list = (res.data && res.data.list) || res.list || []
    const data = read()
    data.bendCoupons = list
    write(data)
    return list
  } catch (_) {
    return read().bendCoupons || []
  }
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
    image: priced.goods.image || '',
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
  const previous = read().notes.find((row) => row.id === input.id)
  const items = (input.items || [])
    .map((row) => ({
      id: row.id || uid('ti'),
      text: String(row.text || '').replace(/^\s+|\s+$/g, ''),
      done: !!row.done,
      countOff: !!row.countOff,
      remindAt: row.remindAt || ''
    }))
    .filter((row) => row.text)
  const firstRemind = items.map((row) => row.remindAt).filter(Boolean).sort()[0] || ''
  const payload = {
    id: input.id || uid('nt'),
    title: (input.title || '').trim() || '未命名备忘',
    content: items.map((row) => row.text).join('\n'),
    items,
    image: input.image || '',
    bgColor: normalizeNoteBgColor(
      input.bgColor != null
        ? input.bgColor
        : previous
          ? previous.bgColor
          : NOTE_BG_COLORS[0]
    ),
    remind: firstRemind.slice(0, 10),
    remindDate: firstRemind.slice(0, 10),
    remindTime: firstRemind.slice(11, 16)
  }
  if (!(input.title || '').trim() && !items.length) {
    return { ok: false, message: '写一个标题，或加一条待办' }
  }
  if (remote.enabled()) {
    const res = await commit('/api/notes/save', payload)
    if (res && res.ok === false) return res
    return { ok: true, message: (res && res.message) || '已保存', item: (res && res.item) || payload, data: res && res.data }
  }
  const data = read()
  const item = Object.assign({}, payload, {
    createdAt: previous ? previous.createdAt : Date.now(),
    updatedAt: Date.now()
  })
  const index = data.notes.findIndex((row) => row.id === item.id)
  if (index >= 0) data.notes.splice(index, 1, item)
  else data.notes.unshift(item)
  write(data)
  return { ok: true, item }
}

function findMemoItem(noteId, itemId) {
  const data = read()
  const note = (data.notes || []).find((row) => row.id === noteId)
  if (!note) return null
  const row = (note.items || []).find((item) => item.id === itemId)
  if (!row) return null
  return { data, note, row }
}

function syncNoteRemind(note) {
  const firstRemind = (note.items || []).map((row) => row.remindAt).filter(Boolean).sort()[0] || ''
  note.content = (note.items || []).map((row) => row.text).join('\n')
  note.remind = firstRemind.slice(0, 10)
  note.remindDate = firstRemind.slice(0, 10)
  note.remindTime = firstRemind.slice(11, 16)
  note.updatedAt = Date.now()
}

async function toggleMemoItem(noteId, itemId) {
  const found = findMemoItem(noteId, itemId)
  if (!found) return { ok: false }
  found.row.done = !found.row.done
  syncNoteRemind(found.note)
  write(found.data)
  if (remote.enabled()) {
    return saveNote({
      id: found.note.id,
      title: found.note.title,
      items: found.note.items,
      image: found.note.image || '',
      bgColor: found.note.bgColor
    })
  }
  return { ok: true }
}

async function finishMemoItem(noteId, itemId) {
  const found = findMemoItem(noteId, itemId)
  if (!found) return { ok: false }
  found.row.done = true
  syncNoteRemind(found.note)
  write(found.data)
  if (remote.enabled()) {
    return saveNote({
      id: found.note.id,
      title: found.note.title,
      items: found.note.items,
      image: found.note.image || '',
      bgColor: found.note.bgColor
    })
  }
  return { ok: true }
}

async function hideMemoCountdown(noteId, itemId) {
  const found = findMemoItem(noteId, itemId)
  if (!found) return { ok: false }
  found.row.countOff = true
  syncNoteRemind(found.note)
  write(found.data)
  if (remote.enabled()) {
    return saveNote({
      id: found.note.id,
      title: found.note.title,
      items: found.note.items,
      image: found.note.image || '',
      bgColor: found.note.bgColor
    })
  }
  return { ok: true }
}

async function removeMemoItem(noteId, itemId) {
  const data = read()
  const note = (data.notes || []).find((row) => row.id === noteId)
  if (!note) return { ok: false }
  note.items = (note.items || []).filter((item) => item.id !== itemId)
  if (!note.items.length) {
    write(data)
    return removeNote(noteId)
  }
  syncNoteRemind(note)
  write(data)
  if (remote.enabled()) {
    return saveNote({
      id: note.id,
      title: note.title,
      items: note.items,
      image: note.image || '',
      bgColor: note.bgColor
    })
  }
  return { ok: true }
}

function stepTiers() {
  return catalog.stepTiers()
}

function todaySteps(data) {
  const today = ymd(new Date())
  const raw = data.steps || {}
  if (raw.date !== today) return { date: today, count: 0, claimed: [] }
  return { date: today, count: raw.count || 0, claimed: raw.claimed || [] }
}

function stepsView(data) {
  const state = todaySteps(data)
  const tiers = stepTiers()
  const claimed = (state.claimed || []).map((n) => Number(n))
  const next = tiers.find((tier) => claimed.indexOf(Number(tier.steps)) < 0)
  const target = Number(next ? next.steps : (tiers[tiers.length - 1] && tiers[tiers.length - 1].steps) || 3000) || 3000
  const count = Math.max(0, Number(state.count) || 0)
  const ready = !!(next && count >= Number(next.steps))
  const pct = !target ? 0 : Math.max(0, Math.min(100, Math.round((count / target) * 100)))
  return {
    count,
    target,
    pct,
    gain: next ? Number(next.gain) || 0 : 0,
    ready,
    done: !next,
    cta: !next ? '已兑完' : (ready ? `兑 ${next.gain} 豆` : (count ? `差 ${Math.max(0, target - count)} 步` : '同步后兑换'))
  }
}

async function setSteps(count, source, extra) {
  const data = read()
  const state = todaySteps(data)
  // 官方链：prepare 已落库 session_key，sync 只传密文（勿再带会顶掉 key 的 loginCode）
  const payload = {
    count: Math.max(0, Number(count) || 0),
    encryptedData: extra && extra.encryptedData,
    iv: extra && extra.iv
  }
  if (remote.enabled()) {
    try {
      const res = await commit('/api/steps/sync', payload)
      const body = (res && res.data && typeof res.data === 'object') ? res.data : (res || {})
      if (res && res.ok === false) {
        return { ok: false, message: (body && body.message) || res.message || '同步失败', view: stepsView(read()) }
      }
      if (body && body.ok === false) {
        return { ok: false, message: body.message || '同步失败', view: stepsView(read()) }
      }
      const syncedCount = body && body.count != null ? body.count : payload.count
      state.count = Math.max(0, Number(syncedCount) || 0)
      state.source = source || (payload.encryptedData ? 'werun' : '')
      data.steps = state
      write(data)
      return { ok: true, view: stepsView(read()), count: state.count }
    } catch (err) {
      return { ok: false, message: (err && err.message) || '同步失败', view: stepsView(read()) }
    }
  }
  // 无远端时仅本地演示；真机加密数据无法本地解密
  if (payload.encryptedData) {
    return { ok: false, message: '未配置后台，无法解密微信运动', view: stepsView(read()) }
  }
  state.count = payload.count
  state.source = source || ''
  data.steps = state
  write(data)
  return { ok: true, view: stepsView(read()), count: state.count }
}

function clearStepsLocal() {
  const data = read()
  data.steps = { date: ymd(new Date()), count: 0, claimed: [] }
  write(data)
  return stepsView(data)
}

async function claimSteps() {
  if (remote.enabled()) {
    const res = await commit('/api/steps/claim', {})
    if (res && res.ok === false) return res
    return {
      ok: true,
      message: (res && res.message) || '兑换成功',
      gain: res && res.gain,
      data: res && res.data
    }
  }
  const data = read()
  const state = todaySteps(data)
  const claimed = (state.claimed || []).map((n) => Number(n))
  const next = stepTiers().find((tier) => claimed.indexOf(Number(tier.steps)) < 0)
  if (!next) return { ok: false, message: '今日档位已兑完' }
  if (state.count < Number(next.steps)) {
    return { ok: false, message: `还差 ${Number(next.steps) - state.count} 步` }
  }
  state.claimed = claimed.concat(Number(next.steps))
  data.steps = state
  addLedger(data, `步数兑换 ${next.steps} 步`, next.gain)
  write(data)
  return { ok: true, message: `+${next.gain} ${catalog.homeCopy().pointsName}`, gain: next.gain }
}

async function removeNote(id) {
  const noteId = String(id || '').trim()
  if (!noteId) return { ok: false, message: '缺少备忘 id' }
  if (remote.enabled()) {
    const res = await commit('/api/notes/remove', { id: noteId })
    if (res && res.ok === false) return res
    // 兜底：即使回包未带全量 state，也本地移除
    if (cache && Array.isArray(cache.notes)) {
      cache.notes = cache.notes.filter((item) => item.id !== noteId)
      try {
        wx.setStorageSync(KEY, cache)
      } catch (_) {}
    }
    return { ok: true, message: (res && res.message) || '已删除' }
  }
  const data = read()
  data.notes = data.notes.filter((item) => item.id !== noteId)
  write(data)
  return { ok: true, message: '已删除' }
}

async function savePost(input) {
  if (remote.enabled()) return commit('/api/posts/save', input)
  const data = read()
  const moods = catalog.moodList()
  const mood = moods.find((item) => item.id === input.mood) || moods[0]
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

function settleLottery(result) {
  const data = read()
  const actionId = result && result.actionId
  const prize = result && result.prize
  if (!actionId || !prize) return { ok: false, message: '抽奖结果不完整' }
  if (!Array.isArray(data.lotteryApplied)) data.lotteryApplied = []
  if (data.lotteryApplied.indexOf(actionId) >= 0) return { ok: true, duplicate: true, message: '这次已经记过了' }
  // 服务端已扣豆/发奖时，本地只同步余额与幂等标记，避免重复入账
  const serverSettled = result.points != null
  const cost = Math.max(0, Number(result.cost) || 0)
  if (serverSettled) {
    data.points = Number(result.points) || 0
  } else {
    if (data.points < cost) return { ok: false, message: '乐豆不够' }
    if (cost) addLedger(data, '抽奖', -cost)
    if (prize.type === 'points' && Number(prize.value) > 0) addLedger(data, `抽中${prize.name}`, Number(prize.value))
  }
  if (prize.type === 'goods' && !serverSettled) {
    const goods = catalog.findGoods(prize.goodsId)
    data.orders.unshift({
      id: uid('od'),
      goodsId: prize.goodsId || '',
      name: prize.name,
      spec: goods ? goods.spec : '抽奖获得',
      cover: goods ? goods.cover : 'paper',
      image: goods ? (goods.image || '') : '',
      pay: 0,
      off: 0,
      address: data.address || { name: '待补充', phone: '', detail: '抽中的实物，请到地址页补全' },
      status: '待发货',
      time: Date.now()
    })
  }
  data.lotteryApplied.unshift(actionId)
  data.lotteryApplied = data.lotteryApplied.slice(0, 40)
  write(data)
  const message = prize.type === 'empty' ? '谢谢参与' : `抽中${prize.name}`
  return { ok: true, message }
}

function goodsView(keyword) {
  const data = read()
  const text = (keyword || '').trim()
  return catalog.goodsList().filter((goods) => !text || `${goods.name}${goods.spec}`.indexOf(text) >= 0).map((goods) => {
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
  toggleMemoItem,
  finishMemoItem,
  hideMemoCountdown,
  removeMemoItem,
  removeNote,
  stepsView,
  setSteps,
  clearStepsLocal,
  claimSteps,
  savePost,
  toggleLike,
  removePost,
  updateProfile,
  saveAddress,
  nearestCountdown,
  goodsView,
  settleLottery,
  bindChannel,
  rememberPendingChannel,
  flushPendingChannel,
  claimBendCoupon,
  refreshBendCoupons,
  ymd,
  NOTE_TITLE_PRESETS,
  NOTE_BG_COLORS,
  normalizeNoteBgColor
}
