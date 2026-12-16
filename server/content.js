/**
 * 乐多多自己的云托管库。商品、文案、抽奖都在 leduo，不进全民优享。
 */
const crypto = require('crypto')
const db = require('./db')

const OFFSET_MS = 8 * 3600 * 1000

function chinaDayKey(date = new Date()) {
  const shifted = new Date(date.getTime() + OFFSET_MS)
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const day = String(shifted.getUTCDate()).padStart(2, '0')
  return `${shifted.getUTCFullYear()}-${month}-${day}`
}

function chinaDayRangeUtc(dayKey = chinaDayKey()) {
  const [year, month, day] = String(dayKey).split('-').map(Number)
  const startMs = Date.UTC(year, month - 1, day) - OFFSET_MS
  return [new Date(startMs).toISOString(), new Date(startMs + 86400000).toISOString()]
}

async function query(sql, params = []) {
  return db.withConnection(async (conn) => {
    const [rows] = await conn.query(sql, params)
    return [rows]
  })
}

const DOC_KEY = 'catalog'

function defaultDoc() {
  return {
    goods: [
      { id: 'g1', name: '家用抽纸', spec: '3 包装 · 柔韧不易破', points: 280, listPoints: 360, cover: 'paper', stock: 46, cycleHours: 36, scope: 'paper' },
      { id: 'g2', name: '温和湿巾', spec: '80 抽 · 日常清洁', points: 320, listPoints: 420, cover: 'wipe', stock: 30, cycleHours: 20, scope: 'paper' },
      { id: 'g3', name: '纯棉面巾', spec: '1 条 · 吸水柔软', points: 460, listPoints: 590, cover: 'towel', stock: 18, cycleHours: 48, scope: 'towel' },
      { id: 'g4', name: '厨房纸巾', spec: '2 卷 · 吸油吸水', points: 240, listPoints: 300, cover: 'kitchen', stock: 22, cycleHours: 28, scope: 'paper' }
    ],
    coupons: [
      { id: 'c1', name: '兑换立减券', off: 50, min: 200, scopeText: '全场日用品', goods: [] },
      { id: 'c2', name: '纸品专享券', off: 80, min: 280, scopeText: '纸巾、湿巾可用', goods: ['g1', 'g2', 'g4'] },
      { id: 'c3', name: '新人见面券', off: 30, min: 100, scopeText: '全场日用品', goods: [] }
    ],
    checkinGains: [5, 8, 10, 12, 15, 20, 30],
    // 连续签到礼品（参考全民优享：按天领礼、断签从第 1 天重算；配完一轮后循环）
    checkinGifts: [
      { day: 1, type: 'points', name: '5 乐豆', points: 5, goodsId: '', image: '', stock: -1 },
      { day: 2, type: 'points', name: '8 乐豆', points: 8, goodsId: '', image: '', stock: -1 },
      { day: 3, type: 'points', name: '10 乐豆', points: 10, goodsId: '', image: '', stock: -1 },
      { day: 4, type: 'points', name: '12 乐豆', points: 12, goodsId: '', image: '', stock: -1 },
      { day: 5, type: 'points', name: '15 乐豆', points: 15, goodsId: '', image: '', stock: -1 },
      { day: 6, type: 'points', name: '20 乐豆', points: 20, goodsId: '', image: '', stock: -1 },
      { day: 7, type: 'goods', name: '签到小礼', points: 0, goodsId: 'g1', image: '', stock: -1 }
    ],
    lottery: {
      title: '乐豆抽奖',
      cost: 20,
      dailyLimit: 15,
      // 对齐全民优享：谢谢参与基础占比 → 日中奖人数峰顶 / 人均真中奖上限 → 真奖池权重
      emptyRatePercent: 35,
      dailyWinUserCap: 100,
      maxWinsPerUserPerDay: 3,
      softMiss: 2,
      softBoost: 3,
      hardMiss: 50,
      newAccountHours: 24,
      customRules: [],
      prizes: [
        { id: 'lp1', name: '5 乐豆', type: 'points', value: 5, weight: 40, rarity: 'N', stock: -1, status: 'on' },
        { id: 'lp2', name: '20 乐豆', type: 'points', value: 20, weight: 25, rarity: 'N', stock: -1, status: 'on' },
        { id: 'lp3', name: '家用抽纸', type: 'goods', value: 0, goodsId: 'g1', materialId: '', weight: 8, rarity: 'R', stock: 10, status: 'on' },
        { id: 'lp4', name: '谢谢参与', type: 'empty', value: 0, weight: 0, rarity: 'N', stock: -1, status: 'on' }
      ]
    },
    banners: [
      { id: 'b1', kicker: '每日签到', title: '连续签到领乐豆', sub: '第 7 天加得最多', theme: 'gold', url: '/pages/home/home' },
      { id: 'b2', kicker: '消费领券', title: '日用券可以减乐豆', sub: '纸巾、湿巾、毛巾都能用', theme: 'red', url: '/pages/coupon/coupon' },
      { id: 'b3', kicker: '幸运抽奖', title: '乐豆转盘开奖', sub: '中奖可兑实物礼品', theme: 'ink', url: '/pages/lottery/lottery' }
    ],
    steps: [
      { steps: 3000, gain: 5 },
      { steps: 6000, gain: 10 },
      { steps: 10000, gain: 20 }
    ],
    blessings: [
      { id: 'm1', cat: '早安', kicker: '早上好', title: '从从容容', theme: 'dawn', lines: ['新的一天，不必赶。吃过早饭，再出门。', '晨光刚好，记得给自己留一点慢。', '今天也要好好吃饭，身体比日程重要。'] },
      { id: 'm2', cat: '早安', kicker: '晨安', title: '记得吃早饭', theme: 'sun', lines: ['一碗热的，比一句忙更有用。', '把门打开之前，先把今天过稳。', '早安。家里的人都还在，这就很好。'] },
      { id: 'n1', cat: '晚安', kicker: '晚上好', title: '今天到这里', theme: 'night', lines: ['白天的事放到白天。现在可以休息了。', '灯暗下来，心也放轻一点。晚安。', '今天已经足够，不必再补做完。'] },
      { id: 'n2', cat: '晚安', kicker: '晚安', title: '睡得安稳', theme: 'rose', lines: ['愿你一夜好眠，明天仍有精神。', '把担心留在门外，床只用来睡觉。', '夜安。有人惦记你，已经够了。'] },
      { id: 'f1', cat: '节日', kicker: '节气', title: '应时而过', theme: 'term', lines: ['换了节气，衣服和饭菜也跟着换。', '不急着热闹，一家人齐就是节日。', '这个日子刚刚好，适合打一个电话。'] },
      { id: 'f2', cat: '节日', kicker: '团圆', title: '有空回家', theme: 'fest', lines: ['路远就说一声，人到了比礼物重要。', '节日不在桌上，在谁还愿意等你。', '把今天这张卡片，先发给家里。'] },
      { id: 'b1', cat: '生日', kicker: '生日快乐', title: '仍被珍惜', theme: 'birth', lines: ['又长一岁，健康平安比什么都强。', '这一天属于你，其余的事可以晚一点。', '谢谢你还在，生日只是一个提醒。'] },
      { id: 'b2', cat: '生日', kicker: '送给你', title: '岁岁平安', theme: 'gift', lines: ['不说大话，只祝你吃饭香、睡觉稳。', '蜡烛可以少，人要在。', '生日快乐。今年也要被好好对待。'] }
    ],
    moods: [
      { id: 'joy', name: '开心', color: '#F8E7C2' },
      { id: 'calm', name: '平静', color: '#E4F0E6' },
      { id: 'miss', name: '想念', color: '#E7EEF8' },
      { id: 'thanks', name: '感恩', color: '#F8E4EA' },
      { id: 'tired', name: '疲惫', color: '#EEEAE4' }
    ],
    home: {
      searchPlaceholder: '搜索纸巾、湿巾、毛巾',
      brandMark: '乐',
      pointsName: '乐豆',
      welcomePoints: 100,
      couponEntry: '消费领券',
      couponEntryDesc: '兑换可减乐豆',
      checkinEntry: '签到有礼',
      exchangeEntry: '限时兑换',
      lotteryEntry: '幸运抽奖',
      lotteryEntryDesc: '转盘开奖',
      couponTitle: '可领的券',
      stepsTitle: '步数兑换',
      stepsHint: '授权微信运动后，按档位兑换乐豆',
      checkinTitle: '签到领礼品',
      checkinSub: '连续签到领取礼品，中间断签一天则重新开始',
      saleTitle: '限时兑换',
      couponIntro: '券只在限时兑换里抵乐豆，不能换成现金。同一张券用过之后可以再领。',
      checkinCardTitle: '连续签到礼品',
      checkinRule: '断签后从第 1 天重新计算。乐豆只用于本机兑换，不能提现。',
      mineNote: '头像、昵称、手机号与乐豆已同步账号。兑换单目前停在「待发货」，尚未接入真实物流。',
      ordersEmpty: '还没有兑换。乐豆够了可以去首页换纸巾或毛巾。',
      exchangeMenu: '纸巾湿巾毛巾'
    }
  }
}

async function ensureDoc() {
  const [rows] = await query(`SELECT doc_key FROM ldd_doc WHERE doc_key=?`, [DOC_KEY])
  if (!rows || !rows.length) {
    await query(
      `INSERT INTO ldd_doc (doc_key, body_json, updated_at) VALUES (?,?,?)`,
      [DOC_KEY, JSON.stringify(defaultDoc()), new Date().toISOString()]
    )
  }
}

function asDoc(row) {
  if (!row) return defaultDoc()
  try {
    const parsed = JSON.parse(row.body_json)
    return sanitize(parsed)
  } catch (_) {
    return defaultDoc()
  }
}

function num(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function imageUrl(value) {
  const cos = require('./cos')
  return cos.toStoragePath(value).slice(0, 512)
}

function normalizeLink(raw, fallbackPath = '') {
  const src = raw && typeof raw === 'object' ? raw : {}
  const legacy = String(fallbackPath || src.url || src.path || '').trim()
  let type = String(src.type || '').trim()
  if (!['path', 'html', 'article', 'miniprogram'].includes(type)) {
    type = legacy ? 'path' : 'path'
  }
  return {
    type,
    path: String(src.path || (type === 'path' ? legacy : '') || '').trim().slice(0, 120),
    htmlUrl: String(src.htmlUrl || src.html_url || '').trim().slice(0, 512),
    articleId: String(src.articleId || src.article_id || '').trim().slice(0, 40),
    appId: String(src.appId || src.appid || '').trim().slice(0, 32),
    mpPath: String(src.mpPath || src.mp_path || '').trim().slice(0, 120)
  }
}

function linkToLegacyUrl(link) {
  if (!link || typeof link !== 'object') return ''
  if (link.type === 'path') return link.path || ''
  if (link.type === 'article' && link.articleId) return `/pages/article/article?id=${link.articleId}`
  if (link.type === 'html' && link.htmlUrl) return `/pages/article/article?url=${encodeURIComponent(link.htmlUrl)}`
  if (link.type === 'miniprogram') return ''
  return link.path || ''
}

function sanitize(input) {
  const base = defaultDoc()
  const src = input && typeof input === 'object' ? input : {}
  const goods = (Array.isArray(src.goods) ? src.goods : base.goods).map((item, index) => ({
    id: String(item.id || `g${index + 1}`).trim().slice(0, 32),
    name: String(item.name || '').trim().slice(0, 40),
    spec: String(item.spec || '').trim().slice(0, 60),
    points: Math.max(0, Math.round(num(item.points, 0))),
    listPoints: Math.max(0, Math.round(num(item.listPoints, item.points || 0))),
    cover: ['paper', 'wipe', 'towel', 'kitchen'].includes(item.cover) ? item.cover : 'paper',
    image: imageUrl(item.image),
    stock: Math.max(0, Math.round(num(item.stock, 0))),
    cycleHours: Math.max(1, Math.round(num(item.cycleHours, 24))),
    scope: item.scope === 'towel' ? 'towel' : 'paper',
    materialId: String(item.materialId || item.material_id || '').trim().slice(0, 64)
  })).filter((item) => item.id && item.name)
  const coupons = (Array.isArray(src.coupons) ? src.coupons : base.coupons).map((item, index) => ({
    id: String(item.id || `c${index + 1}`).trim().slice(0, 32),
    name: String(item.name || '').trim().slice(0, 40),
    off: Math.max(0, Math.round(num(item.off, 0))),
    min: Math.max(0, Math.round(num(item.min, 0))),
    scopeText: String(item.scopeText || '').trim().slice(0, 40),
    goods: Array.isArray(item.goods) ? item.goods.map((id) => String(id)).slice(0, 20) : []
  })).filter((item) => item.id && item.name)
  const normalizeGifts = (list, fallbackGains) => {
    const raw = Array.isArray(list) ? list : []
    const gifts = raw.map((item, index) => {
      const type = item && item.type === 'goods' ? 'goods' : 'points'
      const points = Math.max(0, Math.round(num(item && item.points != null ? item.points : item && item.value, 0)))
      return {
        day: Math.max(1, Math.round(num(item && item.day, index + 1))),
        type,
        name: String((item && item.name) || (type === 'points' ? `${points} 乐豆` : '签到礼品')).trim().slice(0, 40),
        points: type === 'points' ? points : 0,
        goodsId: type === 'goods' ? String((item && (item.goodsId || item.goods_id)) || '').trim().slice(0, 32) : '',
        image: imageUrl((item && item.image) || ''),
        stock: Math.round(num(item && item.stock, -1))
      }
    }).filter((item) => item.name && (item.type === 'points' ? item.points > 0 : !!item.goodsId))
      .sort((a, b) => a.day - b.day)
      .slice(0, 30)
      .map((item, index) => Object.assign({}, item, { day: index + 1 }))
    if (gifts.length) return gifts
    return (Array.isArray(fallbackGains) ? fallbackGains : [])
      .map((n) => Math.max(0, Math.round(num(n, 0))))
      .filter((n) => n > 0)
      .slice(0, 14)
      .map((points, index) => ({
        day: index + 1,
        type: 'points',
        name: `${points} 乐豆`,
        points,
        goodsId: '',
        image: '',
        stock: -1
      }))
  }
  const checkinGains = (Array.isArray(src.checkinGains) ? src.checkinGains : base.checkinGains)
    .map((n) => Math.max(0, Math.round(num(n, 0))))
    .filter((n) => n > 0)
    .slice(0, 14)
  const checkinGifts = normalizeGifts(src.checkinGifts, checkinGains.length ? checkinGains : base.checkinGains)
  const derivedGains = checkinGifts.map((g) => (g.type === 'points' ? g.points : 0)).filter((n) => n > 0)
  const lotterySrc = src.lottery && typeof src.lottery === 'object' ? src.lottery : base.lottery
  const prizes = (Array.isArray(lotterySrc.prizes) ? lotterySrc.prizes : base.lottery.prizes).map((item, index) => {
    const type = ['points', 'goods', 'empty'].includes(item.type) ? item.type : 'empty'
    const rarityRaw = String(item.rarity || 'N').toUpperCase()
    const rarity = ['N', 'R', 'SR', 'SSR'].includes(rarityRaw) ? rarityRaw : 'N'
    // 池内占比% 优先：写入 weight（相对权重），与全民优享「池内占比」一致
    let weight = Math.max(0, Math.round(num(item.weight, 0)))
    if (item.poolSharePercent != null || item.pool_share_percent != null) {
      const pct = Number(item.poolSharePercent != null ? item.poolSharePercent : item.pool_share_percent)
      if (Number.isFinite(pct) && pct >= 0) weight = Math.max(0, Math.round(pct * 100))
    }
    if (type === 'empty') weight = 0
    return {
      id: String(item.id || `lp${index + 1}`).trim().slice(0, 32),
      name: String(item.name || '').trim().slice(0, 40),
      type,
      value: type === 'points' ? Math.max(0, Math.round(num(item.value, 0))) : 0,
      goodsId: type === 'goods' ? String(item.goodsId || item.materialId || '').trim().slice(0, 64) : '',
      materialId: type === 'goods' ? String(item.materialId || item.material_id || item.goodsId || '').trim().slice(0, 64) : '',
      image: imageUrl(item.image),
      weight,
      rarity,
      stock: Math.round(num(item.stock, -1)),
      status: item.status === 'off' ? 'off' : 'on'
    }
  }).filter((item) => item.id && item.name)
  const themes = ['gold', 'red', 'ink']
  // 显式传入 banners（含空数组）时尊重运营配置，禁止回落默认三条覆盖自定义
  const hasBannersField = Array.isArray(src.banners)
  const banners = (hasBannersField ? src.banners : base.banners).map((item, index) => {
    const link = normalizeLink(item.link, item.url)
    const title = String(item.title || item.kicker || '').trim().slice(0, 40) || '轮播'
    return {
      id: String(item.id || `b${index + 1}`).trim().slice(0, 32),
      kicker: String(item.kicker || '').trim().slice(0, 20),
      title,
      sub: String(item.sub || '').trim().slice(0, 40),
      theme: themes.includes(item.theme) ? item.theme : 'red',
      image: imageUrl(item.image),
      link,
      url: linkToLegacyUrl(link).slice(0, 160)
    }
  }).filter((item) => item.id)
  const steps = (Array.isArray(src.steps) ? src.steps : base.steps).map((item) => ({
    steps: Math.max(1, Math.round(num(item.steps, 0))),
    gain: Math.max(0, Math.round(num(item.gain, 0)))
  })).filter((item) => item.steps > 0 && item.gain > 0).slice(0, 8)
  const blessThemes = ['dawn', 'sun', 'night', 'rose', 'term', 'fest', 'birth', 'gift']
  const blessings = (Array.isArray(src.blessings) ? src.blessings : base.blessings).map((item, index) => ({
    id: String(item.id || `bl${index + 1}`).trim().slice(0, 32),
    cat: String(item.cat || '节日').trim().slice(0, 8),
    kicker: String(item.kicker || '').trim().slice(0, 20),
    title: String(item.title || '').trim().slice(0, 20),
    theme: blessThemes.includes(item.theme) ? item.theme : 'dawn',
    image: imageUrl(item.image),
    lines: (Array.isArray(item.lines) ? item.lines : String(item.lines || '').split('\n'))
      .map((line) => String(line || '').trim())
      .filter(Boolean)
      .slice(0, 8)
  })).filter((item) => item.id && item.title && item.lines.length)
  const moods = (Array.isArray(src.moods) ? src.moods : base.moods).map((item, index) => ({
    id: String(item.id || `mood${index + 1}`).trim().slice(0, 32),
    name: String(item.name || '').trim().slice(0, 8),
    color: /^#[0-9A-Fa-f]{6}$/.test(String(item.color || '')) ? item.color : '#F5F6F8'
  })).filter((item) => item.id && item.name)
  const homeSrc = src.home && typeof src.home === 'object' ? src.home : {}
  const home = {}
  Object.keys(base.home).forEach((key) => {
    if (key === 'welcomePoints') home[key] = Math.max(0, Math.round(num(homeSrc[key], base.home[key])))
    else home[key] = String(homeSrc[key] != null && String(homeSrc[key]).trim() ? homeSrc[key] : base.home[key]).trim().slice(0, 200)
  })
  return {
    goods: goods.length ? goods : base.goods,
    coupons: coupons.length ? coupons : base.coupons,
    checkinGains: derivedGains.length ? derivedGains : (checkinGains.length ? checkinGains : base.checkinGains),
    checkinGifts: checkinGifts.length ? checkinGifts : base.checkinGifts,
    lottery: {
      title: String(lotterySrc.title || '乐豆抽奖').trim().slice(0, 20) || '乐豆抽奖',
      cost: Math.max(0, Math.round(num(lotterySrc.cost, 20))),
      dailyLimit: Math.max(1, Math.round(num(lotterySrc.dailyLimit, 15))),
      emptyRatePercent: Math.min(100, Math.max(0, Number(lotterySrc.emptyRatePercent != null ? lotterySrc.emptyRatePercent : 35))),
      dailyWinUserCap: Math.max(0, Math.round(num(lotterySrc.dailyWinUserCap, 100))),
      maxWinsPerUserPerDay: Math.max(0, Math.round(num(lotterySrc.maxWinsPerUserPerDay, 3))),
      softMiss: Math.max(0, Math.round(num(lotterySrc.softMiss, 2))),
      softBoost: Math.max(1, Number(lotterySrc.softBoost != null ? lotterySrc.softBoost : 3) || 3),
      hardMiss: Math.max(0, Math.round(num(lotterySrc.hardMiss, 50))),
      newAccountHours: Math.max(0, Number(lotterySrc.newAccountHours != null ? lotterySrc.newAccountHours : 24) || 0),
      customRules: (Array.isArray(lotterySrc.customRules) ? lotterySrc.customRules : [])
        .map((line) => String(line || '').trim())
        .filter(Boolean)
        .slice(0, 12),
      prizes: prizes.length ? prizes : base.lottery.prizes
    },
    banners: hasBannersField ? banners : banners.length ? banners : base.banners,
    steps: steps.length ? steps.sort((a, b) => a.steps - b.steps) : base.steps,
    blessings: blessings.length ? blessings : base.blessings,
    moods: moods.length ? moods : base.moods,
    home
  }
}

function withDisplayImages(doc, origin) {
  const cos = require('./cos')
  const mapImage = (value) => cos.resolveDisplayUrl(value, origin)
  return {
    goods: (doc.goods || []).map((item) => Object.assign({}, item, { image: mapImage(item.image) })),
    coupons: doc.coupons,
    checkinGains: doc.checkinGains,
    checkinGifts: (doc.checkinGifts || []).map((item) => Object.assign({}, item, { image: mapImage(item.image) })),
    banners: (doc.banners || []).map((item) => Object.assign({}, item, { image: mapImage(item.image) })),
    steps: doc.steps,
    blessings: (doc.blessings || []).map((item) => Object.assign({}, item, { image: mapImage(item.image) })),
    moods: doc.moods,
    home: doc.home,
    lottery: {
      title: doc.lottery.title,
      cost: doc.lottery.cost,
      dailyLimit: doc.lottery.dailyLimit,
      emptyRatePercent: doc.lottery.emptyRatePercent,
      dailyWinUserCap: doc.lottery.dailyWinUserCap,
      maxWinsPerUserPerDay: doc.lottery.maxWinsPerUserPerDay,
      softMiss: doc.lottery.softMiss,
      softBoost: doc.lottery.softBoost,
      hardMiss: doc.lottery.hardMiss,
      newAccountHours: doc.lottery.newAccountHours,
      customRules: doc.lottery.customRules || [],
      prizes: (doc.lottery.prizes || []).map((item) => Object.assign({}, item, { image: mapImage(item.image) }))
    }
  }
}

async function publicDoc(doc, origin) {
  const lottery = doc.lottery
  const view = withDisplayImages(doc, origin)
  let blessings = view.blessings
  try {
    const fromDb = await require('./blessings').catalogBlessings(origin)
    if (fromDb && fromDb.length) blessings = fromDb
  } catch (_) {}

  // 抽奖展示：仅启用且有名称的奖项；实物缺图时回落物料图
  const cos = require('./cos')
  const materials = require('./materials')
  const materialImageById = {}
  try {
    const picker = await materials.picker({}, origin)
    ;((picker && picker.list) || []).forEach((m) => {
      if (!m || !m.id) return
      const img = m.image || ''
      if (img) materialImageById[String(m.id)] = img
    })
  } catch (_) {}

  const prizes = view.lottery.prizes
    .filter((item) => item && item.status === 'on' && String(item.name || '').trim())
    .map((item) => {
      const goodsId = item.goodsId || item.materialId || ''
      let image = item.image || ''
      if (!image && goodsId && materialImageById[String(goodsId)]) {
        image = materialImageById[String(goodsId)]
      }
      if (!image && goodsId) {
        const g = (view.goods || []).find((row) => String(row.id) === String(goodsId) || String(row.materialId || '') === String(goodsId))
        if (g && g.image) image = g.image
      }
      return {
        id: item.id,
        name: item.name,
        type: item.type,
        value: item.value,
        goodsId,
        image: cos.resolveDisplayUrl(image, origin) || image || ''
      }
    })

  // 轮播：文章未发布/无 id 的不暴露文章跳转，避免审核进空白文章页
  const banners = (view.banners || []).map((item) => {
    const link = item.link && typeof item.link === 'object' ? Object.assign({}, item.link) : {}
    if (link.type === 'article' && !String(link.articleId || '').trim()) {
      link.type = 'path'
      link.path = link.path || '/pages/home/home'
      link.articleId = ''
    }
    return Object.assign({}, item, { link })
  })

  return {
    goods: view.goods,
    coupons: view.coupons,
    checkinGains: view.checkinGains,
    checkinGifts: view.checkinGifts,
    banners,
    steps: view.steps,
    blessings,
    moods: view.moods,
    home: view.home,
    lottery: {
      title: lottery.title,
      cost: lottery.cost,
      dailyLimit: lottery.dailyLimit,
      prizes
    }
  }
}

async function readDoc() {
  await ensureDoc()
  const [rows] = await query(`SELECT body_json FROM ldd_doc WHERE doc_key=?`, [DOC_KEY])
  return asDoc(rows && rows[0])
}

async function saveDoc(input) {
  const doc = sanitize(input)
  const live = doc.lottery.prizes.filter((item) => item.status === 'on' && item.weight > 0 && item.stock !== 0)
  if (!live.length) return { ok: false, msg: '抽奖至少要有一个可中的奖，权重和库存不能都是 0' }
  await ensureDoc()
  await query(
    `UPDATE ldd_doc SET body_json=?, updated_at=? WHERE doc_key=?`,
    [JSON.stringify(doc), new Date().toISOString(), DOC_KEY]
  )
  return { ok: true, doc }
}

function prizeView(row) {
  return {
    id: row.prize_id,
    name: row.prize_name,
    type: row.prize_type,
    value: Number(row.prize_value) || 0,
    goodsId: row.goods_id || ''
  }
}

function pickWeighted(list) {
  const pool = (list || []).filter((item) => item && item.weight > 0)
  const total = pool.reduce((sum, item) => sum + item.weight, 0)
  if (!total) return null
  let cursor = Math.random() * total
  for (const item of pool) {
    cursor -= item.weight
    if (cursor < 0) return item
  }
  return pool[pool.length - 1]
}

function emptyPrizeFallback(prizes) {
  const empty = (prizes || []).find((item) => item.status === 'on' && item.type === 'empty')
  if (empty) return empty
  return { id: 'empty', name: '谢谢参与', type: 'empty', value: 0, goodsId: '', weight: 0, stock: -1, status: 'on' }
}

const RARITY_RANK = { N: 1, R: 2, SR: 3, SSR: 4 }

/** 对齐全民优享：empty 占比 → 日/人真中奖上限 → 真奖池权重（empty 不进真奖池；实物校验物料库存） */
async function pickPrizeControlled(doc, client, dayStart, dayEnd, openid = '') {
  const lottery = doc.lottery || {}
  const prizes = lottery.prizes || []
  const live = prizes.filter((item) => item.status === 'on' && item.stock !== 0)
  const materials = require('./materials')
  const newHours = Math.max(0, Number(lottery.newAccountHours) || 0)
  let isNewAccount = false
  if (newHours > 0 && openid) {
    const [urows] = await query(`SELECT created_at FROM users WHERE openid=? LIMIT 1`, [openid])
    const created = Number(urows && urows[0] && urows[0].created_at) || 0
    if (created > 0 && Date.now() - created < newHours * 3600 * 1000) isNewAccount = true
  }
  const softMiss = Math.max(0, Number(lottery.softMiss) || 0)
  const hardMiss = Math.max(0, Number(lottery.hardMiss) || 0)
  const softBoost = Math.max(1, Number(lottery.softBoost) || 3)
  const lookback = Math.max(softMiss, hardMiss, 1)
  let missStreak = 0
  if (lookback > 0) {
    const [recent] = await query(
      `SELECT prize_type FROM ldd_lottery_draw WHERE client_id=? ORDER BY id DESC LIMIT ?`,
      [client, lookback]
    )
    for (const row of recent || []) {
      if (row.prize_type === 'empty') missStreak += 1
      else break
    }
  }
  const softPity = softMiss > 0 && missStreak >= softMiss
  const hardPity = hardMiss > 0 && missStreak >= hardMiss

  const scored = []
  for (const item of live) {
    if (item.type === 'empty' || !(item.weight > 0)) continue
    if (item.type === 'goods') {
      if (isNewAccount) continue
      const mid = String(item.materialId || item.goodsId || '').trim()
      if (mid) {
        const ok = await materials.stockOk(mid)
        if (!ok) continue
      }
    }
    let w = Math.max(0, Number(item.weight) || 0)
    const rarity = String(item.rarity || 'N').toUpperCase()
    if (softPity && (RARITY_RANK[rarity] || 1) >= RARITY_RANK.R) {
      w = Math.round(w * softBoost)
    }
    if (w <= 0) continue
    scored.push(Object.assign({}, item, { weight: w }))
  }

  const emptyRate = Math.min(100, Math.max(0, Number(lottery.emptyRatePercent) || 35))
  const forceWin = (softPity || hardPity) && scored.length > 0

  // 日中奖人数峰顶
  const dailyCap = Math.max(0, Number(lottery.dailyWinUserCap) || 0)
  if (!forceWin && dailyCap > 0) {
    const [winUsers] = await query(
      `SELECT COUNT(DISTINCT client_id) AS n FROM ldd_lottery_draw
       WHERE created_at>=? AND created_at<? AND prize_type!='empty'`,
      [dayStart, dayEnd]
    )
    if ((Number(winUsers && winUsers[0] && winUsers[0].n) || 0) >= dailyCap) {
      return emptyPrizeFallback(live)
    }
  }

  // 人均每日真中奖上限
  const userWinCap = Math.max(0, Number(lottery.maxWinsPerUserPerDay) || 0)
  if (!forceWin && userWinCap > 0) {
    const [userWins] = await query(
      `SELECT COUNT(*) AS n FROM ldd_lottery_draw
       WHERE client_id=? AND created_at>=? AND created_at<? AND prize_type!='empty'`,
      [client, dayStart, dayEnd]
    )
    if ((Number(userWins && userWins[0] && userWins[0].n) || 0) >= userWinCap) {
      return emptyPrizeFallback(live)
    }
  }

  const rolledEmpty = !forceWin && Math.random() * 100 < emptyRate
  if (rolledEmpty || !scored.length) return emptyPrizeFallback(live)
  return pickWeighted(scored) || emptyPrizeFallback(live)
}

function publicRuleLines(lottery) {
  const custom = Array.isArray(lottery.customRules) ? lottery.customRules.filter(Boolean) : []
  if (custom.length) return custom.slice(0, 12)
  return [
    `每次抽奖消耗 ${lottery.cost} 乐豆`,
    `每人每日最多抽奖 ${lottery.dailyLimit} 次`,
    '完成签到、步数兑换可获得乐豆，用于继续抽奖',
    '抽奖结果以实际开奖为准；谢谢参与不返还乐豆',
    '实物中奖后请尽快联系客服或填写收货信息兑奖'
  ]
}

async function lotteryRules({ clientId } = {}) {
  const doc = await readDoc()
  const lottery = doc.lottery
  const client = String(clientId || '').trim()
  const [start, end] = chinaDayRangeUtc(chinaDayKey())
  let todayUsed = 0
  if (client) {
    const [countRows] = await query(
      `SELECT COUNT(*) AS n FROM ldd_lottery_draw WHERE client_id=? AND created_at>=? AND created_at<?`,
      [client, start, end]
    )
    todayUsed = Number(countRows && countRows[0] && countRows[0].n) || 0
  }
  const dailyLimit = lottery.dailyLimit
  const todayLeft = Math.max(0, dailyLimit - todayUsed)
  const [winUserRows] = await query(
    `SELECT COUNT(DISTINCT client_id) AS n FROM ldd_lottery_draw
     WHERE created_at>=? AND created_at<? AND prize_type!='empty'`,
    [start, end]
  )
  return {
    ok: true,
    title: lottery.title,
    energyCost: lottery.cost,
    cost: lottery.cost,
    dailyLimit,
    todayUsed,
    todayLeft,
    todayWinUsers: Number(winUserRows && winUserRows[0] && winUserRows[0].n) || 0,
    dailyWinUserCap: lottery.dailyWinUserCap,
    allowPhysical: (lottery.prizes || []).some((p) => p.status === 'on' && p.type === 'goods'),
    lines: publicRuleLines(lottery)
  }
}

async function draw({ clientId, actionId, openid } = {}) {
  const openidKey = String(openid || '').trim()
  const client = String(openidKey || clientId || '').trim()
  const action = String(actionId || '').trim()
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(client)) return { ok: false, msg: '用户标识不正确' }
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(action)) return { ok: false, msg: '抽奖单号不正确' }
  await ensureDoc()
  const [existRows] = await query(
    `SELECT * FROM ldd_lottery_draw WHERE client_id=? AND action_id=? LIMIT 1`,
    [client, action]
  )
  const doc = await readDoc()
  if (existRows && existRows[0]) {
    return { ok: true, duplicate: true, cost: doc.lottery.cost, prize: prizeView(existRows[0]) }
  }
  const cost = Math.max(0, Number(doc.lottery.cost) || 0)
  // 服务端扣乐豆（对齐全民优享能量扣减）；无 users 行时仍允许 clientId 抽奖
  let walletOpenid = openidKey
  if (!walletOpenid) {
    const [urows] = await query(`SELECT openid FROM users WHERE openid=? LIMIT 1`, [client])
    if (urows && urows[0]) walletOpenid = client
  }
  if (walletOpenid && cost > 0) {
    const [wrows] = await query(`SELECT points FROM users WHERE openid=? LIMIT 1`, [walletOpenid])
    if (wrows && wrows[0]) {
      if (Number(wrows[0].points) < cost) return { ok: false, msg: '乐豆不够' }
      const [debited] = await query(
        `UPDATE users SET points = points - ?, last_active_at=? WHERE openid=? AND points >= ?`,
        [cost, Date.now(), walletOpenid, cost]
      )
      if (!debited || !debited.affectedRows) return { ok: false, msg: '乐豆不够' }
      await query(
        `INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?,?,?,?,?)`,
        [`lg${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, walletOpenid, '抽奖', -cost, Date.now()]
      )
    }
  }
  const [start, end] = chinaDayRangeUtc(chinaDayKey())
  const [countRows] = await query(
    `SELECT COUNT(*) AS n FROM ldd_lottery_draw WHERE client_id=? AND created_at>=? AND created_at<?`,
    [client, start, end]
  )
  const used = Number(countRows && countRows[0] && countRows[0].n) || 0
  if (used >= doc.lottery.dailyLimit) return { ok: false, msg: '今天的抽奖次数用完了' }
  const prize = await pickPrizeControlled(doc, client, start, end, walletOpenid || client)
  if (!prize) return { ok: false, msg: '奖池还没配好' }
  if (prize.stock > 0) {
    const live = (doc.lottery.prizes || []).find((item) => item.id === prize.id)
    if (live && live.stock > 0) live.stock -= 1
  }
  let materialId =
    prize.type === 'goods' ? String(prize.materialId || prize.goodsId || '').trim() : ''
  if (materialId) {
    const materials = require('./materials')
    const left = await materials.consumeStock(materialId, 1)
    if (left < 0) {
      // 物料已空：回落谢谢参与（本次乐豆仍消耗，对齐全民优享抽中后库存不足）
      const live = (doc.lottery.prizes || []).find((item) => item.id === prize.id)
      if (live && live.stock >= 0) live.stock += 1
      const empty = emptyPrizeFallback(doc.lottery.prizes || [])
      Object.assign(prize, empty)
      materialId = ''
    }
  }
  await query(
    `UPDATE ldd_doc SET body_json=?, updated_at=? WHERE doc_key=?`,
    [JSON.stringify(doc), new Date().toISOString(), DOC_KEY]
  )
  try {
    await query(
      `INSERT INTO ldd_lottery_draw
         (client_id, action_id, prize_id, prize_name, prize_type, prize_value, goods_id, material_id, openid, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [
        client,
        action,
        prize.id,
        prize.name,
        prize.type,
        prize.value || 0,
        prize.goodsId || '',
        prize.type === 'goods' ? materialId : '',
        walletOpenid || '',
        new Date().toISOString()
      ]
    )
  } catch (err) {
    const [again] = await query(
      `SELECT * FROM ldd_lottery_draw WHERE client_id=? AND action_id=? LIMIT 1`,
      [client, action]
    )
    if (again && again[0]) return { ok: true, duplicate: true, cost: doc.lottery.cost, prize: prizeView(again[0]) }
    throw err
  }
  // 真中奖：乐豆入账 / 实物订单
  if (walletOpenid && prize.type === 'points' && Number(prize.value) > 0) {
    await query(`UPDATE users SET points = points + ?, last_active_at=? WHERE openid=?`, [
      Number(prize.value),
      Date.now(),
      walletOpenid
    ])
    await query(`INSERT INTO ledger (id, openid, title, delta, created_at) VALUES (?,?,?,?,?)`, [
      `lg${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      walletOpenid,
      `抽中${prize.name}`,
      Number(prize.value),
      Date.now()
    ])
  }
  if (walletOpenid && prize.type === 'goods') {
    const orderId = `od${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const goods =
      (doc.goods || []).find((g) => String(g.id) === String(prize.goodsId || materialId)) || null
    await query(
      `INSERT INTO orders (id, openid, goods_id, name, spec, cover, pay, off_points, address_json, status, created_at)
       VALUES (?,?,?,?,?,?,0,0,?,'待发货',?)`,
      [
        orderId,
        walletOpenid,
        prize.goodsId || materialId || '',
        prize.name,
        (goods && goods.spec) || '抽奖获得',
        (goods && goods.cover) || 'paper',
        JSON.stringify({ awaitingAddress: true, from: 'lottery' }),
        Date.now()
      ]
    )
  }
  let pointsLeft = null
  if (walletOpenid) {
    const [prows] = await query(`SELECT points FROM users WHERE openid=? LIMIT 1`, [walletOpenid])
    if (prows && prows[0]) pointsLeft = Number(prows[0].points) || 0
  }
  const todayLeft = Math.max(0, doc.lottery.dailyLimit - used - 1)
  return {
    ok: true,
    duplicate: false,
    cost: doc.lottery.cost,
    todayUsed: used + 1,
    todayLeft,
    dailyLimit: doc.lottery.dailyLimit,
    points: pointsLeft,
    prize: {
      id: prize.id,
      name: prize.name,
      type: prize.type,
      value: prize.value || 0,
      goodsId: prize.goodsId || '',
      materialId: prize.type === 'goods' ? materialId : '',
      image: prize.image || ''
    }
  }
}

async function listDraws(limit) {
  await ensureDoc()
  const size = Math.min(100, Math.max(1, Math.round(num(limit, 30))))
  const [rows] = await query(
    `SELECT client_id, action_id, prize_id, prize_name, prize_type, prize_value, goods_id, created_at
     FROM ldd_lottery_draw ORDER BY id DESC LIMIT ${size}`
  )
  return rows || []
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex')
  return `${salt}:${hash}`
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':')
  if (!salt || !hash) return false
  const next = crypto.scryptSync(String(password), salt, 32)
  const prev = Buffer.from(hash, 'hex')
  if (next.length !== prev.length) return false
  return crypto.timingSafeEqual(next, prev)
}

async function ensureAdmin() {
  const [rows] = await query(`SELECT id FROM admin_user WHERE username=? LIMIT 1`, ['admin'])
  if (rows && rows.length) return
  await query(
    `INSERT INTO admin_user (username, password_hash, created_at) VALUES (?,?,?)`,
    ['admin', hashPassword('123456'), Date.now()]
  )
}

async function login(username, password) {
  await ensureAdmin()
  const name = String(username || '').trim()
  const [rows] = await query(
    `SELECT username, password_hash FROM admin_user WHERE username=? LIMIT 1`,
    [name]
  )
  const account = rows && rows[0]
  if (!account || !verifyPassword(password, account.password_hash)) {
    return { ok: false, msg: '账号或密码错误' }
  }
  const token = crypto.randomBytes(24).toString('hex')
  await query(
    `INSERT INTO admin_session (token, username, created_at) VALUES (?,?,?)`,
    [token, account.username, Date.now()]
  )
  return { ok: true, token, admin: { username: account.username } }
}

async function logout(token) {
  if (token) await query(`DELETE FROM admin_session WHERE token=?`, [token])
  return { ok: true }
}

async function requireAdmin(token) {
  if (!token) return null
  const [rows] = await query(`SELECT username, created_at FROM admin_session WHERE token=? LIMIT 1`, [token])
  const row = rows && rows[0]
  if (!row) return null
  if (Date.now() - Number(row.created_at) > 7 * 86400000) {
    await query(`DELETE FROM admin_session WHERE token=?`, [token])
    return null
  }
  return { username: row.username || 'admin' }
}

async function getCheckinGifts() {
  const doc = await readDoc()
  const gifts = Array.isArray(doc.checkinGifts) ? doc.checkinGifts : []
  if (gifts.length) return gifts
  return (doc.checkinGains || []).map((points, index) => ({
    day: index + 1,
    type: 'points',
    name: `${points} 乐豆`,
    points: Number(points) || 0,
    goodsId: '',
    image: '',
    stock: -1
  }))
}

module.exports = {
  readDoc,
  saveDoc,
  publicDoc,
  withDisplayImages,
  getCheckinGifts,
  draw,
  lotteryRules,
  listDraws,
  login,
  logout,
  requireAdmin
}
