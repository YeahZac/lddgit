const catalog = require('./catalog')
const db = require('./db')

const GAINS = catalog.CHECKIN_GAINS

function ymd(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date instanceof Date ? date : new Date(date))
  return parts
}

function yesterday() {
  return ymd(new Date(Date.now() - 86400000))
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function rows(result) {
  return result[0]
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

async function loadState(conn, openid) {
  const user = rows(await conn.query('SELECT * FROM users WHERE openid = ?', [openid]))[0]
  const addressRow = rows(await conn.query('SELECT * FROM addresses WHERE openid = ?', [openid]))[0]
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
  return {
    profile: {
      nickName: user.nick_name,
      signature: user.signature,
      avatar: user.avatar,
      phone: user.phone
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
    notes: notes.map((item) => ({
      id: item.id,
      title: item.title,
      content: item.content,
      image: item.image,
      remind: item.remind,
      updatedAt: Number(item.updated_at)
    })),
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
      image: item.image,
      likes: item.likes,
      liked: !!item.liked,
      nickName: item.nick_name,
      avatar: item.avatar,
      time: Number(item.created_at)
    })),
    stock,
    ledger: ledger.map((item) => ({
      id: item.id,
      title: item.title,
      delta: item.delta,
      time: Number(item.created_at)
    }))
  }
}

async function run(openid, fn) {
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
      const data = await loadState(conn, openid)
      return Object.assign({ ok: true }, result, { data })
    } catch (err) {
      await conn.rollback()
      throw err
    }
  })
}

async function state(openid) {
  return run(openid, async () => ({ ok: true }))
}

async function checkin(openid) {
  return run(openid, async (conn) => {
    const user = rows(await conn.query('SELECT * FROM users WHERE openid = ? FOR UPDATE', [openid]))[0]
    const today = ymd(new Date())
    if (user.checkin_last === today) return { ok: false, message: '今天已经签过了' }
    const continued = user.checkin_last === yesterday()
    const streak = continued ? user.checkin_streak + 1 : 1
    const gain = GAINS[(streak - 1) % GAINS.length]
    await conn.query(
      'UPDATE users SET checkin_last = ?, checkin_streak = ?, points = points + ? WHERE openid = ?',
      [today, streak, gain, openid]
    )
    await conn.query(
      'INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?, ?, ?, ?, ?)',
      [uid('lg'), openid, `连续签到 ${streak} 天`, gain, Date.now()]
    )
    return { ok: true, message: `+${gain} 乐豆`, gain }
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

async function saveProfile(openid, partial) {
  return run(openid, async (conn) => {
    const nickName = (partial.nickName || '').trim()
    if (!nickName) return { ok: false, message: '请填写名字' }
    if (partial.phone && !/^1\d{10}$/.test(partial.phone)) return { ok: false, message: '手机号是 11 位' }
    await conn.query(
      'UPDATE users SET nick_name = ?, signature = ?, avatar = ?, phone = ? WHERE openid = ?',
      [nickName, (partial.signature || '').trim(), partial.avatar || '', partial.phone || '', openid]
    )
    return { ok: true, message: '已保存' }
  })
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

async function saveNote(openid, input) {
  return run(openid, async (conn) => {
    const item = {
      id: input.id || uid('nt'),
      title: (input.title || '').trim() || '未命名便签',
      content: (input.content || '').trim(),
      image: input.image || '',
      remind: input.remind || ''
    }
    await conn.query(
      `INSERT INTO notes (id, openid, title, content, image, remind, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), content = VALUES(content), image = VALUES(image), remind = VALUES(remind), updated_at = VALUES(updated_at)`,
      [item.id, openid, item.title, item.content, item.image, item.remind, Date.now()]
    )
    return { ok: true, message: '已保存', item }
  })
}

async function removeNote(openid, id) {
  return run(openid, async (conn) => {
    await conn.query('DELETE FROM notes WHERE id = ? AND openid = ?', [id, openid])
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
  removePost
}
