const catalog = require('./catalog')
const content = require('./content')
const db = require('./db')
const cos = require('./cos')
const wxcrypto = require('./wxcrypto')
const auth = require('./auth')

function ymd(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date instanceof Date ? date : new Date(date))
  return parts
}

/** 上海日历「昨天」：按自然日 00:00 切日，不用粗暴减 24h */
function yesterday(from = Date.now()) {
  const today = ymd(from)
  const noon = Date.parse(`${today}T12:00:00+08:00`)
  return ymd(new Date(noon - 24 * 60 * 60 * 1000))
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function rows(result) {
  return result[0]
}

/** 备忘事项：前端 checklist ↔ 库表 content + items_json */
function packNoteItems(input = {}) {
  let items = []
  if (Array.isArray(input.items) && input.items.length) {
    items = input.items
      .map((row, index) => ({
        id: String((row && row.id) || `ti_${index}`).slice(0, 40),
        text: String((row && row.text) || '').replace(/^\s+|\s+$/g, ''),
        done: !!(row && row.done),
        countOff: !!(row && row.countOff),
        remindAt: String((row && row.remindAt) || '').trim().slice(0, 32)
      }))
      .filter((row) => row.text)
  } else {
    const lines = String(input.content || '')
      .split('\n')
      .map((text) => text.trim())
      .filter(Boolean)
    const fallbackRemind = String(input.remind || input.remindDate || '').trim()
    const remindAt = fallbackRemind
      ? (fallbackRemind.length <= 10 ? `${fallbackRemind} 09:00` : fallbackRemind)
      : ''
    items = lines.map((text, index) => ({
      id: `ti_${index}`,
      text,
      done: false,
      countOff: false,
      remindAt
    }))
  }
  const firstRemind = items.map((row) => row.remindAt).filter(Boolean).sort()[0] || ''
  return {
    items,
    content: items.map((row) => row.text).join('\n'),
    itemsJson: JSON.stringify(items),
    remind: firstRemind.slice(0, 10)
  }
}

function unpackNoteRow(row) {
  let items = []
  const raw = row && row.items_json
  if (raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (Array.isArray(parsed)) items = parsed
    } catch (_) {
      items = []
    }
  }
  const packed = packNoteItems({
    items,
    content: (row && row.content) || '',
    remind: (row && row.remind) || ''
  })
  return packed
}

async function ensureUser(conn, openid) {
  const now = Date.now()
  const created = await conn.query(
    'INSERT INTO users (openid, created_at, last_active_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE last_active_at = VALUES(last_active_at)',
    [openid, now, now]
  )
  if (created[0].affectedRows === 1) {
    await conn.query(
      'INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?, ?, ?, ?, ?)',
      [uid('lg'), openid, '新用户见面礼', 100, now]
    )
  }
}

async function loadState(conn, openid, origin = '') {
  const user = rows(await conn.query('SELECT * FROM users WHERE openid = ?', [openid]))[0]
  const addressRow = rows(await conn.query('SELECT * FROM addresses WHERE openid = ?', [openid]))[0]
  const stepsRow = rows(await conn.query('SELECT * FROM user_steps WHERE openid = ?', [openid]))[0]
  const coupons = rows(await conn.query(
    'SELECT coupon_id, claimed_at, used, order_id FROM user_coupons WHERE openid = ? ORDER BY claimed_at DESC',
    [openid]
  ))
  const orders = rows(await conn.query(
    'SELECT * FROM orders WHERE openid = ? ORDER BY created_at DESC',
    [openid]
  ))
  const notes = rows(await conn.query(
    'SELECT * FROM notes WHERE openid = ? ORDER BY updated_at DESC',
    [openid]
  ))
  const countdowns = rows(await conn.query(
    'SELECT * FROM countdowns WHERE openid = ? ORDER BY event_date ASC',
    [openid]
  ))
  const posts = rows(await conn.query(
    `SELECT p.*, IF(l.openid IS NULL, 0, 1) AS liked
     FROM posts p
     LEFT JOIN post_likes l ON l.post_id = p.id AND l.openid = ?
     WHERE p.openid = ?
     ORDER BY p.created_at DESC`,
    [openid, openid]
  ))
  const ledger = rows(await conn.query(
    'SELECT * FROM ledger WHERE openid = ? ORDER BY created_at DESC LIMIT 100',
    [openid]
  ))
  const stockRows = rows(await conn.query('SELECT goods_id, left_count FROM stock'))
  const stock = {}
  stockRows.forEach((item) => {
    stock[item.goods_id] = item.left_count
  })
  let claimed = []
  try {
    claimed = JSON.parse((stepsRow && stepsRow.claimed_json) || '[]')
  } catch (_) {
    claimed = []
  }
  if (!Array.isArray(claimed)) claimed = []
  return {
    openid,
    profile: {
      nickName: user.nick_name || '乐多多用户',
      signature: user.signature || '把今天过清楚',
      avatar: cos.resolveDisplayUrl(user.avatar || '', origin),
      phone: user.phone || ''
    },
    points: user.points,
    checkin: { last: user.checkin_last, streak: user.checkin_streak },
    coupons: coupons.map((item) => ({
      id: item.coupon_id,
      claimedAt: Number(item.claimed_at),
      used: !!item.used,
      orderId: item.order_id
    })),
    orders: orders.map((item) => ({
      id: item.id,
      goodsId: item.goods_id,
      name: item.name,
      spec: item.spec,
      cover: item.cover,
      pay: item.pay,
      off: item.off_points,
      address: JSON.parse(item.address_json),
      status: item.status,
      time: Number(item.created_at)
    })),
    address: addressRow ? { name: addressRow.name, phone: addressRow.phone, detail: addressRow.detail } : null,
    notes: notes.map((item) => {
      const packed = unpackNoteRow(item)
      return {
        id: item.id,
        title: item.title,
        content: packed.content || item.content || '',
        items: packed.items,
        image: cos.resolveDisplayUrl(item.image, origin),
        remind: packed.remind || item.remind || '',
        remindDate: packed.remind || item.remind || '',
        bgColor: String(item.bg_color || item.bgColor || '#FFF3B0').slice(0, 16) || '#FFF3B0',
        updatedAt: Number(item.updated_at),
        createdAt: Number(item.updated_at)
      }
    }),
    countdowns: countdowns.map((item) => ({
      id: item.id,
      title: item.title,
      date: item.event_date,
      repeat: !!item.repeat_yearly,
      note: item.note
    })),
    posts: posts.map((item) => ({
      id: item.id,
      mood: item.mood,
      moodName: item.mood_name,
      color: item.color,
      text: item.body,
      image: cos.resolveDisplayUrl(item.image, origin),
      likes: item.likes,
      liked: !!item.liked,
      nickName: item.nick_name,
      avatar: cos.resolveDisplayUrl(item.avatar, origin),
      time: Number(item.created_at)
    })),
    steps: {
      date: (stepsRow && stepsRow.step_date) || '',
      count: Number(stepsRow && stepsRow.step_count) || 0,
      claimed
    },
    stock,
    ledger: ledger.map((item) => ({
      id: item.id,
      title: item.title,
      delta: item.delta,
      time: Number(item.created_at)
    }))
  }
}

async function run(openid, fn, origin = '') {
  return db.withConnection(async (conn) => {
    await conn.beginTransaction()
    try {
      await ensureUser(conn, openid)
      const result = await fn(conn)
      if (result && result.ok === false) {
        await conn.rollback()
        await conn.beginTransaction()
        await ensureUser(conn, openid)
      }
      await conn.commit()
      const data = await loadState(conn, openid, origin)
      return Object.assign({ ok: true }, result, { data })
    } catch (err) {
      await conn.rollback()
      throw err
    }
  })
}

async function state(openid, _body, ctx = {}) {
  return run(openid, async () => ({ ok: true }), ctx.origin || '')
}

async function checkin(openid) {
  return run(openid, async (conn) => {
    const user = rows(await conn.query('SELECT * FROM users WHERE openid = ? FOR UPDATE', [openid]))[0]
    const today = ymd(new Date())
    const last = String(user.checkin_last || '').trim()
    // 同一上海自然日只能签一次；过了当天 24:00（次日 00:00）才能再签
    if (last && last === today) {
      return { ok: false, message: '今天已经签过了，请明天 0 点后再来', checked: true, today }
    }
    // 断签一天 → 连续天数从 1 重新开始；配完一轮礼品后循环
    const continued = last === yesterday()
    const streak = continued ? Number(user.checkin_streak || 0) + 1 : 1
    const gifts = await content.getCheckinGifts()
    if (!gifts.length) return { ok: false, message: '签到礼品尚未配置' }
    const dayIndex = (streak - 1) % gifts.length
    const gift = gifts[dayIndex] || gifts[0]
    const dayNo = dayIndex + 1
    let gain = 0
    let orderId = ''
    let message = ''

    if (gift.type === 'goods' && gift.goodsId) {
      const doc = await content.readDoc()
      const goods = (doc.goods || []).find((item) => item.id === gift.goodsId) || catalog.findGoods(gift.goodsId)
      if (!goods) return { ok: false, message: '礼品商品不存在，请联系运营' }
      const stock = rows(await conn.query('SELECT left_count FROM stock WHERE goods_id = ? FOR UPDATE', [goods.id]))[0]
      const left = stock ? Number(stock.left_count) : Number(goods.stock)
      if (left != null && left >= 0 && left < 1) {
        return { ok: false, message: '今日礼品已发完，请明天再来或联系运营补货' }
      }
      if (stock) {
        await conn.query('UPDATE stock SET left_count = left_count - 1 WHERE goods_id = ?', [goods.id])
      }
      const addressRow = rows(await conn.query('SELECT * FROM addresses WHERE openid = ?', [openid]))[0]
      const hasAddress = !!(addressRow && addressRow.name && addressRow.phone && addressRow.detail)
      const address = hasAddress
        ? { name: addressRow.name, phone: addressRow.phone, detail: addressRow.detail }
        : { name: '', phone: '', detail: '' }
      orderId = uid('od')
      await conn.query(
        `INSERT INTO orders (id, openid, goods_id, name, spec, cover, pay, off_points, address_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`,
        [
          orderId,
          openid,
          goods.id,
          gift.name || goods.name,
          goods.spec || '签到礼品',
          goods.cover || '',
          JSON.stringify(address),
          hasAddress ? '待发货' : '待完善地址',
          Date.now()
        ]
      )
      await conn.query(
        'INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?, ?, ?, ?, ?)',
        [uid('lg'), openid, `连续签到第 ${dayNo} 天·${gift.name || goods.name}`, 0, Date.now()]
      )
      message = hasAddress
        ? `连续签到第 ${dayNo} 天，获得「${gift.name || goods.name}」，待发货`
        : `连续签到第 ${dayNo} 天，获得「${gift.name || goods.name}」，请到订单填写收货地址`
    } else {
      gain = Math.max(0, Math.round(Number(gift.points) || 0))
      if (gain < 1) return { ok: false, message: '签到礼品配置无效' }
      await conn.query(
        'INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?, ?, ?, ?, ?)',
        [uid('lg'), openid, `连续签到第 ${dayNo} 天·${gift.name || gain + '乐豆'}`, gain, Date.now()]
      )
      message = `连续签到第 ${dayNo} 天，获得 ${gift.name || gain + ' 乐豆'}`
    }

    await conn.query(
      'UPDATE users SET checkin_last = ?, checkin_streak = ?, points = points + ? WHERE openid = ?',
      [today, streak, gain, openid]
    )
    return {
      ok: true,
      message,
      gain,
      streak,
      dayNo,
      gift: {
        day: gift.day || dayNo,
        type: gift.type || 'points',
        name: gift.name || '',
        points: gain,
        goodsId: gift.goodsId || '',
        image: gift.image || ''
      },
      orderId
    }
  })
}

async function claimCoupon(openid, id) {
  return run(openid, async (conn) => {
    const coupon = catalog.findCoupon(id)
    if (!coupon) return { ok: false, message: '券不存在' }
    const owned = rows(await conn.query(
      'SELECT id FROM user_coupons WHERE openid = ? AND coupon_id = ? AND used = 0 LIMIT 1',
      [openid, id]
    ))
    if (owned.length) return { ok: false, message: '这张券还没用' }
    await conn.query(
      'INSERT INTO user_coupons (id, openid, coupon_id, claimed_at, used, order_id) VALUES (?, ?, ?, ?, 0, ?)',
      [uid('cp'), openid, id, Date.now(), '']
    )
    return { ok: true, message: '已放入卡包' }
  })
}

async function exchange(openid, payload) {
  return run(openid, async (conn) => {
    const goods = catalog.findGoods(payload.goodsId)
    if (!goods) return { ok: false, message: '商品不存在' }
    const coupon = payload.couponId ? catalog.findCoupon(payload.couponId) : null
    const fit = coupon && catalog.couponFits(coupon, goods)
    const off = fit ? coupon.off : 0
    const pay = Math.max(goods.points - off, 0)
    const stock = rows(await conn.query('SELECT left_count FROM stock WHERE goods_id = ? FOR UPDATE', [goods.id]))[0]
    if (!stock || stock.left_count < 1) return { ok: false, message: '今天换完了' }
    const user = rows(await conn.query('SELECT points FROM users WHERE openid = ? FOR UPDATE', [openid]))[0]
    if (user.points < pay) return { ok: false, message: '乐豆不够，先去签到' }
    const address = payload.address
    if (!address || !address.name || !/^1\d{10}$/.test(address.phone || '') || !address.detail) {
      return { ok: false, message: '请填写收货人和 11 位手机号、详细地址' }
    }
    let couponRow = null
    if (fit) {
      couponRow = rows(await conn.query(
        'SELECT id FROM user_coupons WHERE openid = ? AND coupon_id = ? AND used = 0 LIMIT 1 FOR UPDATE',
        [openid, coupon.id]
      ))[0]
      if (!couponRow) return { ok: false, message: '这张券已经用过了' }
    }
    const orderId = uid('od')
    await conn.query(
      'UPDATE stock SET left_count = left_count - 1 WHERE goods_id = ?',
      [goods.id]
    )
    const materialId = String(goods.materialId || goods.id || '').trim()
    if (materialId) {
      try {
        await conn.query(
          'UPDATE ldd_material SET stock = GREATEST(stock - 1, 0), updated_at = ? WHERE id = ?',
          [Date.now(), materialId]
        )
      } catch (_) {}
    }
    await conn.query(
      'UPDATE users SET points = points - ? WHERE openid = ?',
      [pay, openid]
    )
    await conn.query(
      'INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?, ?, ?, ?, ?)',
      [uid('lg'), openid, `兑换${goods.name}`, -pay, Date.now()]
    )
    await conn.query(
      `INSERT INTO addresses (openid, name, phone, detail) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), phone = VALUES(phone), detail = VALUES(detail)`,
      [openid, address.name, address.phone, address.detail]
    )
    if (couponRow) {
      await conn.query('UPDATE user_coupons SET used = 1, order_id = ? WHERE id = ?', [orderId, couponRow.id])
    }
    await conn.query(
      `INSERT INTO orders (id, openid, goods_id, name, spec, cover, pay, off_points, address_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '待发货', ?)`,
      [orderId, openid, goods.id, goods.name, goods.spec, goods.cover, pay, off, JSON.stringify(address), Date.now()]
    )
    return { ok: true, message: '兑换成功，等待发货' }
  })
}

async function saveProfile(openid, partial, ctx = {}) {
  return run(openid, async (conn) => {
    const nickName = (partial.nickName || '').trim()
    if (!nickName) return { ok: false, message: '请填写名字' }
    if (partial.phone && !/^1\d{10}$/.test(partial.phone)) return { ok: false, message: '手机号是 11 位' }
    const avatar = cos.toStoragePath(partial.avatar || '')
    const current = rows(await conn.query('SELECT phone FROM users WHERE openid = ? LIMIT 1', [openid]))[0]
    const phone = partial.phone != null && String(partial.phone).trim()
      ? String(partial.phone).trim()
      : String((current && current.phone) || '')
    await conn.query(
      'UPDATE users SET nick_name = ?, signature = ?, avatar = ?, phone = ?, last_active_at = ? WHERE openid = ?',
      [nickName.slice(0, 64), (partial.signature || '').trim().slice(0, 120), avatar.slice(0, 512), phone, Date.now(), openid]
    )
    return { ok: true, message: '已保存' }
  }, ctx.origin || '')
}

/**
 * 官方稳妥链：客户端先 /api/steps/prepare 落库 session_key，再 getWeRunData，再本接口解密。
 * 兼容旧客户端：同请求带 loginCode 时，仅当库内 key 解不开才刷新。
 */
async function prepareStepsSession(openid, body = {}) {
  const loginCode = String(body.loginCode || body.code || body.js_code || '').trim()
  if (!loginCode) {
    const err = new Error('缺少微信登录 code')
    err.status = 400
    throw err
  }
  const session = await auth.code2Session(loginCode)
  if (!session.sessionKey) {
    const err = new Error('未拿到 session_key，请重试')
    err.status = 400
    throw err
  }
  if (session.openid && session.openid !== openid) {
    const err = new Error('登录态与当前用户不一致，请重新登录')
    err.status = 401
    throw err
  }
  await db.withConnection(async (conn) => {
    await conn.query('UPDATE users SET session_key=? WHERE openid=?', [
      session.sessionKey.slice(0, 128),
      openid
    ])
  })
  return { ok: true, prepared: true }
}

async function syncSteps(openid, body = {}, ctx = {}) {
  return run(openid, async (conn) => {
    const today = ymd(new Date())
    let count = Math.max(0, Math.round(Number(body.count) || 0))
    const encryptedData = String(body.encryptedData || '').trim()
    const iv = String(body.iv || '').trim()
    const loginCode = String(body.loginCode || body.code || '').trim()

    // 真机：微信运动是加密数据，必须用 session_key 解密；禁止客户端随便上报数字冒充步数
    if (!encryptedData || !iv) {
      return { ok: false, message: '请授权微信运动后同步真实步数' }
    }

    const userRows = rows(
      await conn.query('SELECT session_key FROM users WHERE openid=? LIMIT 1', [openid])
    )
    let sessionKey = String((userRows[0] && userRows[0].session_key) || '')

    const tryDecrypt = (key) => {
      const payload = wxcrypto.decryptOpenData(key, encryptedData, iv)
      return wxcrypto.todayStepFromWeRun(payload)
    }

    let decrypted = false
    if (sessionKey) {
      try {
        count = tryDecrypt(sessionKey)
        decrypted = true
      } catch (_) {
        decrypted = false
      }
    }

    // 旧客户端或 prepare 未成功：带 code 时仅在解不开时刷新 key（对齐全民优享）
    if (!decrypted && loginCode) {
      try {
        const session = await auth.code2Session(loginCode)
        sessionKey = session.sessionKey || ''
        if (sessionKey) {
          await conn.query('UPDATE users SET session_key=? WHERE openid=?', [
            sessionKey.slice(0, 128),
            openid
          ])
          count = tryDecrypt(sessionKey)
          decrypted = true
        }
      } catch (err) {
        return {
          ok: false,
          message: (err && err.message) || '登录态刷新失败，请重试',
          needRelogin: true
        }
      }
    }

    if (!decrypted) {
      if (!sessionKey) {
        return { ok: false, message: '请先手机号登录后再同步微信运动', needRelogin: true }
      }
      return { ok: false, message: '步数解密失败，请重新点「授权同步」', needRelogin: true }
    }

    const existing = rows(await conn.query('SELECT * FROM user_steps WHERE openid = ? LIMIT 1', [openid]))[0]
    let claimed = []
    if (existing && existing.step_date === today) {
      try {
        claimed = JSON.parse(existing.claimed_json || '[]')
      } catch (_) {
        claimed = []
      }
    }
    if (!Array.isArray(claimed)) claimed = []
    claimed = claimed.map((n) => Number(n)).filter((n) => Number.isFinite(n))
    await conn.query(
      `INSERT INTO user_steps (openid, step_date, step_count, claimed_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         step_date=VALUES(step_date),
         step_count=VALUES(step_count),
         claimed_json=IF(step_date=VALUES(step_date), claimed_json, VALUES(claimed_json)),
         updated_at=VALUES(updated_at)`,
      [openid, today, count, JSON.stringify(claimed), Date.now()]
    )
    return { ok: true, count, date: today, source: 'werun' }
  }, ctx.origin || '')
}

async function claimSteps(openid, _body = {}, ctx = {}) {
  return run(openid, async (conn) => {
    const today = ymd(new Date())
    const tiers = catalog.STEPS || catalog.stepTiers || []
    const stepTiers = Array.isArray(tiers) && tiers.length
      ? tiers
      : [{ steps: 3000, gain: 5 }, { steps: 6000, gain: 10 }, { steps: 10000, gain: 20 }]
    const row = rows(await conn.query('SELECT * FROM user_steps WHERE openid = ? LIMIT 1 FOR UPDATE', [openid]))[0]
    if (!row || row.step_date !== today) return { ok: false, message: '请先同步今日步数' }
    let claimed = []
    try {
      claimed = JSON.parse(row.claimed_json || '[]')
    } catch (_) {
      claimed = []
    }
    if (!Array.isArray(claimed)) claimed = []
    claimed = claimed.map((n) => Number(n)).filter((n) => Number.isFinite(n))
    const next = stepTiers.find((tier) => claimed.indexOf(Number(tier.steps)) < 0)
    if (!next) return { ok: false, message: '今日档位已兑完' }
    if (Number(row.step_count) < Number(next.steps)) {
      return { ok: false, message: `还差 ${Number(next.steps) - Number(row.step_count)} 步` }
    }
    claimed = claimed.concat(Number(next.steps))
    await conn.query(
      'UPDATE user_steps SET claimed_json = ?, updated_at = ? WHERE openid = ?',
      [JSON.stringify(claimed), Date.now(), openid]
    )
    await conn.query('UPDATE users SET points = points + ?, last_active_at = ? WHERE openid = ?', [
      next.gain,
      Date.now(),
      openid
    ])
    await conn.query(
      'INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?, ?, ?, ?, ?)',
      [uid('lg'), openid, `步数兑换 ${next.steps} 步`, next.gain, Date.now()]
    )
    return { ok: true, message: `+${next.gain} 乐豆`, gain: next.gain }
  }, ctx.origin || '')
}

async function saveAddress(openid, address) {
  return run(openid, async (conn) => {
    if (!address || !address.name || !/^1\d{10}$/.test(address.phone || '') || !address.detail) {
      return { ok: false, message: '请填写姓名、11 位手机号和地址' }
    }
    await conn.query(
      `INSERT INTO addresses (openid, name, phone, detail) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), phone = VALUES(phone), detail = VALUES(detail)`,
      [openid, address.name, address.phone, address.detail]
    )
    return { ok: true, message: '地址已保存' }
  })
}

function normalizeNoteBgColor(raw) {
  const value = String(raw || '').trim()
  if (/^#[0-9A-Fa-f]{6}$/.test(value)) return value.toUpperCase()
  if (/^#[0-9A-Fa-f]{3}$/.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`.toUpperCase()
  }
  return '#FFF3B0'
}

async function saveNote(openid, input) {
  return run(openid, async (conn) => {
    const packed = packNoteItems(input || {})
    if (!(input.title || '').trim() && !packed.items.length) {
      return { ok: false, message: '写一个标题，或加一条待办' }
    }
    const bgColor = normalizeNoteBgColor(input.bgColor || input.bg_color || input.color)
    const item = {
      id: input.id || uid('nt'),
      title: (input.title || '').trim() || '未命名备忘',
      content: packed.content,
      items: packed.items,
      image: input.image || '',
      remind: packed.remind || input.remind || '',
      remindDate: packed.remind || '',
      bgColor,
      updatedAt: Date.now()
    }
    await conn.query(
      `INSERT INTO notes (id, openid, title, content, items_json, image, remind, bg_color, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), content = VALUES(content), items_json = VALUES(items_json),
         image = VALUES(image), remind = VALUES(remind), bg_color = VALUES(bg_color), updated_at = VALUES(updated_at)`,
      [item.id, openid, item.title, item.content, packed.itemsJson, item.image, item.remind, item.bgColor, item.updatedAt]
    )
    return { ok: true, message: '已保存', item }
  })
}

async function removeNote(openid, id) {
  return run(openid, async (conn) => {
    const noteId = String(id || '').trim()
    if (!noteId) return { ok: false, message: '缺少备忘 id' }
    const hit = rows(await conn.query('SELECT id FROM notes WHERE id = ? AND openid = ? LIMIT 1', [noteId, openid]))[0]
    if (!hit) return { ok: false, message: '备忘不存在或已删除' }
    await conn.query('DELETE FROM notes WHERE id = ? AND openid = ?', [noteId, openid])
    return { ok: true, message: '已删除' }
  })
}

async function saveCountdown(openid, input) {
  return run(openid, async (conn) => {
    const item = {
      id: input.id || uid('cd'),
      title: (input.title || '').trim(),
      date: input.date,
      repeat: input.repeat ? 1 : 0,
      note: (input.note || '').trim()
    }
    if (!item.title || !item.date) return { ok: false, message: '请填写名称和日期' }
    await conn.query(
      `INSERT INTO countdowns (id, openid, title, event_date, repeat_yearly, note)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), event_date = VALUES(event_date), repeat_yearly = VALUES(repeat_yearly), note = VALUES(note)`,
      [item.id, openid, item.title, item.date, item.repeat, item.note]
    )
    return { ok: true, message: '已保存', item }
  })
}

async function removeCountdown(openid, id) {
  return run(openid, async (conn) => {
    await conn.query('DELETE FROM countdowns WHERE id = ? AND openid = ?', [id, openid])
    return { ok: true, message: '已删除' }
  })
}

async function savePost(openid, input) {
  return run(openid, async (conn) => {
    const text = (input.text || '').trim()
    if (!text && !input.image) return { ok: false, message: '写一句，或放一张图' }
    const mood = catalog.MOODS.find((item) => item.id === input.mood) || catalog.MOODS[0]
    const user = rows(await conn.query('SELECT nick_name, avatar FROM users WHERE openid = ?', [openid]))[0]
    await conn.query(
      `INSERT INTO posts (id, openid, mood, mood_name, color, body, image, likes, nick_name, avatar, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [uid('md'), openid, mood.id, mood.name, mood.color, text, input.image || '', user.nick_name, user.avatar, Date.now()]
    )
    return { ok: true, message: '已记下' }
  })
}

async function toggleLike(openid, id) {
  return run(openid, async (conn) => {
    const post = rows(await conn.query('SELECT id, likes FROM posts WHERE id = ? AND openid = ? FOR UPDATE', [id, openid]))[0]
    if (!post) return { ok: false, message: '这条心情不在了' }
    const liked = rows(await conn.query(
      'SELECT post_id FROM post_likes WHERE post_id = ? AND openid = ?',
      [id, openid]
    ))
    if (liked.length) {
      await conn.query('DELETE FROM post_likes WHERE post_id = ? AND openid = ?', [id, openid])
      await conn.query('UPDATE posts SET likes = GREATEST(likes - 1, 0) WHERE id = ?', [id])
    } else {
      await conn.query('INSERT INTO post_likes (post_id, openid) VALUES (?, ?)', [id, openid])
      await conn.query('UPDATE posts SET likes = likes + 1 WHERE id = ?', [id])
    }
    return { ok: true }
  })
}

async function removePost(openid, id) {
  return run(openid, async (conn) => {
    await conn.query('DELETE FROM post_likes WHERE post_id = ?', [id])
    await conn.query('DELETE FROM posts WHERE id = ? AND openid = ?', [id, openid])
    return { ok: true, message: '已删除' }
  })
}

module.exports = {
  state,
  checkin,
  claimCoupon,
  exchange,
  saveProfile,
  saveAddress,
  saveNote,
  removeNote,
  saveCountdown,
  removeCountdown,
  savePost,
  toggleLike,
  removePost,
  prepareStepsSession,
  syncSteps,
  claimSteps
}
