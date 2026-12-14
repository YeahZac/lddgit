const GOODS = [
  {
    id: 'g1',
    name: '家用抽纸',
    spec: '3 包装 · 柔韧不易破',
    points: 280,
    listPoints: 360,
    cover: 'paper',
    stock: 46,
    cycleHours: 36,
    scope: 'paper'
  },
  {
    id: 'g2',
    name: '温和湿巾',
    spec: '80 抽 · 日常清洁',
    points: 320,
    listPoints: 420,
    cover: 'wipe',
    stock: 30,
    cycleHours: 20,
    scope: 'paper'
  },
  {
    id: 'g3',
    name: '纯棉面巾',
    spec: '1 条 · 吸水柔软',
    points: 460,
    listPoints: 590,
    cover: 'towel',
    stock: 18,
    cycleHours: 48,
    scope: 'towel'
  },
  {
    id: 'g4',
    name: '厨房纸巾',
    spec: '2 卷 · 吸油吸水',
    points: 240,
    listPoints: 300,
    cover: 'kitchen',
    stock: 22,
    cycleHours: 28,
    scope: 'paper'
  }
]

const COUPONS = [
  {
    id: 'c1',
    name: '兑换立减券',
    off: 50,
    min: 200,
    scopeText: '全场日用品',
    goods: []
  },
  {
    id: 'c2',
    name: '纸品专享券',
    off: 80,
    min: 280,
    scopeText: '纸巾、湿巾可用',
    goods: ['g1', 'g2', 'g4']
  },
  {
    id: 'c3',
    name: '新人见面券',
    off: 30,
    min: 100,
    scopeText: '全场日用品',
    goods: []
  }
]

const CHECKIN_GAINS = [5, 8, 10, 12, 15, 20, 30]

const BLESSINGS = [
  {
    id: 'm1',
    cat: '早安',
    kicker: '早上好',
    title: '从从容容',
    theme: 'dawn',
    lines: ['新的一天，不必赶。吃过早饭，再出门。', '晨光刚好，记得给自己留一点慢。', '今天也要好好吃饭，身体比日程重要。']
  },
  {
    id: 'm2',
    cat: '早安',
    kicker: '晨安',
    title: '记得吃早饭',
    theme: 'sun',
    lines: ['一碗热的，比一句忙更有用。', '把门打开之前，先把今天过稳。', '早安。家里的人都还在，这就很好。']
  },
  {
    id: 'n1',
    cat: '晚安',
    kicker: '晚上好',
    title: '今天到这里',
    theme: 'night',
    lines: ['白天的事放到白天。现在可以休息了。', '灯暗下来，心也放轻一点。晚安。', '今天已经足够，不必再补做完。']
  },
  {
    id: 'n2',
    cat: '晚安',
    kicker: '晚安',
    title: '睡得安稳',
    theme: 'rose',
    lines: ['愿你一夜好眠，明天仍有精神。', '把担心留在门外，床只用来睡觉。', '夜安。有人惦记你，已经够了。']
  },
  {
    id: 'f1',
    cat: '节日',
    kicker: '节气',
    title: '应时而过',
    theme: 'term',
    lines: ['换了节气，衣服和饭菜也跟着换。', '不急着热闹，一家人齐就是节日。', '这个日子刚刚好，适合打一个电话。']
  },
  {
    id: 'f2',
    cat: '节日',
    kicker: '团圆',
    title: '有空回家',
    theme: 'fest',
    lines: ['路远就说一声，人到了比礼物重要。', '节日不在桌上，在谁还愿意等你。', '把今天这张卡片，先发给家里。']
  },
  {
    id: 'b1',
    cat: '生日',
    kicker: '生日快乐',
    title: '仍被珍惜',
    theme: 'birth',
    lines: ['又长一岁，健康平安比什么都强。', '这一天属于你，其余的事可以晚一点。', '谢谢你还在，生日只是一个提醒。']
  },
  {
    id: 'b2',
    cat: '生日',
    kicker: '送给你',
    title: '岁岁平安',
    theme: 'gift',
    lines: ['不说大话，只祝你吃饭香、睡觉稳。', '蜡烛可以少，人要在。', '生日快乐。今年也要被好好对待。']
  }
]

const MOODS = [
  { id: 'joy', name: '开心', color: '#F8E7C2' },
  { id: 'calm', name: '平静', color: '#E4F0E6' },
  { id: 'miss', name: '想念', color: '#E7EEF8' },
  { id: 'thanks', name: '感恩', color: '#F8E4EA' },
  { id: 'tired', name: '疲惫', color: '#EEEAE4' }
]

function saleEnd(cycleHours) {
  const cycle = cycleHours * 3600000
  return Math.ceil(Date.now() / cycle) * cycle
}

function remainText(end) {
  const diff = Math.max(0, end - Date.now())
  const total = Math.floor(diff / 1000)
  const h = String(Math.floor(total / 3600)).padStart(2, '0')
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
}

let remoteDoc = null

function applyRemote(doc) {
  if (!doc || typeof doc !== 'object') return false
  // 有任一后台字段即采用远程配置，避免因 goods 为空整包丢弃
  const has =
    (Array.isArray(doc.goods) && doc.goods.length) ||
    (Array.isArray(doc.banners) && doc.banners.length) ||
    (Array.isArray(doc.coupons) && doc.coupons.length) ||
    (Array.isArray(doc.checkinGifts) && doc.checkinGifts.length) ||
    (doc.home && typeof doc.home === 'object') ||
    (doc.lottery && typeof doc.lottery === 'object') ||
    (Array.isArray(doc.blessings) && doc.blessings.length)
  if (!has) return false
  remoteDoc = doc
  return true
}

function goodsList() {
  return remoteDoc && remoteDoc.goods && remoteDoc.goods.length ? remoteDoc.goods : GOODS
}

function couponList() {
  return remoteDoc && remoteDoc.coupons && remoteDoc.coupons.length ? remoteDoc.coupons : COUPONS
}

function gainList() {
  return remoteDoc && remoteDoc.checkinGains && remoteDoc.checkinGains.length ? remoteDoc.checkinGains : CHECKIN_GAINS
}

function giftList() {
  if (remoteDoc && Array.isArray(remoteDoc.checkinGifts) && remoteDoc.checkinGifts.length) {
    return remoteDoc.checkinGifts
  }
  return gainList().map((points, index) => ({
    day: index + 1,
    type: 'points',
    name: `${points} 乐豆`,
    points: Number(points) || 0,
    goodsId: '',
    image: '',
    stock: -1
  }))
}

function lotteryConfig() {
  return remoteDoc && remoteDoc.lottery ? remoteDoc.lottery : null
}

const BANNERS = [
  { id: 'b1', kicker: '每日签到', title: '连续签到领乐豆', sub: '第 7 天加得最多', theme: 'gold', url: '/pages/checkin/checkin' },
  { id: 'b2', kicker: '消费领券', title: '日用券可以减乐豆', sub: '纸巾、湿巾、毛巾都能用', theme: 'red', url: '/pages/coupon/coupon' },
  { id: 'b3', kicker: '限时兑换', title: '家用小物正在换', sub: '乐豆够了就能填地址', theme: 'ink', url: '/pages/exchange/exchange' }
]

const STEPS = [
  { steps: 3000, gain: 5 },
  { steps: 6000, gain: 10 },
  { steps: 10000, gain: 20 }
]

const HOME = {
  searchPlaceholder: '搜索纸巾、湿巾、毛巾',
  brandMark: '乐',
  pointsName: '乐豆',
  welcomePoints: 100,
  couponEntry: '消费领券',
  couponEntryDesc: '兑换可减乐豆',
  checkinEntry: '签到有礼',
  exchangeEntry: '限时兑换',
  lotteryEntry: '抽奖',
  lotteryEntryDesc: '花乐豆转一次',
  couponTitle: '可领的券',
  stepsTitle: '步数兑换',
  stepsHint: '授权微信运动后，按档位兑换乐豆',
  checkinTitle: '签到领礼品',
  checkinSub: '连续签到领取礼品，中间断签一天则重新开始',
  saleTitle: '限时兑换',
  couponIntro: '券只在限时兑换里抵乐豆，不能换成现金。同一张券用过之后可以再领。',
  checkinCardTitle: '连续签到礼品',
  checkinRule: '每天签到领取对应礼品；中间断签一天，连续天数从第 1 天重新开始。礼品由后台配置，实物需填写收货地址后发货。',
  mineNote: '照片、便签和心情都保存在这台手机。换手机或清缓存会丢失。这里还没有接入真实发货，兑换单会停在「待发货」。',
  ordersEmpty: '还没有兑换。乐豆够了可以去首页换纸巾或毛巾。',
  exchangeMenu: '纸巾湿巾毛巾'
}

function bannerList() {
  return remoteDoc && remoteDoc.banners && remoteDoc.banners.length ? remoteDoc.banners : BANNERS
}

function blessingList() {
  return remoteDoc && remoteDoc.blessings && remoteDoc.blessings.length ? remoteDoc.blessings : BLESSINGS
}

function moodList() {
  return remoteDoc && remoteDoc.moods && remoteDoc.moods.length ? remoteDoc.moods : MOODS
}

function stepTiers() {
  return remoteDoc && remoteDoc.steps && remoteDoc.steps.length ? remoteDoc.steps : STEPS
}

function homeCopy() {
  return Object.assign({}, HOME, remoteDoc && remoteDoc.home)
}

function findGoods(id) {
  return goodsList().find((item) => item.id === id)
}

function findCoupon(id) {
  return couponList().find((item) => item.id === id)
}

function couponFits(coupon, goods) {
  if (!coupon || !goods) return false
  if (goods.points < coupon.min) return false
  if (coupon.goods.length && coupon.goods.indexOf(goods.id) < 0) return false
  return true
}

module.exports = {
  GOODS,
  COUPONS,
  CHECKIN_GAINS,
  BLESSINGS,
  MOODS,
  saleEnd,
  remainText,
  findGoods,
  findCoupon,
  couponFits,
  applyRemote,
  goodsList,
  couponList,
  gainList,
  giftList,
  lotteryConfig,
  bannerList,
  blessingList,
  moodList,
  stepTiers,
  homeCopy
}
