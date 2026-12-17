
(() => {
  const TOKEN_KEY = 'ldd_admin_token'
  const BASE = location.pathname.indexOf('/ldd') === 0 ? '/ldd' : ''
  const titles = {
    overview: '工作台',
    wxBoard: '优惠券数据', wxActs: '微信优惠券', wxNotify: '核销回调', wxCoupons: '优惠券数据',
    wxWallet: '发券预算',
    bendMerchants: '核销商户', bendCoupons: '门店乐豆券',
    bendUsers: 'B端公司维护', bendStaff: 'B端账号与权限', walletApprove: '预算到账审核',
    home: '首页文案', banners: '轮播', articles: '文章', materials: '系统物品中心', mine: '我的页',
    blessings: '祝福模板', moods: '心情标签', memo: '备忘说明',
    coupons: '首页消费券', checkin: '签到', steps: '步数兑换', goods: '限时兑换', lottery: '抽奖', draws: '中奖记录',
    users: '小程序用户',
    staff: '账号与权限'
  }
  const leads = {
    overview: '今日概览与常用入口。',
    wxBoard: '本公司微信优惠券的领取、核销与优惠金额（仅本公司数据）。',
    wxActs: '',
    wxWallet: '补充本公司「微信优惠券活动预算」。审核到账后记入贵司预算，用于创建活动时预留。',
    walletApprove: '核对结算账户到账后，记入对应公司的发券预算（按公司隔离）。',
    wxNotify: '营销事件推送地址（整商户号配一次）。',
    bendMerchants: '登记可核销档口的微信支付商户号；用户扫该档口收款码付款时才能用券抵扣。',
    bendCoupons: '门店乐豆券（本系统积分权益）。微信支付满减请用「微信优惠券」。',
    coupons: '首页消费券文案（非微信代金券）。',
    home: '改完点右上角保存。',
    banners: '支持跳转本小程序（领券/抽奖等可下拉）、文章、网页或其它小程序。保存不会再回落成默认三条。',
    articles: '轮播与入口可链到这里。',
    materials: '只维护名称/图片/成本/库存/详情（实物、虚拟、种子）。售价与兑换门槛请到「限时兑换」上架；抽奖只引用本页物料 ID。',
    mine: '「我的」页入口名与空状态。',
    blessings: '模板使用与分享次数记在本行。',
    moods: '心情页标签与颜色。',
    memo: '规则说明；用户内容在用户详情查看。',
    checkin: '连续签到领礼品：按天配置乐豆或实物，断签一天从第 1 天重算。',
    steps: '微信步数换乐豆档位。',
    goods: '乐豆限时兑换商品。',
    lottery: '三层开奖：① 谢谢参与占比 → ② 日中奖人数峰顶 → ③ 真奖池内占比（实物 SKU 来自系统物品中心）。',
    draws: '已抽出的记录。',
    users: '点开一行可看备忘、心情与订单。',
    bendUsers: '维护合作公司资料与登录账号；公司名建议与短信报备一致。',
    bendStaff: '仅本公司账号。「整个公司」可管同事并看本公司业务数据；「仅自己」只看自己创建的数据与自己的账号。',
    staff: '平台运营角色与登录账号；控制菜单可见范围。'
  }
  let BEND_DATA_KEYS = ['bendMerchants', 'bendCoupons', 'users', 'wxBoard', 'wxActs', 'wxWallet']
  const HOME_FIELDS = {
    searchPlaceholder: { label: '搜索框提示', hint: '首页搜索框灰色提示文字', wide: true },
    brandMark: { label: '品牌角标', hint: '通常一个字，如「乐」', narrow: true },
    pointsName: { label: '积分名称', hint: '如「乐豆」', narrow: true },
    welcomePoints: { label: '新用户赠豆', hint: '首次进入赠送数量', narrow: true },
    couponEntry: { label: '领券入口标题' },
    couponEntryDesc: { label: '领券入口说明' },
    checkinEntry: { label: '签到入口标题' },
    exchangeEntry: { label: '兑换入口标题' },
    lotteryEntry: { label: '抽奖入口标题' },
    lotteryEntryDesc: { label: '抽奖入口说明' },
    couponTitle: { label: '可领券区标题' },
    stepsTitle: { label: '步数区标题' },
    stepsHint: { label: '步数区说明', wide: true },
    checkinTitle: { label: '签到页标题' },
    checkinSub: { label: '签到页副标题', wide: true },
    saleTitle: { label: '限时兑换标题' },
    couponIntro: { label: '券规则说明', wide: true, tall: true },
    checkinCardTitle: { label: '连续奖励卡片标题' },
    checkinRule: { label: '签到规则正文', wide: true, tall: true },
    mineNote: { label: '我的页提示', wide: true, tall: true },
    ordersEmpty: { label: '兑换单空状态', wide: true },
    exchangeMenu: { label: '兑换类目文案', hint: '如「纸巾湿巾毛巾」' }
  }
  const HOME_SECTIONS = [
    { title: '品牌与搜索', keys: ['brandMark', 'pointsName', 'welcomePoints', 'searchPlaceholder', 'exchangeMenu'] },
    { title: '首页入口', keys: ['couponEntry', 'couponEntryDesc', 'checkinEntry', 'exchangeEntry', 'lotteryEntry', 'lotteryEntryDesc'] },
    { title: '分区标题', keys: ['couponTitle', 'stepsTitle', 'stepsHint', 'saleTitle', 'checkinTitle', 'checkinSub', 'checkinCardTitle'] },
    { title: '规则与提示', keys: ['couponIntro', 'checkinRule', 'mineNote', 'ordersEmpty'] }
  ]
  const MINE_FIELDS = [
    { key: 'mineTitle', label: '页面标题' },
    { key: 'ordersEntry', label: '兑换单入口' },
    { key: 'addressEntry', label: '地址入口' },
    { key: 'ledgerEntry', label: '乐豆明细入口' },
    { key: 'ordersEmpty', label: '兑换单空状态', wide: true }
  ]
  const SAVE_VIEWS = ['home', 'banners', 'coupons', 'checkin', 'steps', 'goods', 'lottery', 'moods', 'mine']
  const NAV_TREE = [
    { key: 'overview', label: '工作台', icon: 'home', solo: true },
    {
      key: 'ops',
      label: '运营商管理',
      icon: 'org',
      children: ['wxBoard', 'wxActs', 'wxWallet', 'bendMerchants', 'bendCoupons']
    },
    { key: 'mini', label: '小程序', icon: 'phone', children: ['home', 'banners', 'articles', 'materials', 'mine', 'blessings', 'moods', 'memo'] },
    { key: 'beans', label: '乐豆', icon: 'bean', children: ['coupons', 'checkin', 'steps', 'goods', 'lottery', 'draws'] },
    { key: 'users', label: '小程序用户', icon: 'users', solo: true },
    {
      key: 'system',
      label: '系统设置',
      icon: 'shield',
      children: ['bendUsers', 'bendStaff', 'walletApprove', 'staff']
    }
  ]
  const VIEW_ICON = {
    overview: 'home', wxBoard: 'board', wxActs: 'batch', wxWallet: 'wallet', wxNotify: 'bell', bendMerchants: 'shop',
    bendCoupons: 'ticket', coupons: 'coupon', home: 'home', banners: 'image', articles: 'doc',
    materials: 'box', mine: 'user', blessings: 'heart', moods: 'smile', memo: 'note',
    checkin: 'check', steps: 'steps', goods: 'gift', lottery: 'dice', draws: 'list',
    users: 'users', bendUsers: 'org', bendStaff: 'key', walletApprove: 'wallet', staff: 'shield'
  }
  const ICON_PATH = {
    home: '<path d="M4 11.2 12 4l8 7.2"/><path d="M7 10.2V20h10V10.2"/>',
    wallet: '<rect x="3.5" y="6" width="17" height="12.5" rx="2"/><path d="M3.5 10h17"/><circle cx="16" cy="14.5" r=".8"/>',
    ticket: '<path d="M5 7.5h14v3a2 2 0 0 0 0 4v3H5v-3a2 2 0 0 0 0-4v-3z"/>',
    phone: '<rect x="7" y="3.5" width="10" height="17" rx="2"/><path d="M11 17.5h2"/>',
    bean: '<ellipse cx="12" cy="12" rx="6.5" ry="8"/><path d="M12 8.5v7"/>',
    users: '<circle cx="9" cy="9" r="2.6"/><path d="M4.5 18.5c.5-2.8 2.4-4.2 4.5-4.2s4 1.4 4.5 4.2"/><circle cx="16.5" cy="9.2" r="2"/><path d="M15.2 14.4c1.7.3 3 1.4 3.5 3.1"/>',
    org: '<path d="M4.5 20V8.5L12 4l7.5 4.5V20"/><path d="M9.5 20v-5h5v5"/>',
    board: '<path d="M5 19V10M10 19V6M15 19v-6M20 19H4"/>',
    batch: '<rect x="5" y="4.5" width="14" height="15" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>',
    bell: '<path d="M6.5 16V11a5.5 5.5 0 0 1 11 0v5l1.2 2H5.3l1.2-2z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    shop: '<path d="M4.5 10h15l-1.2 8.5H5.7L4.5 10z"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/>',
    coupon: '<rect x="4" y="7" width="16" height="10" rx="2"/><path d="M9 7v10M4 12h2M18 12h2"/>',
    image: '<rect x="4.5" y="5.5" width="15" height="13" rx="2"/><circle cx="9" cy="10" r="1.2"/><path d="M5 16.5 9 12l3 3 2.2-2 5.3 4"/>',
    doc: '<path d="M7 3.5h7l4 4V20H7z"/><path d="M14 3.5V8h4M9.5 12.5h5M9.5 16h3.5"/>',
    box: '<path d="M4 8.5 12 4.5l8 4-8 4-8-4z"/><path d="M4 8.5V16l8 4 8-4V8.5"/><path d="M12 12.5V20"/>',
    user: '<circle cx="12" cy="8.5" r="3"/><path d="M5.5 19.5c.8-3.2 3-4.8 6.5-4.8s5.7 1.6 6.5 4.8"/>',
    heart: '<path d="M12 19s-6.2-3.7-6.2-7.4A3.3 3.3 0 0 1 12 8.6a3.3 3.3 0 0 1 6.2 3C18.2 15.3 12 19 12 19z"/>',
    smile: '<circle cx="12" cy="12" r="7.5"/><path d="M9 10.5h.01M15 10.5h.01M9 14.2c.9 1.1 5.1 1.1 6 0"/>',
    note: '<path d="M7 4h8l4 4v12H7z"/><path d="M15 4v4h4M9.5 12.5h5M9.5 16h3"/>',
    check: '<circle cx="12" cy="12" r="7.5"/><path d="M8.5 12.2 11 14.6l4.2-4.6"/>',
    steps: '<path d="M4 18h4v-3.5h4V11h4V7.5h4"/>',
    gift: '<rect x="4.5" y="10" width="15" height="8.5" rx="1.2"/><path d="M4 10h16V7.2H4V10zM12 7.2V18.5"/><path d="M12 7.2c-1.6 0-2.8-1.6-1.8-2.7C11.2 3.4 12 5.4 12 7.2zM12 7.2c1.6 0 2.8-1.6 1.8-2.7C12.8 3.4 12 5.4 12 7.2z"/>',
    dice: '<rect x="5" y="5" width="14" height="14" rx="2.5"/><circle cx="9" cy="9" r=".8"/><circle cx="15" cy="15" r=".8"/><circle cx="12" cy="12" r=".8"/>',
    list: '<path d="M8 7h11M8 12h11M8 17h11"/><circle cx="5" cy="7" r=".7"/><circle cx="5" cy="12" r=".7"/><circle cx="5" cy="17" r=".7"/>',
    key: '<circle cx="8" cy="14" r="3"/><path d="M11 14h8M16.5 14v2.2M19 14v2.2"/>',
    shield: '<path d="M12 3.5 5.5 6.2v5.6c0 3.6 2.7 5.8 6.5 7.2 3.8-1.4 6.5-3.6 6.5-7.2V6.2L12 3.5z"/>'
  }
  function icon(name) {
    return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATH[name] || ICON_PATH.home}</svg>`
  }

  let meAdmin = null
  let moduleCatalog = []
  let doc = null
  let view = 'overview'
  let openGroups = { ops: true, mini: false, beans: false, system: true }
  let bendOrgCache = []
  let bendStaffCache = []
  let wxOrgFilter = ''
  let walletOrgFilter = ''
  let walletApproveFilter = ''
  let walletApproveOrgFilter = ''
  let walletRechargeStatusFilter = ''
  let userQuery = { q: '', channel: '', status: '', page: 1 }
  let bendCouponCache = []
  let bendMerchantCache = []
  let articleQuery = { q: '', status: '' }
  let materialQuery = { q: '', status: '', kind: '' }
  let blessQuery = { cat: '' }
  let wxCouponTab = 'board'
  /** 优惠券活动列表缓存（勿用 template.textContent：template 子节点在 content 片段里，textContent 常为空） */
  let wxActCacheList = []

  function token() { return localStorage.getItem(TOKEN_KEY) || '' }
  async function api(path, method, body) {
    const res = await fetch(BASE + path, {
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: body ? JSON.stringify(body) : undefined
    })
    const json = await res.json().catch(() => ({}))
    if (res.status === 401) {
      localStorage.removeItem(TOKEN_KEY)
      showLogin()
      throw new Error(json.msg || '请重新登录')
    }
    if (!res.ok || json.code) throw new Error(json.msg || '请求失败')
    return json.data
  }

  function showLogin() {
    document.getElementById('loginView').hidden = false
    document.getElementById('app').hidden = true
  }
  function showApp() {
    document.getElementById('loginView').hidden = true
    document.getElementById('app').hidden = false
  }

  function field(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  }

  function fmtTime(ms) {
    const n = Number(ms) || 0
    if (!n) return '—'
    try { return new Date(n).toLocaleString('zh-CN', { hour12: false }) } catch (_) { return String(n) }
  }

  function toStoragePath(value) {
    const raw = String(value || '').trim()
    if (!raw || raw.indexOf('data:') === 0) return ''
    const mediaKey = raw.match(/[?&]key=([^&]+)/i)
    if (mediaKey) {
      try { return '/uploads/' + decodeURIComponent(mediaKey[1]).replace(/^\/+/, '') } catch (_) { return '' }
    }
    const lddPath = raw.match(/\/(ldd\/[^\s?#]+)/i)
    if (lddPath) return '/uploads/' + lddPath[1]
    if (raw.indexOf('/uploads/') === 0 || raw.indexOf('uploads/') === 0 || raw.indexOf('ldd/') === 0) {
      return raw.indexOf('/uploads/') === 0 ? raw : (raw.indexOf('uploads/') === 0 ? '/' + raw : '/uploads/' + raw)
    }
    if (/^https?:\/\//i.test(raw)) return raw
    return ''
  }

  function displayImage(value) {
    const src = String(value || '').trim()
    if (!src) return ''
    if (src.indexOf('data:') === 0) return src
    // 已是本站媒体代理
    if (/\/api\/media\?key=/i.test(src)) {
      if (/^https?:\/\//i.test(src)) return src
      return BASE + (src.indexOf('/') === 0 ? src : '/' + src)
    }
    const storage = toStoragePath(src)
    if (!storage) return ''
    // 外链且不含 ldd/ 时原样；含桶域名的 ldd 图统一走代理，避免保存后裂图
    if (/^https?:\/\//i.test(storage) && !/\/ldd\//i.test(storage)) return storage
    const key = storage.replace(/^\/uploads\//, '')
    return `${BASE}/api/media?key=${encodeURIComponent(key)}`
  }

  /** 强制下载整张图片文件（避免 <a download> 跨域只打开预览） */
  async function downloadImageFile(url, filename) {
    const src = String(url || '').trim()
    if (!src) throw new Error('没有可下载的图片')
    const name = String(filename || 'download.png').replace(/[\\/:*?"<>|]+/g, '_')
    const res = await fetch(src, {
      credentials: 'same-origin',
      headers: token() ? { Authorization: 'Bearer ' + token() } : undefined
    })
    if (!res.ok) throw new Error('下载失败（' + res.status + '）')
    const blob = await res.blob()
    const objectUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = name
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500)
  }

  /** 充值打款方式：对公 / 微信扫码 单选 Tab */
  function payMethodsHtml(payee, remittanceCode) {
    const p = payee || {}
    const code = String(remittanceCode || '').trim()
    const qr = BASE + (p.wxpayQrPath || '/admin/assets/haichuan-wxpay-qr.jpg')
    const uid = 'paytab_' + Math.random().toString(36).slice(2, 9)
    return `
      <div class="pay-methods" data-pay-methods="${uid}">
        <div class="pay-tabs" role="tablist">
          <button type="button" class="pay-tab is-active" role="tab" aria-selected="true" data-pay-tab="bank" data-pay-group="${uid}">对公转账</button>
          <button type="button" class="pay-tab" role="tab" aria-selected="false" data-pay-tab="wx" data-pay-group="${uid}">微信扫码支付</button>
        </div>
        <div class="pay-pane is-active" data-pay-pane="bank" data-pay-group="${uid}">
          ${code ? `<p class="hint" style="margin:0 0 8px">附言请填写识别码 <span class="mono">${field(code)}</span></p>` : '<p class="hint" style="margin:0 0 8px">提交后会生成汇款识别码，附言请填写该码</p>'}
          <p style="margin:0;color:#c62828;font-weight:700;line-height:1.7">
            户名：${field(p.accountName || '—')}<br/>
            开户行：${field(p.bankName || '—')}<br/>
            账号：<span class="mono" style="font-size:18px">${field(p.bankAccount || '—')}</span>
          </p>
        </div>
        <div class="pay-pane" data-pay-pane="wx" data-pay-group="${uid}" hidden>
          <p class="hint" style="margin:0 0 8px">使用微信扫下方收款码付款，金额与申请一致；付款后务必上传转账截图。</p>
          <img src="${field(qr)}" alt="微信收款码" style="display:block;max-width:260px;width:100%;height:auto;border-radius:8px;background:#fff" />
        </div>
        <p class="hint" style="margin:10px 0 0">${field(p.etaHint || '')}</p>
        <p class="hint" style="margin:4px 0 0">技术支持电话 ${field(p.supportPhone || '15918651523')}</p>
      </div>`
  }

  function imgCell(value, attrs, wide) {
    const raw = String(value || '')
    const stored = toStoragePath(raw) || raw
    const src = displayImage(stored)
    const preview = src
      ? `<img class="thumb ${wide ? 'wide' : ''}" src="${field(src)}" />`
      : `<div class="img-empty">无图</div>`
    return `<div class="img-cell">${preview}<div class="img-actions">
      <button class="ghost" type="button" data-upload ${attrs}>上传</button>
      <button class="danger" type="button" data-clear-img ${attrs} ${stored ? '' : 'disabled'}>清除</button>
    </div><input type="hidden" ${attrs} data-k="image" value="${field(stored)}" /></div>`
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
  }

  async function uploadImage(folder) {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'image/*'
      input.onchange = async () => {
        const file = input.files && input.files[0]
        if (!file) return reject(new Error('没有选择图片'))
        try {
          const dataUrl = await readFileAsDataUrl(file)
          resolve(await api('/api/admin/upload', 'POST', {
            folder, filename: file.name, mime: file.type || 'image/jpeg', data: dataUrl
          }))
        } catch (err) { reject(err) }
      }
      input.click()
    })
  }

  function permKey(name) {
    if (name === 'wxCoupons') return 'wxBoard'
    return name
  }

  function expandSelectedModules(selected) {
    const out = []
    const seen = new Set()
    for (const raw of selected || []) {
      const keys = raw === 'wxCoupons' ? ['wxBoard', 'wxActs'] : [raw]
      for (const key of keys) {
        if (seen.has(key)) continue
        seen.add(key)
        out.push(key)
      }
    }
    return out
  }

  function hasPerm(key) {
    if (!meAdmin) return false
    if (meAdmin.isSuper) return true
    const perms = meAdmin.permissions || []
    if (perms.indexOf(key) >= 0) return true
    if ((key === 'wxBoard' || key === 'wxActs' || key === 'wxNotify') && perms.indexOf('wxCoupons') >= 0) return true
    return false
  }

  function canSee(name) {
    if (!meAdmin) return false
    if (name === 'overview') return true
    if (meAdmin.isSuper) return true
    const key = permKey(name)
    if (!hasPerm(key)) return false
    if (SAVE_VIEWS.indexOf(name) >= 0 || name === 'draws' || name === 'memo' || name === 'articles' || name === 'materials' || name === 'blessings') {
      return !!(meAdmin.isOpsOrg)
    }
    return true
  }

  const BANNER_PATHS = [
    { path: '/pages/home/home', label: '首页' },
    { path: '/pages/coupon/coupon', label: '领券' },
    { path: '/pages/wx-coupon/wx-coupon', label: '微信优惠券' },
    { path: '/pages/home/home', label: '首页（含签到）' },
    { path: '/pages/checkin/checkin', label: '签到（已并入首页）' },
    { path: '/pages/lottery/lottery', label: '抽奖' },
    { path: '/pages/exchange/exchange', label: '限时兑换' },
    { path: '/pages/goods/goods', label: '商品详情' },
    { path: '/pages/orders/orders', label: '我的订单' },
    { path: '/pages/ledger/ledger', label: '乐豆明细' },
    { path: '/pages/mine/mine', label: '我的' },
    { path: '/pages/memo/memo', label: '备忘' },
    { path: '/pages/bless/bless', label: '祝福' },
    { path: '/pages/mood/mood', label: '心情' },
    { path: '/pages/address/address', label: '收货地址' },
    { path: '/pages/profile/profile', label: '个人资料' }
  ]

  function linkOf(item) {
    const link = (item && item.link) || {}
    const type = link.type || (item && item.url ? 'path' : 'path')
    return {
      type,
      path: link.path || (type === 'path' ? (item && item.url) || '' : ''),
      htmlUrl: link.htmlUrl || '',
      articleId: link.articleId || '',
      appId: link.appId || '',
      mpPath: link.mpPath || ''
    }
  }

  function pathPresetOptions(currentPath) {
    const cur = String(currentPath || '').trim()
    const known = BANNER_PATHS.some((p) => p.path === cur)
    const opts = BANNER_PATHS.map(
      (p) => `<option value="${field(p.path)}" ${cur === p.path ? 'selected' : ''}>${field(p.label)}（${field(p.path)}）</option>`
    ).join('')
    return `<option value="__custom__" ${!known && cur ? 'selected' : ''}>自定义路径…</option>
      <option value="" ${!cur ? 'selected' : ''}>请选择页面</option>
      ${opts}`
  }

  function linkEditor(index, item) {
    const link = linkOf(item)
    const known = BANNER_PATHS.some((p) => p.path === String(link.path || '').trim())
    const showCustomPath = link.type === 'path' && !!String(link.path || '').trim() && !known
    return `<div class="link-box">
      <select data-b="${index}" data-link="type">
        <option value="path" ${link.type==='path'?'selected':''}>小程序路径</option>
        <option value="html" ${link.type==='html'?'selected':''}>HTML地址</option>
        <option value="article" ${link.type==='article'?'selected':''}>文章</option>
        <option value="miniprogram" ${link.type==='miniprogram'?'selected':''}>其它小程序</option>
      </select>
      <select data-b="${index}" data-link="pathPreset" ${link.type==='path'?'':'hidden'}>
        ${pathPresetOptions(link.path)}
      </select>
      <input data-b="${index}" data-link="path" placeholder="/pages/自定义路径" value="${field(link.path)}" ${showCustomPath ? '' : 'hidden'} />
      <input data-b="${index}" data-link="htmlUrl" placeholder="https://..." value="${field(link.htmlUrl)}" ${link.type==='html'?'':'hidden'} />
      <input data-b="${index}" data-link="articleId" placeholder="文章ID（可搜索）" list="articleOptions" value="${field(link.articleId)}" ${link.type==='article'?'':'hidden'} />
      <input data-b="${index}" data-link="appId" placeholder="AppID" value="${field(link.appId)}" ${link.type==='miniprogram'?'':'hidden'} />
      <input data-b="${index}" data-link="mpPath" placeholder="对方页面路径" value="${field(link.mpPath)}" ${link.type==='miniprogram'?'':'hidden'} />
    </div>`
  }

  function host() { return document.getElementById('viewHost') }

  function openModal(html) {
    const el = document.getElementById('modalHost')
    el.innerHTML = html
    el.hidden = false
    // 所有弹窗统一挂错误区，避免校验/接口失败写到遮罩后的 appErr「像没反应」
    const body = el.querySelector('.modal .body')
    if (body && !el.querySelector('#modalErr')) {
      const err = document.createElement('div')
      err.className = 'err'
      err.id = 'modalErr'
      body.insertBefore(err, body.firstChild)
    }
  }
  function closeModal() {
    if (window.LddRichEditor && window.LddRichEditor.destroy) {
      try { window.LddRichEditor.destroy('artRichHost') } catch (_) {}
    }
    const el = document.getElementById('modalHost')
    el.hidden = true
    el.innerHTML = ''
  }
  /** 弹窗打开时错误写进 #modalErr，否则写 appErr（避免被遮罩挡住像“没反应”） */
  function setFormErr(msg) {
    const text = String(msg || '')
    const ok = text === '已保存' || text.indexOf('已保存') === 0
    const modalErr = document.getElementById('modalErr')
    if (modalErr && document.getElementById('modalHost') && !document.getElementById('modalHost').hidden) {
      modalErr.textContent = text
      modalErr.style.color = ok ? '#15803d' : ''
      try { modalErr.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (_) {}
      return
    }
    const appErr = document.getElementById('appErr')
    if (appErr) {
      appErr.textContent = text
      appErr.style.color = ok ? '#15803d' : ''
    }
  }
  function markInvalid(el, on) {
    if (!el) return
    el.classList.toggle('is-invalid', !!on)
  }

  // 供 rich-editor 插图
  window.lddAdminApi = {
    uploadImage,
    displayImage,
    toStoragePath
  }
  function openDrawer(html) {
    const el = document.getElementById('drawerHost')
    el.innerHTML = html
    el.hidden = false
  }
  function closeDrawer() {
    const el = document.getElementById('drawerHost')
    el.hidden = true
    el.innerHTML = ''
  }

  function renderNav() {
    const chev = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'
    const nav = document.getElementById('sideNav')
    nav.innerHTML = NAV_TREE.map((group) => {
      if (group.solo) {
        if (!canSee(group.key)) return ''
        return `<button class="nav-solo ${view === group.key ? 'on' : ''}" type="button" data-view="${group.key}">${icon(group.icon)}<span class="nav-text">${group.label}</span></button>`
      }
      const kids = group.children.filter(canSee)
      if (!kids.length) return ''
      if (kids.length === 1) {
        const only = kids[0]
        return `<button class="nav-solo ${view === only ? 'on' : ''}" type="button" data-view="${only}">${icon(VIEW_ICON[only] || group.icon)}<span class="nav-text">${titles[only]}</span></button>`
      }
      const open = !!openGroups[group.key]
      const childOn = kids.indexOf(view) >= 0
      return `<div class="nav-group ${open ? 'open' : ''}" data-group="${group.key}">
        <button class="nav-l1 ${open ? 'open' : ''} ${childOn ? 'current' : ''}" type="button" data-toggle="${group.key}" aria-expanded="${open ? 'true' : 'false'}">
          ${icon(group.icon)}<span class="nav-text">${group.label}</span>${chev}
        </button>
        <div class="nav-l2">
          ${kids.map((key) => `<button type="button" data-view="${key}" class="${view === key ? 'on' : ''}">${icon(VIEW_ICON[key] || 'home')}<span class="nav-text">${titles[key]}</span></button>`).join('')}
        </div>
      </div>`
    }).join('')
  }

  function checks(name, selected, only) {
    // 核销回调整商户号只配一次，后台不再展示入口
    const source = only
      ? moduleCatalog.filter((item) => only.indexOf(item.key) >= 0 && item.key !== 'wxNotify')
      : moduleCatalog.filter((item) => item.key !== 'staff' && item.key !== 'overview' && item.key !== 'wxNotify')
    const groups = []
    source.forEach((item) => {
      let group = groups.find((row) => row.name === item.group)
      if (!group) { group = { name: item.group, items: [] }; groups.push(group) }
      group.items.push(item)
    })
    return groups.map((group) => `
      <div style="margin-bottom:8px">
        <div class="hint">${group.name}</div>
        ${group.items.map((item) => `
          <label style="display:inline-flex;align-items:center;gap:4px;margin:0 10px 6px 0;font-size:13px">
            <input type="checkbox" data-${name}="${item.key}" ${selected.indexOf(item.key) >= 0 ? 'checked' : ''} style="width:auto;height:auto" />
            ${item.label}
          </label>`).join('')}
      </div>`).join('')
  }

  const WORK = [
    { title: '运营商管理', items: [
      ['wxBoard', '看领取、核销与优惠金额'],
      ['wxActs', '创建微信支付优惠券活动'],
      ['wxWallet', '补充发券预算、查看预留'],
      ['bendMerchants', '登记可核销档口商户号'],
      ['bendCoupons', '门店乐豆券']
    ]},
    { title: '系统设置', items: [
      ['bendUsers', '维护 B 端公司资料'],
      ['bendStaff', '开 B 端登录账号'],
      ['walletApprove', '确认预算打款到账'],
      ['staff', '运营角色与权限']
    ]},
    { title: '小程序与乐豆', items: [
      ['users', '查看小程序用户'],
      ['home', '改首页文案'],
      ['goods', '改限时兑换'],
      ['lottery', '改抽奖']
    ]}
  ]

  function bendScopeText(user) {
    if (!user) return '仅自己'
    return user.bendDataScope === 'company' ? '整个公司' : '仅自己'
  }

  function bendScopeControls(scope) {
    const companyOn = scope === 'company'
    return `
      <div class="scope-box">
        <div class="scope-title">公司数据范围 <em>*</em></div>
        <p class="hint">单选。整个公司：可看管本公司全部业务与同事账号。仅自己：只看自己创建的核销商户/优惠券活动/预算申请，以及领过这些券的用户；账号列表也只显示自己。</p>
        <label class="check-pill"><input type="radio" name="bendDataScope" value="self" ${companyOn ? '' : 'checked'} /><span>仅自己创建的数据</span></label>
        <label class="check-pill"><input type="radio" name="bendDataScope" value="company" ${companyOn ? 'checked' : ''} /><span>整个公司的数据</span></label>
      </div>`
  }

  function syncBendScopeUi() {}

  async function renderOverview() {
    const data = await api('/api/admin/overview')
    const tones = ['blue', 'orange', 'green', 'rose']
    const metricIcon = {
      rechargeCount: 'wallet', walletBalance: 'wallet', rechargePending: 'wallet', rechargePendingAmount: 'wallet',
      usersTotal: 'users', usersToday: 'user', usersActive7: 'steps',
      couponsOn: 'ticket', claimsTotal: 'coupon', claimsToday: 'ticket',
      drawsToday: 'dice', drawsTotal: 'list', ordersPending: 'box', orgsTotal: 'org'
    }
    const metrics = (data.metrics || []).map((item, index) => `
      <div class="metric tone-${tones[index % tones.length]}">
        <span class="metric-ico">${icon(metricIcon[item.key] || 'board')}</span>
        <div><div class="label">${field(item.label)}</div><div class="value">${item.value}</div></div>
      </div>`).join('')
    const blocks = WORK.map((block) => {
      const rows = block.items.filter((item) => canSee(item[0])).map((item) => `
        <button class="task-row" type="button" data-view="${item[0]}">
          <strong>${field(titles[item[0]])}</strong><span>${field(item[1])}</span>
        </button>`).join('')
      if (!rows) return ''
      return `<section class="task-block"><h2>${block.title}</h2>${rows}</section>`
    }).join('')
    const todos = (data.todos || []).filter((item) => !item.view || canSee(item.view)).map((item) => `
      <div class="todo-row">
        <span>${field(item.label)}</span>
        ${item.view ? `<button class="ghost" type="button" data-view="${item.view}">${item.value}</button>` : `<strong>${item.value}</strong>`}
      </div>`).join('')
    const tiles = WORK.flatMap((block) => block.items).filter((item) => canSee(item[0])).slice(0, 6).map((item) => `
      <button class="shortcut" type="button" data-view="${item[0]}">${icon(VIEW_ICON[item[0]] || 'home')}<span>${field(titles[item[0]])}</span></button>`).join('')
    host().innerHTML = `
      <div class="grid-metrics">${metrics}</div>
      <div class="layout-2">
        <div class="panel">${blocks || '<p class="hint">这个账号还没有可进入的菜单。</p>'}</div>
        <div class="side-stack">
          <div class="panel">
            <h2>常用功能</h2>
            <div class="shortcut-grid">${tiles || '<p class="hint">暂无入口</p>'}</div>
          </div>
          <div class="panel">
            <h2>${data.scope === 'ops' ? '全站待看' : field(data.organizationName || '本公司')}</h2>
            ${todos || '<p class="hint">今天没有待看的数。</p>'}
          </div>
        </div>
      </div>`
  }

  function homeControl(key, value) {
    const meta = HOME_FIELDS[key] || { label: key }
    const span = meta.wide ? ' span-2' : ''
    const hint = meta.hint ? `<span class="sub">${field(meta.hint)}</span>` : ''
    if (meta.tall) {
      return `<div class="field-item${span}"><label>${field(meta.label)}</label><textarea data-home="${key}" rows="3">${field(value)}</textarea>${hint}</div>`
    }
    return `<div class="field-item${span}"><label>${field(meta.label)}</label><input data-home="${key}" value="${field(value)}" />${hint}</div>`
  }
  function renderHome() {
    const home = doc.home || {}
    const known = new Set(HOME_SECTIONS.flatMap((s) => s.keys))
    const extra = Object.keys(home).filter((k) => !known.has(k))
    const sections = HOME_SECTIONS.map((sec) => `
      <section class="form-section">
        <h3>${sec.title}</h3>
        <div class="field-grid">${sec.keys.map((key) => homeControl(key, home[key] ?? '')).join('')}</div>
      </section>`).join('')
    const extraBlock = extra.length ? `
      <section class="form-section">
        <h3>其它字段</h3>
        <div class="field-grid">${extra.map((key) => homeControl(key, home[key] ?? '')).join('')}</div>
      </section>` : ''
    host().innerHTML = `<div class="form-card">${sections}${extraBlock}</div>`
  }
  function renderMemo() {
    host().innerHTML = `<div class="panel">
      <p class="hint">备忘 / 祝福 / 心情已并入「用户运营」。用户产生的备忘、心情发表可在「小程序用户 → 详情」查看。</p>
      <p class="hint">规则说明：事项可勾选完成；倒数日可取消提醒；删除前请确认。开启云端同步后记录会进库。</p>
    </div>`
  }
  function renderMine() {
    const home = doc.home || {}
    host().innerHTML = `<div class="form-card"><section class="form-section">
      <h3>我的页文案</h3>
      <div class="field-grid">${MINE_FIELDS.map((item) => {
        const span = item.wide ? ' span-2' : ''
        return `<div class="field-item${span}"><label>${field(item.label)}</label><input data-home="${item.key}" value="${field(home[item.key] || '')}" /></div>`
      }).join('')}</div>
    </section></div>`
  }
  function renderBanners() {
    const rows = doc.banners.map((item, index) => `
      <tr>
        <td>${imgCell(item.image, `data-b="${index}"`, true)}</td>
        <td><input data-b="${index}" data-k="kicker" value="${field(item.kicker)}" /></td>
        <td><input data-b="${index}" data-k="title" value="${field(item.title)}" /></td>
        <td><input data-b="${index}" data-k="sub" value="${field(item.sub)}" /></td>
        <td><select data-b="${index}" data-k="theme">${['gold','red','ink'].map((t)=>`<option ${item.theme===t?'selected':''}>${t}</option>`).join('')}</select></td>
        <td>${linkEditor(index, item)}</td>
        <td><button class="danger" type="button" data-del-b="${index}">删除</button></td>
      </tr>`).join('')
    host().innerHTML = `<div class="tools"><button class="ghost" type="button" id="addBanner">加一条轮播</button>
      <span class="hint">有图显示图片轮播；没图用配色底。跳转：本小程序 / HTML / 文章 / 其它小程序。</span></div>
      <datalist id="articleOptions"></datalist>
      <div class="table-card">
        <div class="table-head"><h2>轮播列表</h2></div>
        <table><thead><tr><th>图片</th><th>角标</th><th>标题</th><th>副标题</th><th>颜色</th><th>跳转</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="7">还没有轮播</td></tr>'}</tbody></table>
      </div>`
    api('/api/admin/articles?status=on').then((data) => {
      const dl = document.getElementById('articleOptions')
      if (!dl) return
      dl.innerHTML = (data.list || []).map((a) => `<option value="${field(a.id)}">${field(a.title)}</option>`).join('')
    }).catch(() => {})
  }
  function renderSteps() {
    const rows = doc.steps.map((item, index) => `
      <tr>
        <td><input data-s="${index}" data-k="steps" type="number" value="${item.steps}" /></td>
        <td><input data-s="${index}" data-k="gain" type="number" value="${item.gain}" /></td>
        <td><button class="danger" type="button" data-del-s="${index}">删除</button></td>
      </tr>`).join('')
    host().innerHTML = `<table><thead><tr><th>步数</th><th>乐豆</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="tools"><button class="ghost" type="button" id="addStep">加一档</button></div>`
  }
  async function renderBlessings() {
    const themes = ['dawn','sun','night','rose','term','fest','birth','gift']
    const cats = ['早安', '晚安', '节日', '生日']
    const qs = new URLSearchParams({ cat: blessQuery.cat || '' })
    const data = await api('/api/admin/blessings?' + qs.toString())
    const rows = (data.list || []).map((item) => `
      <tr>
        <td>${item.image ? `<img class="thumb" src="${field(displayImage(item.image))}" />` : '<div class="img-empty">无</div>'}</td>
        <td>${field(item.cat)}</td>
        <td>${field(item.title)}<div class="hint">${field(item.kicker)}</div></td>
        <td>${field(item.theme)}</td>
        <td>${(item.lines || []).slice(0,2).map(field).join('<br/>')}</td>
        <td>${item.useCount||0}</td>
        <td>${item.shareFriendCount||0} / ${item.shareGroupCount||0} / ${item.shareBtnCount||0}</td>
        <td>${item.saveCount||0}</td>
        <td>
          <button class="ghost" type="button" data-edit-bless="${field(item.id)}">编辑</button>
          <button class="danger" type="button" data-del-bless-id="${field(item.id)}">删除</button>
        </td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="tools" style="margin:0 0 12px">
        <select id="blessCatFilter"><option value="">全部分类</option>${cats.map((c)=>`<option value="${c}" ${blessQuery.cat===c?'selected':''}>${c}</option>`).join('')}</select>
        <button class="ghost" type="button" id="blessFilter">筛选</button>
        <button class="primary" type="button" id="addBlessTpl">新建模板</button>
      </div>
      <p class="hint">分类与小程序一致：早安 / 晚安 / 节日 / 生日。使用=打开详情；分享=好友/群/按钮；保存=存相册。</p>
      <table><thead><tr><th>图</th><th>分类</th><th>标题</th><th>配色</th><th>句子</th><th>使用</th><th>分享(友/群/钮)</th><th>保存</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="9">还没有模板</td></tr>'}</tbody></table>`
    window.__blessThemes = themes
    window.__blessCats = cats
    window.__blessCache = data.list || []
  }

  async function renderArticles() {
    const qs = new URLSearchParams({ q: articleQuery.q || '', status: articleQuery.status || '' })
    const data = await api('/api/admin/articles?' + qs.toString())
    const rows = (data.list || []).map((item) => `
      <tr>
        <td>${item.cover ? `<img class="thumb" src="${field(displayImage(item.cover))}" />` : '<div class="img-empty">无</div>'}</td>
        <td>${field(item.title)}<div class="hint">${field(item.id)}</div></td>
        <td>${item.externalUrl ? '外链' : '正文'}</td>
        <td>${item.status === 'off' ? '下架' : '发布'}</td>
        <td>
          <button class="ghost" type="button" data-edit-article="${field(item.id)}">编辑</button>
          <button class="danger" type="button" data-del-article="${field(item.id)}">删除</button>
        </td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="tools" style="margin:0 0 12px">
        <input id="articleQ" placeholder="搜标题" value="${field(articleQuery.q)}" />
        <select id="articleStatus"><option value="">全部</option><option value="on" ${articleQuery.status==='on'?'selected':''}>发布</option><option value="off" ${articleQuery.status==='off'?'selected':''}>下架</option></select>
        <button class="ghost" type="button" id="articleSearch">查询</button>
        <button class="primary" type="button" id="addArticle">新建文章</button>
      </div>
      <table><thead><tr><th>封面</th><th>标题</th><th>类型</th><th>状态</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5">还没有文章</td></tr>'}</tbody></table>`
    window.__articleCache = data.list || []
  }

  async function renderMaterials() {
    const qs = new URLSearchParams({
      q: materialQuery.q || '',
      status: materialQuery.status || '',
      kind: materialQuery.kind || ''
    })
    const data = await api('/api/admin/materials?' + qs.toString())
    const rows = (data.list || []).map((item, index) => {
      const price = item.priceYuan != null ? item.priceYuan : ((Number(item.priceCent) || 0) / 100).toFixed(2)
      const cost = item.costYuan != null ? item.costYuan : ((Number(item.costCent) || 0) / 100).toFixed(2)
      const purchase = item.purchaseUrl
        ? `<a href="${field(item.purchaseUrl)}" target="_blank" rel="noopener">打开</a>`
        : '—'
      return `
      <tr>
        <td>
          <div class="tools" style="gap:4px;margin:0">
            <button class="ghost" type="button" data-sort-material="${field(item.id)}" data-dir="up" title="上移">↑</button>
            <button class="ghost" type="button" data-sort-material="${field(item.id)}" data-dir="down" title="下移">↓</button>
            <span class="hint">${item.sortOrder != null ? item.sortOrder : index}</span>
          </div>
        </td>
        <td>${item.image ? `<img class="thumb" src="${field(displayImage(item.image))}" />` : '<div class="img-empty">无</div>'}</td>
        <td style="max-width:120px;word-break:break-all">${field(item.id)}</td>
        <td>${field(item.kindLabel || item.kind || '实物')}</td>
        <td>${field(item.name)}${item.subtitle ? `<div class="hint">${field(item.subtitle)}</div>` : ''}</td>
        <td>¥${field(price)}</td>
        <td>${field(cost)}</td>
        <td>${purchase}</td>
        <td>${item.stock}${item.stockAlarm > 0 && item.stock <= item.stockAlarm ? ' <span class="hint" style="color:#c00">预警</span>' : ''}</td>
        <td>
          <button class="ghost" type="button" data-toggle-material-status="${field(item.id)}" data-status="${item.status === 'off' ? 'on' : 'off'}">
            ${item.status === 'off' ? '停用' : '启用'}
          </button>
        </td>
        <td>
          <button class="ghost" type="button" data-edit-material="${field(item.id)}">编辑</button>
          <button class="danger" type="button" data-del-material="${field(item.id)}">删除</button>
        </td>
      </tr>`
    }).join('')
    host().innerHTML = `
      <div class="tools" style="margin:0 0 12px">
        <input id="materialQ" placeholder="搜名称/编号" value="${field(materialQuery.q)}" />
        <select id="materialKind">
          <option value="">全部类型</option>
          <option value="physical" ${materialQuery.kind==='physical'?'selected':''}>实物</option>
          <option value="virtual" ${materialQuery.kind==='virtual'?'selected':''}>虚拟</option>
          <option value="seed" ${materialQuery.kind==='seed'?'selected':''}>种子</option>
        </select>
        <select id="materialStatus"><option value="">全部状态</option><option value="on" ${materialQuery.status==='on'?'selected':''}>启用</option><option value="off" ${materialQuery.status==='off'?'selected':''}>停用</option></select>
        <button class="ghost" type="button" id="materialSearch">查询</button>
        <button class="primary" type="button" id="addMaterial">新增物料</button>
      </div>
      <p class="hint">系统物品中心：只维护名称/图片/成本/库存/详情。售卖价与兑换门槛请到「限时兑换」配置；抽奖奖池只引用本页物料 ID（SKU）。</p>
      <table><thead><tr>
        <th>排序</th><th>图</th><th>ID</th><th>类型</th><th>名称</th><th>参考价</th><th>成本</th><th>采购</th><th>库存</th><th>状态</th><th></th>
      </tr></thead>
      <tbody>${rows || '<tr><td colspan="11">还没有物料</td></tr>'}</tbody></table>`
    window.__materialCache = data.list || []
  }
  function renderMoods() {
    const rows = doc.moods.map((item, index) => `
      <tr>
        <td><input data-m="${index}" data-k="name" value="${field(item.name)}" /></td>
        <td><input data-m="${index}" data-k="color" value="${field(item.color)}" /></td>
        <td><button class="danger" type="button" data-del-m="${index}">删除</button></td>
      </tr>`).join('')
    host().innerHTML = `<table><thead><tr><th>名称</th><th>颜色</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="tools"><button class="ghost" type="button" id="addMood">加一个心情</button></div>`
  }
  function renderGoods() {
    const rows = doc.goods.map((item, index) => `
      <tr>
        <td>${imgCell(item.image, `data-g="${index}"`)}</td>
        <td><input data-g="${index}" data-k="id" value="${field(item.id)}" /></td>
        <td>
          <input data-g="${index}" data-k="name" value="${field(item.name)}" />
          <div class="hint">物料 <input data-g="${index}" data-k="materialId" value="${field(item.materialId||'')}" placeholder="物料ID" style="min-width:110px" />
          <button class="ghost" type="button" data-pick-material="${index}">选用</button></div>
        </td>
        <td><input data-g="${index}" data-k="spec" value="${field(item.spec)}" /></td>
        <td><input data-g="${index}" data-k="points" type="number" value="${item.points}" /></td>
        <td><input data-g="${index}" data-k="listPoints" type="number" value="${item.listPoints}" /></td>
        <td><input data-g="${index}" data-k="stock" type="number" value="${item.stock}" /></td>
        <td><input data-g="${index}" data-k="cycleHours" type="number" value="${item.cycleHours}" /></td>
        <td><select data-g="${index}" data-k="cover">${['paper','wipe','towel','kitchen'].map((c)=>`<option ${item.cover===c?'selected':''}>${c}</option>`).join('')}</select></td>
        <td><select data-g="${index}" data-k="scope"><option value="paper" ${item.scope==='towel'?'':'selected'}>纸品</option><option value="towel" ${item.scope==='towel'?'selected':''}>毛巾</option></select></td>
        <td><button class="danger" type="button" data-del-g="${index}">删除</button></td>
      </tr>`).join('')
    host().innerHTML = `<p class="hint">可从「物料中心」选用，回填名称/图片/库存/乐豆参考价。</p>
      <table><thead><tr><th>图片</th><th>编号</th><th>名称/物料</th><th>规格</th><th>乐豆</th><th>原价</th><th>库存</th><th>周期</th><th>封面</th><th>范围</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="tools"><button class="ghost" type="button" id="addGoods">加一件商品</button></div>`
  }
  function renderCoupons() {
    const rows = doc.coupons.map((item, index) => `
      <tr>
        <td><input data-c="${index}" data-k="name" value="${field(item.name)}" /></td>
        <td><input data-c="${index}" data-k="off" type="number" value="${item.off}" /></td>
        <td><input data-c="${index}" data-k="min" type="number" value="${item.min}" /></td>
        <td><input data-c="${index}" data-k="scopeText" value="${field(item.scopeText)}" /></td>
        <td><input data-c="${index}" data-k="goods" value="${field((item.goods||[]).join(','))}" /></td>
        <td><button class="danger" type="button" data-del-c="${index}">删除</button></td>
      </tr>`).join('')
    host().innerHTML = `<p class="hint">这是小程序首页的消费券。门店自己发的券在「门店券」，微信代金券在「微信支付」。</p>
      <table><thead><tr><th>名称</th><th>减免</th><th>门槛</th><th>范围文案</th><th>商品编号</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="tools"><button class="ghost" type="button" id="addCoupon">加一张券</button></div>`
  }
  function renderCheckin() {
    if (!Array.isArray(doc.checkinGifts) || !doc.checkinGifts.length) {
      doc.checkinGifts = (doc.checkinGains || [5, 8, 10, 12, 15, 20, 30]).map((points, index) => ({
        day: index + 1,
        type: 'points',
        name: `${points} 乐豆`,
        points: Number(points) || 0,
        goodsId: '',
        image: '',
        stock: -1
      }))
    }
    const goodsOpts = (doc.goods || []).map((g) =>
      `<option value="${field(g.id)}">${field(g.name)}</option>`
    ).join('')
    const rows = doc.checkinGifts.map((item, index) => `
      <tr>
        <td>第 ${index + 1} 天</td>
        <td><select data-cg="${index}" data-k="type">
          <option value="points" ${item.type !== 'goods' ? 'selected' : ''}>乐豆</option>
          <option value="goods" ${item.type === 'goods' ? 'selected' : ''}>实物礼品</option>
        </select></td>
        <td><input data-cg="${index}" data-k="name" value="${field(item.name)}" placeholder="礼品名称" /></td>
        <td><input data-cg="${index}" data-k="points" type="number" min="0" value="${item.type === 'goods' ? 0 : Number(item.points || 0)}" ${item.type === 'goods' ? 'disabled' : ''} /></td>
        <td><select data-cg="${index}" data-k="goodsId" ${item.type !== 'goods' ? 'disabled' : ''}>
          <option value="">选择商品</option>
          ${(doc.goods || []).map((g) =>
            `<option value="${field(g.id)}" ${String(item.goodsId) === String(g.id) ? 'selected' : ''}>${field(g.name)}</option>`
          ).join('')}
        </select></td>
        <td><button class="danger" type="button" data-del-cg="${index}">删除</button></td>
      </tr>`).join('')
    host().innerHTML = `
      <p class="hint">参考连续签到领礼：用户每天领对应档位；中间断签一天则从第 1 天重新开始；配完一轮后循环。实物礼品会生成 0 乐豆订单。</p>
      <table>
        <thead><tr><th>天数</th><th>类型</th><th>名称</th><th>乐豆</th><th>实物商品</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6">暂无档位</td></tr>'}</tbody>
      </table>
      <div class="tools">
        <button class="ghost" type="button" id="addCheckinGift">加一天</button>
      </div>
      <template id="checkinGoodsOpts">${goodsOpts}</template>`
  }
  async function loadMaterialPicker(force) {
    if (!force && Array.isArray(window.__materialPickerCache)) return window.__materialPickerCache
    try {
      const data = await api('/api/admin/materials/picker')
      window.__materialPickerCache = data.list || []
    } catch (_) {
      window.__materialPickerCache = window.__materialPickerCache || []
    }
    return window.__materialPickerCache
  }

  function materialSelectHtml(selectedId, prizeIndex) {
    const list = window.__materialPickerCache || []
    const selected = String(selectedId || '')
    const hit = list.find((m) => String(m.id) === selected)
    const thumb = hit && hit.image
      ? `<img class="thumb" src="${field(displayImage(hit.image))}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:6px" />`
      : `<div class="img-empty" style="width:36px;height:36px;font-size:11px">无图</div>`
    const opts = [
      `<option value="">请选择物料</option>`,
      ...list.map((m) => {
        const id = String(m.id || '')
        const label = `${m.name || '未命名'} · ${id} · 库存${m.stock != null ? m.stock : '—'}`
        return `<option value="${field(id)}" ${id === selected ? 'selected' : ''}>${field(label)}</option>`
      })
    ]
    if (selected && !hit) {
      opts.splice(1, 0, `<option value="${field(selected)}" selected>${field(selected)}（未在启用列表）</option>`)
    }
    return `<div class="material-pick" style="display:flex;gap:8px;align-items:center;min-width:220px">
      ${thumb}
      <select class="field" data-p="${prizeIndex}" data-k="materialId" data-material-select="${prizeIndex}" style="min-width:160px;flex:1">
        ${opts.join('')}
      </select>
    </div>`
  }

  function applyMaterialToPrize(prizeIndex, materialId) {
    if (!doc.lottery) doc.lottery = { prizes: [] }
    if (!Array.isArray(doc.lottery.prizes)) doc.lottery.prizes = []
    const prize = doc.lottery.prizes[Number(prizeIndex)]
    if (!prize) return
    const id = String(materialId || '').trim()
    if (!id) {
      prize.materialId = ''
      prize.goodsId = ''
      return
    }
    const list = window.__materialPickerCache || []
    const m = list.find((item) => String(item.id) === id)
    prize.type = 'goods'
    prize.materialId = id
    prize.goodsId = id
    if (m) {
      prize.name = m.name || prize.name
      if (m.image) prize.image = toStoragePath(m.image) || m.image
      if (Number(m.stock) > 0) prize.stock = Number(m.stock)
      if (!(Number(prize.weight) > 0)) prize.weight = 10
    }
  }

  async function renderLottery() {
    if (!doc.lottery || typeof doc.lottery !== 'object') doc.lottery = { prizes: [] }
    const lottery = doc.lottery
    if (!Array.isArray(lottery.prizes)) lottery.prizes = []
    await loadMaterialPicker(false)
    const emptyRate = lottery.emptyRatePercent != null ? Number(lottery.emptyRatePercent) : 70
    const winRate = Math.max(0, 100 - emptyRate)
    const realWeights = lottery.prizes
      .filter((p) => p.status !== 'off' && p.type !== 'empty' && Number(p.weight) > 0 && Number(p.stock) !== 0)
      .reduce((s, p) => s + Math.max(0, Number(p.weight) || 0), 0)
    const rows = lottery.prizes.map((item, index) => {
      const w = Math.max(0, Number(item.weight) || 0)
      const poolShare = realWeights > 0 && item.type !== 'empty' && item.status !== 'off' && w > 0 && Number(item.stock) !== 0
        ? ((w / realWeights) * 100).toFixed(2)
        : '—'
      const absRate =
        item.type === 'empty'
          ? emptyRate.toFixed(1)
          : poolShare === '—'
            ? '—'
            : ((Number(poolShare) / 100) * winRate).toFixed(2)
      const sku = item.type === 'goods' ? (item.materialId || item.goodsId || '') : ''
      return `
      <tr>
        <td>${item.type === 'goods' ? imgCell(item.image, `data-p="${index}"`) : (item.image ? imgCell(item.image, `data-p="${index}"`) : '<div class="img-empty">—</div>')}</td>
        <td><input data-p="${index}" data-k="id" value="${field(item.id)}" style="min-width:72px" /></td>
        <td><input data-p="${index}" data-k="name" value="${field(item.name)}" /></td>
        <td><select data-p="${index}" data-k="type">
          <option value="empty" ${item.type==='empty'?'selected':''}>谢谢参与</option>
          <option value="points" ${item.type==='points'?'selected':''}>乐豆</option>
          <option value="goods" ${item.type==='goods'?'selected':''}>实物</option>
        </select></td>
        <td><input data-p="${index}" data-k="value" type="number" value="${item.value || 0}" title="乐豆面值" ${item.type!=='points'?'disabled':''} /></td>
        <td><select data-p="${index}" data-k="rarity">
          ${['N','R','SR','SSR'].map((r)=>`<option value="${r}" ${(String(item.rarity||'N').toUpperCase())===r?'selected':''}>${r}</option>`).join('')}
        </select></td>
        <td>
          ${item.type === 'goods'
            ? materialSelectHtml(sku, index)
            : '<span class="hint">—</span>'}
        </td>
        <td>
          <input data-p="${index}" data-k="weight" type="number" min="0" step="0.01" value="${item.weight}" title="池内相对权重，会换算为池内占比" ${item.type==='empty'?'disabled':''} />
          <div class="hint">池内约 ${poolShare}${poolShare==='—'?'':'%'}</div>
        </td>
        <td><span class="hint">${absRate}${absRate==='—'?'':'%'}</span></td>
        <td><input data-p="${index}" data-k="stock" type="number" value="${item.stock}" title="-1 不限；实物以物料库存为准" /></td>
        <td><select data-p="${index}" data-k="status"><option value="on" ${item.status!=='off'?'selected':''}>on</option><option value="off" ${item.status==='off'?'selected':''}>off</option></select></td>
        <td><button class="danger" type="button" data-del-p="${index}">删除</button></td>
      </tr>`
    }).join('')
    host().innerHTML = `
      <div class="panel" style="padding:12px 14px;margin-bottom:14px">
        <strong>开奖三层校验（对齐全民优享）</strong>
        <ol class="hint" style="margin:8px 0 0;padding-left:18px;line-height:1.7">
          <li>① 谢谢参与占比：决定「谢谢参与」还是进入真奖。</li>
          <li>② 日中奖人数峰顶：达到后当日剩余抽奖全部谢谢参与。</li>
          <li>③ 真奖池内占比：在真奖里按权重分配乐豆/实物（实物 SKU 来自系统物品中心）。</li>
        </ol>
        <p class="hint" style="margin:8px 0 0">绝对中奖率 = 真中奖概率 × 池内占比。防作弊另见下方：每日次数、人均真中、新号限制、软/硬保底。</p>
      </div>
      <h3 style="margin:0 0 8px;font-size:15px">①② 概率与基础消耗</h3>
      <div class="grid-2">
        <div><label>标题</label><input id="lotteryTitle" value="${field(lottery.title)}" /></div>
        <div><label>单次消耗乐豆</label><input id="lotteryCost" type="number" value="${lottery.cost}" /></div>
        <div><label>谢谢参与占比 %（核心）</label><input id="lotteryEmptyRate" type="number" min="0" max="100" step="0.1" value="${emptyRate}" /></div>
        <div><label>真中奖概率 %（只读）</label><input class="field" value="${winRate.toFixed(1)}" disabled /></div>
        <div><label>日中奖人数峰顶</label><input id="lotteryWinUserCap" type="number" value="${lottery.dailyWinUserCap != null ? lottery.dailyWinUserCap : 100}" /><div class="hint">0=不限制</div></div>
        <div><label>每人每日抽奖次数</label><input id="lotteryLimit" type="number" value="${lottery.dailyLimit}" /></div>
      </div>
      <label>对外规则文案（一行一条，勿写概率/峰顶）</label>
      <textarea id="lotteryCustomRules" class="field" rows="4" placeholder="每次抽奖消耗 xx 乐豆">${field((lottery.customRules || []).join('\n'))}</textarea>

      <h3 style="margin:18px 0 8px;font-size:15px">全局与防作弊</h3>
      <div class="grid-2">
        <div><label>每人每日真中奖上限</label><input id="lotteryUserWinCap" type="number" value="${lottery.maxWinsPerUserPerDay != null ? lottery.maxWinsPerUserPerDay : 3}" /></div>
        <div><label>新号限制实物（注册满小时）</label><input id="lotteryNewAccountHours" type="number" step="0.001" value="${lottery.newAccountHours != null ? lottery.newAccountHours : 24}" /><div class="hint">未满则不可中实物；0=不限制</div></div>
        <div><label>软保底（连续未中）</label><input id="lotterySoftMiss" type="number" value="${lottery.softMiss != null ? lottery.softMiss : 2}" /><div class="hint">达到后提高 R 及以上权重</div></div>
        <div><label>软保底权重倍数</label><input id="lotterySoftBoost" type="number" min="1" step="0.1" value="${lottery.softBoost != null ? lottery.softBoost : 3}" /></div>
        <div><label>硬保底（连续未中）</label><input id="lotteryHardMiss" type="number" value="${lottery.hardMiss != null ? lottery.hardMiss : 50}" /><div class="hint">达到后强制真奖</div></div>
      </div>

      <h3 style="margin:18px 0 8px;font-size:15px">③ 奖池选项（中奖后二次分配）</h3>
      <p class="hint">实物请在「SKU」下拉里单选物料（展示图片预览、名称、ID、库存），会自动回填名称/图片。池内占比由权重归一化；绝对中奖率只读。</p>
      <div style="margin:0 0 8px"><button class="ghost" type="button" id="refreshMaterialPicker">刷新物料列表</button></div>
      <table><thead><tr>
        <th>图</th><th>ID</th><th>名称</th><th>类型</th><th>面值</th><th>稀有</th><th>物料（图/名称/ID）</th><th>池内权重%</th><th>绝对中奖率</th><th>库存</th><th>状态</th><th></th>
      </tr></thead><tbody>${rows || '<tr><td colspan="12">还没有奖品</td></tr>'}</tbody></table>
      <div class="tools"><button class="ghost" type="button" id="addPrize">加一个奖</button></div>`
  }
  async function renderDraws() {
    const data = await api('/api/admin/draws?limit=50')
    const rows = (data.list || []).map((item) => `
      <tr><td>${field(item.createdAt||item.created_at||'')}</td><td>${field(item.clientId||'')}</td>
      <td>${field(item.prizeName||'')}</td><td>${field(item.prizeType||'')}</td><td>${item.prizeValue||0}</td></tr>`).join('')
    host().innerHTML = `<table><thead><tr><th>时间</th><th>用户</th><th>奖品</th><th>类型</th><th>面值</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5">还没有人抽过</td></tr>'}</tbody></table>`
  }

  async function renderUsers() {
    const qs = new URLSearchParams({
      q: userQuery.q || '', channel: userQuery.channel || '', status: userQuery.status || '',
      page: String(userQuery.page || 1), pageSize: '20'
    })
    const data = await api('/api/admin/users?' + qs.toString())
    const rows = (data.list || []).map((item) => `
      <tr>
        <td>${item.avatar ? `<img class="thumb" src="${field(item.avatar)}" />` : '<div class="img-empty">无</div>'}</td>
        <td>${field(item.nickName)}<div class="hint">${field(item.profileHint)}</div></td>
        <td style="max-width:140px;word-break:break-all">${field(item.openid)}</td>
        <td>${field(item.phone || '—')}</td>
        <td>${item.points}</td>
        <td>${field(item.organizationName || item.channel || '默认')}</td>
        <td>${item.orderCount} / ${item.couponCount}</td>
        <td>${field(item.lastActiveAt)}</td>
        <td>${item.status === 'disabled' ? '停用' : '正常'}</td>
        <td>
          <button class="ghost" type="button" data-user-detail="${encodeURIComponent(JSON.stringify(item))}">详情</button>
          <button class="ghost" type="button" data-user-status="${field(item.openid)}" data-status="${item.status === 'disabled' ? 'active' : 'disabled'}">${item.status === 'disabled' ? '启用' : '停用'}</button>
        </td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="tools" style="margin:0 0 12px">
        <input id="userQ" placeholder="搜昵称/openid/手机/渠道" value="${field(userQuery.q)}" style="min-width:220px" />
        <input id="userChannel" placeholder="渠道名称" value="${field(userQuery.channel)}" />
        <select id="userStatus">
          <option value="">全部状态</option>
          <option value="active" ${userQuery.status==='active'?'selected':''}>正常</option>
          <option value="disabled" ${userQuery.status==='disabled'?'selected':''}>停用</option>
        </select>
        <button class="ghost" type="button" id="userSearch">查询</button>
      </div>
      <div class="panel" style="padding:0;overflow:auto">
        <table>
          <thead><tr><th>头像</th><th>昵称</th><th>openid</th><th>手机</th><th>乐豆</th><th>渠道</th><th>订单/券</th><th>最近活跃</th><th>状态</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="10">暂无用户</td></tr>'}</tbody>
        </table>
      </div>
      <div class="tools">
        <span class="hint">共 ${data.total || 0} 人 · 第 ${data.page || 1} 页</span>
        <button class="ghost" type="button" id="userPrev" ${Number(data.page)<=1?'disabled':''}>上一页</button>
        <button class="ghost" type="button" id="userNext" ${(Number(data.page)*Number(data.pageSize))>=Number(data.total||0)?'disabled':''}>下一页</button>
      </div>`
  }

  async function renderWxCoupons() {
    const qs = (meAdmin.isSuper || meAdmin.isOpsOrg) && wxOrgFilter
      ? `?organizationId=${encodeURIComponent(wxOrgFilter)}`
      : ''
    const reqs = [
      api('/api/admin/wx-coupons/dashboard' + qs),
      api('/api/admin/wx-coupons/activities' + qs)
    ]
    if (meAdmin.isSuper || meAdmin.isOpsOrg) reqs.push(api('/api/admin/organizations'))
    const [board, acts, orgsData] = await Promise.all(reqs)
    const orgOptions = ((orgsData && orgsData.list) || []).filter((o) => !o.isOps)
      .map((o) => `<option value="${o.id}" ${String(wxOrgFilter)===String(o.id)?'selected':''}>${field(o.name)}</option>`).join('')
    const pay = board.pay || acts.pay || {}
    const sum = board.summary || {}
    const availCell = (beginAt, endAt) => {
      const now = Date.now()
      let winHint = ''
      if (beginAt && now < beginAt) winHint = '<div class="hint" style="color:#b45309">尚未开始</div>'
      else if (endAt && now > endAt) winHint = '<div class="hint" style="color:#b91c1c">已过期</div>'
      return `<div class="hint">起 ${fmtTime(beginAt)}</div><div class="hint">止 ${fmtTime(endAt)}</div>${winHint}`
    }
    /** 列表用紧凑一行：起止各占一行，避免领取+可用叠在同列撑高 */
    const timeRangeCompact = (beginAt, endAt) => {
      const now = Date.now()
      let mark = ''
      if (beginAt && now < beginAt) mark = ' <span style="color:#b45309">未开始</span>'
      else if (endAt && now > endAt) mark = ' <span style="color:#b91c1c">已过期</span>'
      return `<div class="hint" style="white-space:nowrap">${fmtTime(beginAt) || '—'} ~</div><div class="hint" style="white-space:nowrap">${fmtTime(endAt) || '—'}${mark}</div>`
    }
    const stockRows = (board.byStock || []).map((item) => `
      <tr>
        <td>${field(item.name)}<div class="hint mono">${field(item.stockId)}</div></td>
        <td>${item.faceYuan} 元</td>
        <td>${availCell(item.availableBeginTime, item.availableEndTime)}</td>
        <td><div class="hint">${fmtTime(item.createdAt)}</div></td>
        <td>${item.receiveCnt} / ${item.receiveUsers} 人</td>
        <td>${item.redeemCnt} / ${item.redeemUsers} 人</td>
        <td>${(item.redeemRate * 100).toFixed(1)}%</td>
        <td>¥ ${Number(item.subsidyYuan || 0).toFixed(2)}</td>
      </tr>`).join('')
    const wxStatusHtml = (item) => {
      const eff = String((item && item.wxStatusEffective) || item || '').toLowerCase()
      if (eff === 'expired') return '<span class="tag" style="background:#fee2e2;color:#b91c1c">已过期</span>'
      if (eff === 'running') return '<span class="tag ok">运营中</span>'
      if (eff === 'activating') return '<span class="tag warn">激活中</span>'
      if (eff === 'unactivated' || eff === 'created') return '<span class="tag warn">待激活</span>'
      if (eff === 'paused') return '<span class="tag">已暂停</span>'
      if (eff === 'stoped' || eff === 'stopped') return '<span class="tag">已停止</span>'
      return `<span class="tag">${field((item && item.wxStatus) || item || '—')}</span>`
    }
    const shelfStatusHtml = (item) => {
      const eff = String((item && item.statusEffective) || '').toLowerCase()
      if (eff === 'expired') return '<span class="tag" style="background:#fee2e2;color:#b91c1c">已过期</span>'
      if (eff === 'pending') return '<span class="tag warn">待开始</span>'
      if (eff === 'off' || item.status === 'off') return '<span class="tag">停用</span>'
      return '<span class="tag ok">启用</span>'
    }
    wxActCacheList = (acts.list || []).slice().sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
    const actRows = wxActCacheList.map((item) => {
      const wxSt = String(item.wxStatus || '').toLowerCase()
      const expired = item.window === 'ended' || item.statusEffective === 'expired'
      const needActivate =
        !expired && (wxSt === 'unactivated' || wxSt === 'created' || wxSt === 'activating')
      const beginAt = Number(item.availableBeginTime) || 0
      const endAt = Number(item.availableEndTime) || 0
      const claimBeginAt = Number(item.claimBeginTime) || beginAt
      const claimEndAt = Number(item.claimEndTime) || endAt
      return `
      <tr>
        <td>${field(item.displayTitle || item.name)}<div class="hint mono">${field(item.stockId)}</div></td>
        <td>${item.faceYuan} 元<div class="hint">满 ${item.thresholdYuan}</div><div class="hint">每人 ${Math.max(1, Number(item.perUserLimit) || 1)} 张</div></td>
        <td>${shelfStatusHtml(item)}</td>
        <td>${wxStatusHtml(item)}</td>
        <td>${timeRangeCompact(claimBeginAt, claimEndAt)}</td>
        <td>${timeRangeCompact(beginAt, endAt)}</td>
        <td><div class="hint">${fmtTime(item.createdAt)}</div></td>
        <td>
          ¥ ${((item.frozenCent || 0) / 100).toFixed(2)} / ¥ ${(((item.boundConsumedCent != null ? item.boundConsumedCent : item.consumedCent) || 0) / 100).toFixed(2)}
          <div class="hint">已领 ${item.claimedCount || 0} 张（¥ ${((item.claimedCent || 0) / 100).toFixed(2)}）${(item.outstandingClaimCent || 0) > 0
            ? ` · 未核销占用 ¥ ${((item.outstandingClaimCent || 0) / 100).toFixed(2)}`
            : ''}</div>
        </td>
        <td>
          ${needActivate
            ? `<button class="primary" type="button" data-wx-act-activate="${field(item.id)}">激活投放</button>`
            : ''}
          <button class="ghost" type="button" data-wx-act-qr="${field(item.id)}">领取码</button>
          ${expired
            ? ''
            : `<button class="ghost" type="button" data-wx-act-toggle="${field(item.id)}" data-status="${item.status === 'off' ? 'on' : 'off'}">${item.status === 'off' ? '启用' : '停用'}</button>`}
          <button class="ghost" type="button" data-wx-act-edit="${field(item.id)}">编辑</button>
          ${(item.frozenCent || 0) > 0
            ? `<button class="ghost" type="button" data-wx-release="${field(item.id)}">释放未用预留</button>`
            : ''}
          <button class="danger" type="button" data-wx-act-del="${field(item.id)}">删除</button>
        </td>
      </tr>`
    }).join('')
    const recvRows = (board.recentReceives || []).slice(0, 12).map((item) => `
      <tr>
        <td>${field(item.name || item.stockId)}</td>
        <td>${item.faceYuan} 元</td>
        <td class="mono">${field((item.openid || '').slice(0, 12))}…</td>
        <td>${item.receiveTime ? new Date(item.receiveTime).toLocaleString() : ''}</td>
      </tr>`).join('')
    const redeemRows = (board.recentRedeems || []).slice(0, 12).map((item) => `
      <tr>
        <td class="mono">${field((item.couponId || '').slice(0, 14))}</td>
        <td>${field(item.subMchid)}</td>
        <td>补贴 ¥ ${Number(item.otherContributeYuan || 0).toFixed(2)}</td>
        <td>${item.redeemTime ? new Date(item.redeemTime).toLocaleString() : ''}</td>
        <td>${field(item.source)}</td>
      </tr>`).join('')
    const isOpsView = !!(meAdmin.isSuper || meAdmin.isOpsOrg)
    const checklist = isOpsView
      ? (board.setupChecklist || []).map((item) => `
      <div class="todo-row">
        <span>${item.done ? '✓' : '○'} ${field(item.label)}</span>
        <span class="hint">${field(item.owner || '')}</span>
      </div>`).join('')
      : ''

    host().innerHTML = `
      ${wxCouponTab === 'board' ? `
        <div class="tools">
          ${isOpsView ? `<select id="wxOrgFilter" class="field" style="width:auto;min-width:160px"><option value="">全部公司</option>${orgOptions}</select>` : ''}
          <button class="ghost" type="button" id="wxRefreshStat">刷新今日统计</button>
        </div>
        <div class="metric-strip">
          <div class="metric"><div><div class="label">领取张数</div><div class="value">${sum.receiveCnt || 0}</div></div></div>
          <div class="metric"><div><div class="label">领取人数</div><div class="value">${sum.receiveUsers || 0}</div></div></div>
          <div class="metric"><div><div class="label">核销人数</div><div class="value">${sum.redeemUsers || 0}</div></div></div>
          <div class="metric"><div><div class="label">核销率</div><div class="value">${((sum.redeemRate || 0) * 100).toFixed(1)}%</div></div></div>
          <div class="metric"><div><div class="label">今日优惠金额</div><div class="value">¥ ${Number(sum.subsidyYuan || 0).toFixed(2)}</div></div></div>
        </div>
        <div class="table-card">
          <div class="table-head"><h2>今日分批次</h2></div>
          <table>
            <thead><tr><th>活动</th><th>面额</th><th>可用时间</th><th>创建时间</th><th>领取</th><th>核销</th><th>核销率</th><th>优惠金额</th></tr></thead>
            <tbody>${stockRows || '<tr><td colspan="8">今日暂无数据</td></tr>'}</tbody>
          </table>
        </div>
        <div class="layout-split">
          <div class="table-card">
            <div class="table-head"><h2>最近领取</h2></div>
            <table><thead><tr><th>活动</th><th>面额</th><th>用户</th><th>时间</th></tr></thead>
            <tbody>${recvRows || '<tr><td colspan="4">暂无领取记录</td></tr>'}</tbody></table>
          </div>
          <div class="table-card">
            <div class="table-head"><h2>最近核销</h2></div>
            <table><thead><tr><th>券</th><th>核销商户</th><th>优惠金额</th><th>时间</th><th>来源</th></tr></thead>
            <tbody>${redeemRows || '<tr><td colspan="5">暂无核销记录</td></tr>'}</tbody></table>
          </div>
        </div>
      ` : ''}
      ${wxCouponTab === 'acts' ? `
        <div class="tools">
          ${isOpsView ? `<select id="wxOrgFilter" class="field" style="width:auto;min-width:160px"><option value="">筛选公司</option>${orgOptions}</select>` : ''}
          <button class="primary" type="button" id="openCreateStock">创建优惠券活动</button>
          <button class="ghost" type="button" id="wxSyncStocks">同步微信状态</button>
        </div>
        <p class="hint" style="margin:0 0 10px">创建后先写入列表并后台激活，弹窗不必久等。API 建的代金券通常<strong>不会</strong>出现在商户平台「管理代金券」里，请点「同步微信状态」用接口核对批次号（如 ${field(((acts.list || [])[0] && (acts.list || [])[0].stockId) || '—')}）。</p>
        <p class="hint" style="margin:0 0 10px"><strong>核销说明</strong>：用户领券后到<strong>本活动绑定档口</strong>扫收款码付款才会自动抵扣。「已核销」只统计这些绑定商户上的优惠金额；已领取未核销会占用预留，释放时不会全额退回。</p>
        <div id="wxSyncResult" class="hint" style="margin:0 0 10px"></div>
        <div class="table-card">
          <div class="table-head"><h2>优惠券活动</h2></div>
          <table>
            <thead><tr><th>活动</th><th>面额/门槛</th><th>状态</th><th>微信状态</th><th>领取时间</th><th>支付可用</th><th>创建时间</th><th>预留 / 已核销（本档口）</th><th></th></tr></thead>
            <tbody>${actRows || '<tr><td colspan="9">还没有活动。请先补充发券预算、登记核销商户，再点「创建优惠券活动」。</td></tr>'}</tbody>
          </table>
        </div>
        <template id="wxOrgOptions">${orgOptions}</template>
      ` : ''}
      ${wxCouponTab === 'notify' ? `
        <div class="panel page-intro" style="margin-bottom:12px">
          <p>营销事件推送整商户号只配一次。回调地址：<code>https://ldd.linyio.com/api/wxpay/notify</code>，AppID 必填。需云托管已配 <code>WX_PAY_APIV3_KEY</code> 与商户 API 证书。</p>
        </div>
        <div class="tools">
          <button class="ghost" type="button" id="wxRemoteStatus">查询微信当前回调</button>
          <button class="primary" type="button" id="wxSetCallback">写入本服务回调地址</button>
        </div>
        <div class="panel">
          <div id="wxNotifyResult" class="hint">点上方按钮查询或写入。写入成功后，新建活动会走本服务核销入库。</div>
        </div>
        ${isOpsView && checklist ? `<div class="panel" style="margin-top:12px">
          <div class="table-head"><h2>发券接入清单（仅运营可见）</h2></div>
          ${checklist}
        </div>` : ''}
      ` : ''}`
  }

  function rechargeStatusTag(item) {
    const st = item && item.status
    const cls = st === 'credited' ? 'ok' : st === 'rejected' ? 'bad' : st === 'pending' ? 'warn' : ''
    return `<span class="tag ${cls}">${field((item && item.statusLabel) || st || '—')}</span>`
  }

  async function renderWxWallet() {
    const isOps = !!(meAdmin.isSuper || meAdmin.isOpsOrg)
    const orgId = isOps ? (walletOrgFilter || '') : String(meAdmin.organizationId || '')
    const status = walletRechargeStatusFilter || ''
    const rechargeParams = new URLSearchParams()
    if (isOps && orgId) rechargeParams.set('organizationId', orgId)
    if (status) rechargeParams.set('status', status)
    const rechargeQs = rechargeParams.toString() ? `?${rechargeParams}` : ''
    const [recharges, orgsData] = await Promise.all([
      api('/api/admin/wallet/recharges' + rechargeQs),
      isOps ? api('/api/admin/organizations') : Promise.resolve({ list: [] })
    ])
    const orgs = ((orgsData && orgsData.list) || []).filter((o) => !o.isOps)
    const walletQs = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : ''
    const [walletData, ledgers] = await Promise.all([
      api('/api/admin/wallet' + (isOps ? walletQs : (orgId ? `?organizationId=${encodeURIComponent(orgId)}` : ''))),
      api('/api/admin/wallet/ledgers' + (isOps ? walletQs : (orgId ? `?organizationId=${encodeURIComponent(orgId)}` : '')))
    ])
    const w = walletData.wallet || { availableYuan: 0, frozenYuan: 0, consumedYuan: 0 }
    const payee = walletData.payee || recharges.payee || {}
    const pay = walletData.pay || {}
    const showAll = isOps && !orgId
    const orgSelect = [`<option value="" ${!orgId ? 'selected' : ''}>全部公司</option>`]
      .concat(orgs.map((o) => `<option value="${o.id}" ${String(orgId)===String(o.id)?'selected':''}>${field(o.name)}</option>`))
      .join('')
    const rechargeRows = (recharges.list || []).map((item) => `
      <tr>
        <td>${field(item.organizationName || item.organizationId || '—')}</td>
        <td class="mono">${field(item.remittanceCode)}</td>
        <td>¥ ${Number(item.amountYuan).toFixed(2)}</td>
        <td>${rechargeStatusTag(item)}</td>
        <td>${field(item.payerName || '—')}<div class="hint">${field(item.bankSerial || '')}</div></td>
        <td>${item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}</td>
        <td>
          ${item.status === 'pending' ? `<button class="ghost" type="button" data-show-transfer="${field(item.id)}">打款信息</button>` : ''}
          ${item.receiptPath ? `<a class="hint" href="${field(displayImage(item.receiptPath))}" target="_blank" rel="noopener">回单</a>` : ''}
          ${item.status === 'rejected' && item.rejectReason ? `<div class="hint" style="color:var(--color-danger)">驳回：${field(item.rejectReason)}</div>` : ''}
          ${item.status === 'pending' ? `<div class="hint">${field(item.etaHint || payee.etaHint || '')}</div>` : ''}
        </td>
      </tr>`).join('')
    const ledgerRows = (ledgers.list || []).map((item) => `
      <tr>
        ${showAll ? `<td>${field(item.organizationName || item.organizationId || '—')}</td>` : ''}
        <td>${field(item.kind)}</td>
        <td>¥ ${Number(item.amountYuan).toFixed(2)}</td>
        <td>可发起 ${(item.availableAfter/100).toFixed(2)} / 预留 ${(item.frozenAfter/100).toFixed(2)}</td>
        <td>${field(item.remark || item.refType)}</td>
        <td>${item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}</td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="panel page-intro" style="margin-bottom:12px">
        <p class="hint" style="margin:0">这里记的是贵司<strong>微信优惠券活动预算</strong>，不是平台抽成账户。补充预算并审核到账后，可用于创建优惠券活动；用户核销时由<strong>微信支付</strong>按券面额抵扣优惠。预算按公司隔离。${showAll ? '当前为全部汇总，请切换公司查看单户。' : ''}</p>
      </div>
      <div class="tools">
        ${isOps ? `<select id="walletOrgFilter" class="field" style="width:auto;min-width:180px">${orgSelect}</select>` : ''}
        <select id="walletRechargeStatusFilter" class="field" style="width:auto">
          <option value="" ${status===''?'selected':''}>全部状态</option>
          <option value="pending" ${status==='pending'?'selected':''}>待确认</option>
          <option value="credited" ${status==='credited'?'selected':''}>已入预算</option>
          <option value="rejected" ${status==='rejected'?'selected':''}>已驳回</option>
        </select>
        <button class="primary" type="button" id="openApplyRecharge">补充发券预算</button>
        ${canSee('walletApprove') ? `<button class="ghost" type="button" data-view="walletApprove">去预算到账审核</button>` : ''}
      </div>
      <div class="metric-strip">
        <div class="metric"><div><div class="label">${showAll ? '全部可发起预算' : '可发起预算'}</div><div class="value">¥ ${Number(w.availableYuan || 0).toFixed(2)}</div></div></div>
        <div class="metric"><div><div class="label">${showAll ? '全部活动预留' : '活动预留'}</div><div class="value">¥ ${Number(w.frozenYuan || 0).toFixed(2)}</div></div></div>
        <div class="metric"><div><div class="label">${showAll ? '全部已核销优惠' : '已核销优惠'}</div><div class="value">¥ ${Number(w.consumedYuan || 0).toFixed(2)}</div></div></div>
        <div class="metric"><div><div class="label">微信支付制券方</div><div class="value" style="font-size:14px">${field(pay.mchId || payee.mchId || '1118007658')}</div></div></div>
      </div>
      <div class="panel" style="margin-bottom:12px">
        <h2>预算打款方式</h2>
        <p class="hint" style="margin:0 0 8px">打款至下方结算账户，确认到账后记入贵司发券预算，用于微信支付优惠券活动，并非转入平台经营账户抽成。</p>
        ${payMethodsHtml(payee, '')}
      </div>
      <div class="table-card" style="margin-bottom:12px">
        <div class="table-head"><h2>预算补充记录</h2></div>
        <table>
          <thead><tr><th>公司</th><th>汇款识别码</th><th>金额</th><th>状态</th><th>付款信息</th><th>申请时间</th><th>说明</th></tr></thead>
          <tbody>${rechargeRows || '<tr><td colspan="7">暂无记录</td></tr>'}</tbody>
        </table>
      </div>
      <div class="table-card">
        <div class="table-head"><h2>预算变动明细</h2></div>
        <table>
          <thead><tr>${showAll ? '<th>公司</th>' : ''}<th>类型</th><th>金额</th><th>预算快照</th><th>备注</th><th>时间</th></tr></thead>
          <tbody>${ledgerRows || `<tr><td colspan="${showAll ? 6 : 5}">暂无明细</td></tr>`}</tbody>
        </table>
      </div>
      <template id="walletMeta">${field(JSON.stringify({ orgId, orgs, payee, organization: walletData.organization || null, list: recharges.list || [] }))}</template>`
  }

  async function renderWalletApprove() {
    const status = walletApproveFilter == null ? '' : walletApproveFilter
    const orgId = walletApproveOrgFilter || ''
    const qs = new URLSearchParams()
    if (status) qs.set('status', status)
    if (orgId) qs.set('organizationId', orgId)
    const data = await api('/api/admin/wallet/recharges?' + qs.toString())
    const orgs = data.organizations || []
    const orgSelect = [`<option value="">全部公司</option>`]
      .concat(orgs.map((o) => `<option value="${o.id}" ${String(orgId)===String(o.id)?'selected':''}>${field(o.name)}</option>`))
      .join('')
    const payee = data.payee || {}
    const rows = (data.list || []).map((item) => `
      <tr>
        <td>${field(item.organizationName || item.organizationId)}</td>
        <td class="mono">${field(item.remittanceCode)}</td>
        <td>¥ ${Number(item.amountYuan).toFixed(2)}</td>
        <td>${rechargeStatusTag(item)}${item.status === 'rejected' && item.rejectReason ? `<div class="hint" style="color:var(--color-danger)">${field(item.rejectReason)}</div>` : ''}</td>
        <td>${field(item.payerName || '—')}<div class="hint">${field(item.bankSerial || '')}</div>
          ${item.receiptPath ? `<a class="hint" href="${field(displayImage(item.receiptPath))}" target="_blank" rel="noopener">回单</a>` : ''}</td>
        <td>${item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}</td>
        <td>
          ${item.status === 'pending' ? `
            <button class="primary" type="button" data-open-approve="${field(item.id)}">确认入预算</button>
            <button class="danger" type="button" data-reject-recharge="${field(item.id)}">驳回</button>
          ` : item.status === 'rejected' ? `<span class="hint">已驳回</span>` : `<span class="hint">已入预算</span>`}
        </td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="panel page-intro" style="margin-bottom:12px">
        <p>确认结算账户已收到该公司预算打款后，记入其<strong>发券预算</strong>（用于微信支付优惠券活动，非平台抽成）。请对照回单与识别码；驳回单可筛选查看。</p>
        ${payMethodsHtml(payee, '')}
      </div>
      <div class="tools">
        <select id="walletApproveOrgFilter" class="field" style="width:auto;min-width:160px">${orgSelect}</select>
        <select id="walletApproveFilter" class="field" style="width:auto">
          <option value="" ${status===''?'selected':''}>全部状态</option>
          <option value="pending" ${status==='pending'?'selected':''}>待确认</option>
          <option value="credited" ${status==='credited'?'selected':''}>已入预算</option>
          <option value="rejected" ${status==='rejected'?'selected':''}>已驳回</option>
        </select>
      </div>
      <div class="table-card">
        <div class="table-head"><h2>预算到账审核</h2></div>
        <table>
          <thead><tr><th>公司</th><th>汇款识别码</th><th>金额</th><th>状态</th><th>付款/回单</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7">暂无单据</td></tr>'}</tbody>
        </table>
      </div>
      <template id="approveMeta">${field(JSON.stringify({ list: data.list || [], payee }))}</template>`
  }

  async function renderBendMerchants() {
    const data = await api('/api/admin/bend-merchants')
    bendMerchantCache = data.list || []
    const orgOptions = (data.organizations || []).map((org) => `<option value="${org.id}">${field(org.name)}</option>`).join('')
    const rows = bendMerchantCache.map((item) => `
      <tr>
        <td>${field(item.name)}<div class="hint">${field(item.organizationName)}</div></td>
        <td>${field(item.stallName)}</td>
        <td class="mono">${field(item.subMchid)}</td>
        <td>${field(item.entryTypeLabel || '-')}<div class="hint">${field(item.payModeLabel || '')}</div></td>
        <td>${field(item.contact)}<div class="hint">${field(item.phone)}</div></td>
        <td>${item.status === 'off' ? '停用' : '启用'}</td>
        <td>
          ${item.canMakeLeduoPayQr === false ? '' : `<button class="ghost" type="button" data-mch-pay-qr="${field(item.subMchid)}">付款码</button>`}
          <button class="ghost" type="button" data-mch-edit="${field(item.subMchid)}">编辑</button>
          <button class="danger" type="button" data-mch-del="${field(item.subMchid)}">删除</button>
        </td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="panel" style="margin-bottom:12px">
        <div class="hint"><strong>两种登记方式：</strong>① <strong>存量商业版</strong>（已开通、停新不影响存量）— 填商户号，顾客扫官方门店码核销券；② <strong>新开正式商户</strong>（商家助手/商户平台）— 可生成乐多多付款海报，或自用商家助手门店码。个人码/经营收款码无效。</div>
        <div class="hint" style="margin-top:8px"><strong>付款码按钮：</strong>仅「乐多多付款码 / 双码并行」显示；钱进市场制券号。官方门店码请档口在商业版/商家助手自行下载张贴。</div>
      </div>
      <div class="tools">
        <button class="primary" type="button" id="openBendMch">登记核销商户</button>
        <button class="ghost" type="button" id="openBendMchBulk">批量登记</button>
      </div>
      <div class="table-card">
        <div class="table-head"><h2>核销商户</h2></div>
        <table>
          <thead><tr><th>商户名称</th><th>档口</th><th>商户号</th><th>入驻/核销</th><th>联系人</th><th>状态</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7">还没有核销商户。请按商业版存量或新开正式商户登记。</td></tr>'}</tbody>
        </table>
      </div>
      <template id="bendMchOrgs">${orgOptions}</template>`
  }

  async function renderBendCoupons() {
    const data = await api('/api/admin/bend-coupons')
    bendCouponCache = data.list || []
    let orgOptions = ''
    if (meAdmin && (meAdmin.isSuper || meAdmin.isOpsOrg)) {
      const orgs = await api('/api/admin/organizations')
      orgOptions = (orgs.list || []).filter((item) => !item.isOps)
        .map((item) => `<option value="${item.id}">${field(item.name)}</option>`).join('')
    }
    const rows = bendCouponCache.map((item) => `
      <tr>
        <td>${item.qrPath || item.qrPathRaw ? `<img class="thumb" src="${field(displayImage(item.qrPathRaw || item.qrPath))}" />` : '<div class="img-empty">码</div>'}</td>
        <td>${field(item.name)}<div class="hint">${field(item.organizationName)}</div></td>
        <td>减 ${item.off}<div class="hint">满 ${item.min}</div></td>
        <td>${item.expireHours}h</td>
        <td>${item.claimMode === 'random' ? `随机 ${item.randomRate}%` : '直接领取'}</td>
        <td>${item.stock < 0 ? '不限' : item.stock} / ${item.claimedCount}</td>
        <td>${item.status === 'off' ? '下架' : '上架'}</td>
        <td>
          <button class="ghost" type="button" data-coupon-qr="${field(item.id)}">小程序码</button>
          <button class="ghost" type="button" data-coupon-off="${field(item.id)}" data-status="${item.status==='off'?'on':'off'}">${item.status==='off'?'上架':'下架'}</button>
          <button class="danger" type="button" data-coupon-del="${field(item.id)}">删除</button>
        </td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="panel page-intro" style="margin-bottom:12px">
        <p><strong>这里是门店乐豆券</strong>（本系统积分权益），不是微信支付优惠券。</p>
        <p>若要做「用户扫档口收款码付款时由微信支付自动抵扣」的优惠，请到「微信优惠券」→「创建优惠券活动」。优惠由微信支付按券规则抵扣，不是平台抽成。</p>
      </div>
      <div class="tools">
        <button class="primary" type="button" id="openCreateCoupon">创建门店乐豆券</button>
        ${canSee('wxActs') ? '<button class="ghost" type="button" data-view="wxActs">去创建微信优惠券</button>' : ''}
      </div>
      <div class="table-card">
        <div class="table-head"><h2>门店乐豆券</h2></div>
        <table>
          <thead><tr><th>码</th><th>名称</th><th>减免/门槛</th><th>失效</th><th>领取</th><th>库存</th><th>状态</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="8">还没有门店乐豆券</td></tr>'}</tbody>
        </table>
      </div>
      <template id="couponOrgOptions">${orgOptions}</template>`
  }

  async function renderBendUsers() {
    const data = await api('/api/admin/bend-users')
    bendOrgCache = data.list || []
    const rows = bendOrgCache.map((item) => {
      const org = item.organization || {}
      const accounts = (item.staff || []).map((user) => field(user.username)).join('、') || '未建账号'
      const logo = org.logo ? `<img class="thumb org-logo" src="${field(displayImage(org.logo))}" alt="" />` : '<div class="img-empty org-logo">无</div>'
      return `<tr>
        <td>
          <div class="org-cell">${logo}<div>
            <strong>${field(org.name)}</strong>
            <div class="hint">#${org.id}-${field(org.code)}</div>
            ${org.brief ? `<div class="hint">${field(org.brief)}</div>` : ''}
          </div></div>
        </td>
        <td>${accounts}</td>
        <td>${field(org.contact || '—')}<div class="hint">${field(org.phone || '')}</div></td>
        <td><span class="tag ${org.status === 'active' ? 'ok' : ''}">${org.status === 'active' ? '启用' : '停用'}</span></td>
        <td>
          <button class="ghost" type="button" data-edit-org="${org.id}">编辑资料</button>
          <button class="ghost" type="button" data-org-qr="${org.id}">渠道码</button>
          <button class="danger" type="button" data-del-org="${org.id}">删除组织</button>
        </td>
      </tr>`
    }).join('')
    host().innerHTML = `
      <div class="table-card">
        <div class="table-head">
          <div>
            <h2>B端公司维护</h2>
            <p class="hint" style="margin:4px 0 0">维护合作组织与后台登录归属。可编辑 Logo、简介与联系方式；无投票/活动能力。</p>
          </div>
          ${(meAdmin.isSuper || meAdmin.isOpsOrg) ? '<button class="primary" type="button" id="openCreateBend">开通公司账号</button>' : ''}
        </div>
        <table>
          <thead><tr><th>公司/组织</th><th>后台账号</th><th>联系方式</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5">还没有公司。点右上角开通。</td></tr>'}</tbody>
        </table>
      </div>
      <template id="bendOrgCache">${field(JSON.stringify(bendOrgCache))}</template>`
  }

  async function renderBendStaff() {
    const isOps = !!(meAdmin.isSuper || meAdmin.isOpsOrg)
    const canManageAll = isOps || String(meAdmin.bendDataScope || '') === 'company'
    const [staff, orgs, roles] = await Promise.all([
      api('/api/admin/staff?kind=bend'),
      api('/api/admin/organizations'),
      api('/api/admin/roles')
    ])
    bendStaffCache = staff.list || []
    const rows = bendStaffCache.map((user) => {
      const isSelf = Number(user.id) === Number(meAdmin.id)
      const canEdit = canManageAll || isSelf
      const canAdmin = canManageAll && !isSelf
      return `
      <tr>
        <td>${field(user.username)}${isSelf ? '<div class="hint">我</div>' : ''}</td>
        <td>${field(user.displayName)}</td>
        <td>${field(user.organizationName)}</td>
        <td>${field(user.roleName)}</td>
        <td>${field(bendScopeText(user))}</td>
        <td><span class="tag ${user.status === 'active' ? 'ok' : ''}">${user.status === 'active' ? '启用' : '停用'}</span></td>
        <td>${user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : '—'}</td>
        <td>
          ${canEdit ? `<button class="ghost" type="button" data-edit-staff="${user.id}">编辑</button>` : ''}
          ${canAdmin ? `<button class="ghost" type="button" data-off-user="${user.id}" data-status="${user.status==='active'?'disabled':'active'}">${user.status==='active'?'停用':'启用'}</button>
          <button class="danger" type="button" data-del-user="${user.id}">删除</button>` : ''}
        </td>
      </tr>`
    }).join('')
    host().innerHTML = `
      <div class="table-card">
        <div class="table-head">
          <div>
            <h2>B端账号与权限</h2>
            <p class="hint" style="margin:4px 0 0">${isOps
              ? '运营可管理各合作公司账号。「公司数据权限」决定该账号看本公司勾选栏目还是仅自己创建的数据。'
              : (canManageAll
                ? '仅显示本公司账号；你的数据范围为「整个公司」，可新建/管理本公司同事。'
                : '仅显示你自己的账号。若需管理同事，请由公司管理员把你的数据范围改为「整个公司」。')}</p>
          </div>
          ${canManageAll ? '<button class="primary" type="button" id="openCreateStaff">新建账号</button>' : ''}
        </div>
        <table>
          <thead><tr><th>用户名</th><th>显示名</th><th>组织</th><th>角色</th><th>数据范围</th><th>状态</th><th>最近登录</th><th>操作</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="8">还没有可见账号</td></tr>'}</tbody>
        </table>
      </div>
      <template id="staffMeta">${field(JSON.stringify({
        orgs: isOps ? (orgs.list || []).filter((org) => !org.isOps) : (orgs.list || []).filter((org) => Number(org.id) === Number(meAdmin.organizationId)),
        roles: (roles.list || []).filter((role) => role.code !== 'super_admin'),
        staff: bendStaffCache,
        canManageAll,
        isOps
      }))}</template>`
  }

  async function renderStaff() {
    const [roles, staff] = await Promise.all([api('/api/admin/roles'), api('/api/admin/staff?kind=ops')])
    const roleRows = (roles.list || []).map((role) => `
      <tr>
        <td>${field(role.name)}${role.builtin ? '（内置）' : ''}<div class="hint">${field(role.code)}</div></td>
        <td>${(role.modules || []).map((key) => { const hit = moduleCatalog.find((item) => item.key === key); return hit ? hit.label : key }).join('、') || '—'}</td>
        <td>
          ${role.builtin && role.code === 'super_admin' ? '' : `<button class="ghost" type="button" data-edit-role="${role.id}">编辑</button>`}
          ${role.builtin ? '' : `<button class="danger" type="button" data-del-role="${role.id}">删除</button>`}
        </td>
      </tr>`).join('')
    const userRows = (staff.list || []).map((user) => `
      <tr>
        <td>${field(user.username)}</td>
        <td>${field(user.displayName)}</td>
        <td>${field(user.roleName)}</td>
        <td>${user.isSuper ? '<span class="tag ok">超管</span>' : '—'}</td>
        <td><span class="tag ${user.status === 'active' ? 'ok' : ''}">${user.status === 'active' ? '启用' : '停用'}</span></td>
        <td>${user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : '—'}</td>
        <td>
          ${user.isSuper ? '' : `<button class="ghost" type="button" data-edit-ops="${user.id}">编辑</button>
          <button class="danger" type="button" data-del-user="${user.id}">删除</button>`}
        </td>
      </tr>`).join('')
    host().innerHTML = `
      <div class="tools">
        <button class="primary" type="button" id="openCreateRole">添加角色</button>
        <button class="ghost" type="button" id="openCreateOps">新建运营账号</button>
      </div>
      <div class="table-card" style="margin-bottom:12px">
        <div class="table-head"><h2>角色与菜单权限</h2></div>
        <table><thead><tr><th>角色</th><th>可访问模块</th><th></th></tr></thead><tbody>${roleRows}</tbody></table>
      </div>
      <div class="table-card">
        <div class="table-head"><h2>运营后台账号</h2></div>
        <table>
          <thead><tr><th>用户名</th><th>显示名</th><th>角色</th><th>超管</th><th>状态</th><th>最近登录</th><th></th></tr></thead>
          <tbody>${userRows || '<tr><td colspan="7">还没有运营账号</td></tr>'}</tbody>
        </table>
      </div>
      <template id="opsMeta">${field(JSON.stringify({
        roles: (roles.list || []).filter((role) => role.code !== 'super_admin'),
        allRoles: roles.list || [],
        staff: staff.list || []
      }))}</template>`
  }

  function readTable() {
    if (!doc) return
    document.querySelectorAll('[data-home]').forEach((input) => { doc.home[input.dataset.home] = input.value })
    document.querySelectorAll('[data-b][data-k]').forEach((input) => { doc.banners[Number(input.dataset.b)][input.dataset.k] = input.value })
    document.querySelectorAll('[data-b][data-link]').forEach((input) => {
      const item = doc.banners[Number(input.dataset.b)]
      if (!item) return
      if (!item.link) item.link = linkOf(item)
      const key = input.dataset.link
      if (key === 'pathPreset') {
        if (input.value && input.value !== '__custom__') {
          item.link.path = input.value
          item.link.type = 'path'
        }
        return
      }
      item.link[key] = input.value
      if (item.link.type === 'path') item.url = item.link.path || ''
      else if (item.link.type === 'article' && item.link.articleId) item.url = `/pages/article/article?id=${item.link.articleId}`
      else if (item.link.type === 'html' && item.link.htmlUrl) item.url = `/pages/article/article?url=${encodeURIComponent(item.link.htmlUrl)}`
      else item.url = ''
    })
    document.querySelectorAll('[data-s][data-k]').forEach((input) => { doc.steps[Number(input.dataset.s)][input.dataset.k] = input.value })
    document.querySelectorAll('[data-m][data-k]').forEach((input) => { doc.moods[Number(input.dataset.m)][input.dataset.k] = input.value })
    document.querySelectorAll('[data-g][data-k]').forEach((input) => { doc.goods[Number(input.dataset.g)][input.dataset.k] = input.value })
    document.querySelectorAll('[data-c][data-k]').forEach((input) => {
      const item = doc.coupons[Number(input.dataset.c)]
      if (input.dataset.k === 'goods') item.goods = input.value.split(',').map((s) => s.trim()).filter(Boolean)
      else item[input.dataset.k] = input.value
    })
    if (document.querySelector('[data-cg]')) {
      if (!Array.isArray(doc.checkinGifts)) doc.checkinGifts = []
      document.querySelectorAll('[data-cg][data-k]').forEach((input) => {
        const idx = Number(input.dataset.cg)
        if (!doc.checkinGifts[idx]) {
          doc.checkinGifts[idx] = { day: idx + 1, type: 'points', name: '', points: 0, goodsId: '', image: '', stock: -1 }
        }
        const item = doc.checkinGifts[idx]
        const key = input.dataset.k
        if (key === 'type') {
          item.type = input.value === 'goods' ? 'goods' : 'points'
          if (item.type === 'goods') item.points = 0
          else item.goodsId = ''
        } else if (key === 'points') item.points = Number(input.value) || 0
        else item[key] = input.value
        item.day = idx + 1
      })
      doc.checkinGifts = doc.checkinGifts.filter(Boolean).map((item, index) => Object.assign({}, item, { day: index + 1 }))
      doc.checkinGains = doc.checkinGifts
        .filter((g) => g.type !== 'goods')
        .map((g) => Number(g.points) || 0)
        .filter((n) => n > 0)
    } else {
      const gains = document.getElementById('checkinGains')
      if (gains) doc.checkinGains = gains.value.split(',').map((s) => Number(s.trim())).filter((n) => n > 0)
    }
    if (!doc.lottery || typeof doc.lottery !== 'object') doc.lottery = { prizes: [] }
    if (!Array.isArray(doc.lottery.prizes)) doc.lottery.prizes = []
    const cost = document.getElementById('lotteryCost')
    if (cost) {
      doc.lottery.cost = Number(cost.value)
      doc.lottery.dailyLimit = Number((document.getElementById('lotteryLimit') || {}).value)
      doc.lottery.title = (document.getElementById('lotteryTitle') || {}).value || doc.lottery.title
      const emptyRate = document.getElementById('lotteryEmptyRate')
      if (emptyRate) doc.lottery.emptyRatePercent = Number(emptyRate.value)
      const winCap = document.getElementById('lotteryWinUserCap')
      if (winCap) doc.lottery.dailyWinUserCap = Number(winCap.value)
      const userWin = document.getElementById('lotteryUserWinCap')
      if (userWin) doc.lottery.maxWinsPerUserPerDay = Number(userWin.value)
      const softMiss = document.getElementById('lotterySoftMiss')
      if (softMiss) doc.lottery.softMiss = Number(softMiss.value)
      const softBoost = document.getElementById('lotterySoftBoost')
      if (softBoost) doc.lottery.softBoost = Number(softBoost.value)
      const hardMiss = document.getElementById('lotteryHardMiss')
      if (hardMiss) doc.lottery.hardMiss = Number(hardMiss.value)
      const newHours = document.getElementById('lotteryNewAccountHours')
      if (newHours) doc.lottery.newAccountHours = Number(newHours.value)
      const rulesEl = document.getElementById('lotteryCustomRules')
      if (rulesEl) {
        doc.lottery.customRules = String(rulesEl.value || '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 12)
      }
    }
    document.querySelectorAll('[data-p][data-k]').forEach((input) => {
      const prize = doc.lottery.prizes[Number(input.dataset.p)]
      if (!prize) return
      const key = input.dataset.k
      const val = input.value
      if (key === 'weight' || key === 'value' || key === 'stock') prize[key] = Number(val)
      else if (key === 'type') {
        prize.type = ['points', 'goods', 'empty'].includes(val) ? val : 'empty'
        if (prize.type !== 'points') prize.value = 0
        if (prize.type !== 'goods') {
          prize.materialId = ''
          prize.goodsId = ''
        }
      } else if (key === 'materialId') {
        prize.materialId = val
        if (prize.type === 'goods') prize.goodsId = val
      } else prize[key] = val
    })
  }

  async function render() {
    document.getElementById('title').textContent = titles[view] || view
    const lead = document.getElementById('lead')
    if (lead) lead.textContent = leads[view] || ''
    document.getElementById('saveBtn').hidden = SAVE_VIEWS.indexOf(view) < 0
    renderNav()
    setFormErr('')
    try {
      if (view === 'overview') await renderOverview()
      else if (view === 'home') renderHome()
      else if (view === 'memo') renderMemo()
      else if (view === 'mine') renderMine()
      else if (view === 'banners') renderBanners()
      else if (view === 'articles') await renderArticles()
      else if (view === 'materials') await renderMaterials()
      else if (view === 'steps') renderSteps()
      else if (view === 'blessings') await renderBlessings()
      else if (view === 'moods') renderMoods()
      else if (view === 'goods') renderGoods()
      else if (view === 'coupons') renderCoupons()
      else if (view === 'wxCoupons' || view === 'wxBoard' || view === 'wxActs' || view === 'wxNotify') {
        // 核销回调页已下线展示；误入时落到「微信优惠券」
        if (view === 'wxNotify') {
          view = 'wxActs'
          wxCouponTab = 'acts'
        } else if (view === 'wxActs') wxCouponTab = 'acts'
        else if (view === 'wxBoard' || view === 'wxCoupons') wxCouponTab = 'board'
        await renderWxCoupons()
      }
      else if (view === 'wxWallet') await renderWxWallet()
      else if (view === 'walletApprove') await renderWalletApprove()
      else if (view === 'checkin') renderCheckin()
      else if (view === 'lottery') await renderLottery()
      else if (view === 'draws') await renderDraws()
      else if (view === 'users') await renderUsers()
      else if (view === 'bendMerchants') await renderBendMerchants()
      else if (view === 'bendCoupons') await renderBendCoupons()
      else if (view === 'bendUsers') await renderBendUsers()
      else if (view === 'bendStaff') await renderBendStaff()
      else if (view === 'staff') await renderStaff()
    } catch (err) {
      host().innerHTML = `<div class="panel"><div class="err">${field(err.message)}</div></div>`
    }
  }

  function go(name) {
    if (!canSee(name)) return
    if (SAVE_VIEWS.indexOf(view) >= 0) readTable()
    if (name === 'wxBoard' || name === 'wxCoupons') wxCouponTab = 'board'
    else if (name === 'wxActs') wxCouponTab = 'acts'
    else if (name === 'wxNotify') {
      // 核销回调只配一次，菜单已隐藏；兼容旧书签
      name = 'wxActs'
      wxCouponTab = 'acts'
    }
    view = name === 'wxCoupons' ? 'wxBoard' : name
    const group = NAV_TREE.find((item) => item.children && item.children.indexOf(view) >= 0)
    if (group) {
      Object.keys(openGroups).forEach((key) => { openGroups[key] = key === group.key })
      openGroups[group.key] = true
    }
    render()
  }

  document.getElementById('loginForm').addEventListener('submit', async (event) => {
    event.preventDefault()
    document.getElementById('loginErr').textContent = ''
    try {
      const res = await fetch(BASE + '/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: document.getElementById('username').value,
          password: document.getElementById('password').value
        })
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || json.code) throw new Error(json.msg || '登录失败')
      localStorage.setItem(TOKEN_KEY, json.data.token)
      meAdmin = json.data.admin
      await boot()
    } catch (err) {
      document.getElementById('loginErr').textContent = err.message
    }
  })

  document.body.addEventListener('click', async (event) => {
    const t = event.target
    if (t.closest && t.closest('[data-close-modal]')) { closeModal(); return }
    if (t.closest && t.closest('[data-pay-tab]')) {
      const btn = t.closest('[data-pay-tab]')
      const group = btn.getAttribute('data-pay-group') || ''
      const key = btn.getAttribute('data-pay-tab') || 'bank'
      document.querySelectorAll(`[data-pay-tab][data-pay-group="${group}"]`).forEach((el) => {
        const on = el === btn
        el.classList.toggle('is-active', on)
        el.setAttribute('aria-selected', on ? 'true' : 'false')
      })
      document.querySelectorAll(`[data-pay-pane][data-pay-group="${group}"]`).forEach((el) => {
        const on = el.getAttribute('data-pay-pane') === key
        el.classList.toggle('is-active', on)
        el.hidden = !on
      })
      return
    }
    if (t.closest && t.closest('[data-close-drawer]')) { closeDrawer(); return }
    const dlPoster = t.closest && t.closest('[data-download-poster]')
    if (dlPoster) {
      const url = dlPoster.getAttribute('data-download-poster') || ''
      const name = dlPoster.getAttribute('data-download-name') || '收款海报.png'
      dlPoster.disabled = true
      downloadImageFile(url, name)
        .catch((e) => alert(e.message || '下载失败'))
        .finally(() => { dlPoster.disabled = false })
      return
    }
    if (t.id === 'modalHost' || t.id === 'drawerHost') {
      if (t.id === 'modalHost') closeModal()
      if (t.id === 'drawerHost') closeDrawer()
      return
    }

    const toggle = t.closest && t.closest('[data-toggle]')
    if (toggle) {
      const key = toggle.dataset.toggle
      const willOpen = !openGroups[key]
      Object.keys(openGroups).forEach((name) => { openGroups[name] = false })
      openGroups[key] = willOpen
      if (willOpen) {
        const group = NAV_TREE.find((item) => item.key === key)
        const kids = ((group && group.children) || []).filter(canSee)
        if (kids.length && kids.indexOf(view) < 0) {
          go(kids[0])
          return
        }
      }
      renderNav()
      return
    }
    const navBtn = t.closest && t.closest('[data-view]')
    if (navBtn && (navBtn.closest('.nav') || navBtn.classList.contains('shortcut') || navBtn.classList.contains('task-row') || navBtn.closest('.todo-row') || navBtn.classList.contains('nav-solo'))) {
      go(navBtn.dataset.view)
      return
    }

    if (t.dataset.upload != null || t.hasAttribute('data-upload')) {
      const btn = t.closest('[data-upload]')
      if (!btn) return
      readTable()
      const folder = btn.hasAttribute('data-b') ? 'banners' : btn.hasAttribute('data-g') ? 'goods' : btn.hasAttribute('data-p') ? 'prizes' : 'blessings'
      try {
        const data = await uploadImage(folder)
        const saved = data.path || data.url || ''
        const pathOnly = toStoragePath(saved) || saved
        if (btn.hasAttribute('data-b')) doc.banners[Number(btn.dataset.b)].image = pathOnly
        if (btn.hasAttribute('data-g')) doc.goods[Number(btn.dataset.g)].image = pathOnly
        if (btn.hasAttribute('data-p')) doc.lottery.prizes[Number(btn.dataset.p)].image = pathOnly
        if (btn.hasAttribute('data-bl')) doc.blessings[Number(btn.dataset.bl)].image = pathOnly
        render()
      } catch (err) { setFormErr(err.message)}
      return
    }
    if (t.dataset.clearImg != null || t.hasAttribute('data-clear-img')) {
      const btn = t.closest('[data-clear-img]')
      if (!btn) return
      readTable()
      let current = ''
      if (btn.hasAttribute('data-b')) current = doc.banners[Number(btn.dataset.b)].image
      if (btn.hasAttribute('data-g')) current = doc.goods[Number(btn.dataset.g)].image
      if (btn.hasAttribute('data-p')) current = doc.lottery.prizes[Number(btn.dataset.p)].image
      if (btn.hasAttribute('data-bl')) current = doc.blessings[Number(btn.dataset.bl)].image
      const clearLocal = () => {
        if (btn.hasAttribute('data-b')) doc.banners[Number(btn.dataset.b)].image = ''
        if (btn.hasAttribute('data-g')) doc.goods[Number(btn.dataset.g)].image = ''
        if (btn.hasAttribute('data-p')) doc.lottery.prizes[Number(btn.dataset.p)].image = ''
        if (btn.hasAttribute('data-bl')) doc.blessings[Number(btn.dataset.bl)].image = ''
        render()
      }
      if (current) api('/api/admin/media/remove', 'POST', { path: current }).then(clearLocal).catch(clearLocal)
      else clearLocal()
      return
    }

    if (t.id === 'addBanner') {
      readTable()
      doc.banners.push({
        id: 'b' + Date.now().toString(36), kicker: '新', title: '新轮播', sub: '', theme: 'red', image: '',
        url: '/pages/home/home',
        link: { type: 'path', path: '/pages/home/home', htmlUrl: '', articleId: '', appId: '', mpPath: '' }
      })
      render(); return
    }
    if (t.id === 'addStep') { readTable(); doc.steps.push({ steps:1000, gain:5 }); render(); return }
    if (t.id === 'addMood') { readTable(); doc.moods.push({ id:'m'+Date.now().toString(36), name:'新心情', color:'#F5F6F8' }); render(); return }
    if (t.id === 'addGoods') { readTable(); doc.goods.push({ id:'g'+Date.now().toString(36), name:'新商品', spec:'', points:100, listPoints:120, cover:'paper', image:'', stock:10, cycleHours:24, scope:'paper', materialId:'' }); render(); return }
    if (t.id === 'addCoupon') { readTable(); doc.coupons.push({ id:'c'+Date.now().toString(36), name:'新券', off:10, min:100, scopeText:'全场日用品', goods:[] }); render(); return }
    if (t.id === 'addPrize') {
      readTable()
      doc.lottery.prizes.push({
        id: 'lp' + Date.now().toString(36),
        name: '新奖品',
        type: 'points',
        value: 5,
        goodsId: '',
        materialId: '',
        image: '',
        weight: 10,
        rarity: 'N',
        stock: -1,
        status: 'on'
      })
      render()
      return
    }
    if (t.id === 'addCheckinGift') {
      readTable()
      if (!Array.isArray(doc.checkinGifts)) doc.checkinGifts = []
      const day = doc.checkinGifts.length + 1
      doc.checkinGifts.push({ day, type: 'points', name: `${5 + day} 乐豆`, points: 5 + day, goodsId: '', image: '', stock: -1 })
      render()
      return
    }

    if (t.id === 'articleSearch') {
      articleQuery.q = (document.getElementById('articleQ') || {}).value || ''
      articleQuery.status = (document.getElementById('articleStatus') || {}).value || ''
      renderArticles().catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.id === 'materialSearch') {
      materialQuery.q = (document.getElementById('materialQ') || {}).value || ''
      materialQuery.status = (document.getElementById('materialStatus') || {}).value || ''
      materialQuery.kind = (document.getElementById('materialKind') || {}).value || ''
      renderMaterials().catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.id === 'blessFilter') {
      blessQuery.cat = (document.getElementById('blessCatFilter') || {}).value || ''
      renderBlessings().catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.id === 'addArticle' || t.dataset.editArticle) {
      const cache = window.__articleCache || []
      const cur = t.dataset.editArticle ? cache.find((x) => x.id === t.dataset.editArticle) : null
      const initialHtml = cur && cur.bodyHtml ? String(cur.bodyHtml) : ''
      openModal(`<div class="modal wide"><header><h2>${cur ? '编辑文章' : '新建文章'}</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <input type="hidden" id="artId" value="${field(cur && cur.id || '')}" />
          <label>标题</label><input id="artTitle" class="field" value="${field(cur && cur.title || '')}" />
          <label>封面路径</label><input id="artCover" class="field" value="${field(cur && (cur.coverRaw || cur.cover) || '')}" placeholder="可先上传后粘贴路径" />
          <label>外链 URL（填写则优先跳外链，可不写正文）</label><input id="artExt" class="field" value="${field(cur && cur.externalUrl || '')}" />
          <div class="article-editor-label">正文（可视化 / HTML 源码，对齐星河文章编辑）</div>
          <div id="artRichHost"></div>
          <p class="hint" style="margin-top:8px">可粘贴完整 H5；源码模式原样保存，小程序 web-view 按 UTF-8 渲染，不会二次转义成乱码。</p>
          <label>状态</label><select id="artStatus" class="field"><option value="on" ${(cur&&cur.status)==='off'?'':'selected'}>发布</option><option value="off" ${(cur&&cur.status)==='off'?'selected':''}>下架</option></select>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitArticle">保存文章</button></footer></div>`)
      setTimeout(() => {
        if (window.LddRichEditor && window.LddRichEditor.init) {
          window.LddRichEditor.init('artRichHost', initialHtml)
        }
      }, 0)
      return
    }
    if (t.id === 'submitArticle') {
      const bodyHtml = (window.LddRichEditor && window.LddRichEditor.getHtml)
        ? window.LddRichEditor.getHtml('artRichHost')
        : ''
      api('/api/admin/articles', 'POST', {
        id: document.getElementById('artId').value,
        title: document.getElementById('artTitle').value,
        cover: document.getElementById('artCover').value,
        externalUrl: document.getElementById('artExt').value,
        bodyHtml,
        status: document.getElementById('artStatus').value
      }).then(() => { closeModal(); return renderArticles() }).catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.dataset.delArticle) {
      api('/api/admin/articles/remove', 'POST', { id: t.dataset.delArticle })
        .then(() => renderArticles()).catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.id === 'addMaterial' || t.dataset.editMaterial) {
      const cache = window.__materialCache || []
      const cur = t.dataset.editMaterial ? cache.find((x) => x.id === t.dataset.editMaterial) : null
      const priceYuan = cur
        ? (cur.priceYuan != null ? cur.priceYuan : ((Number(cur.priceCent) || 0) / 100).toFixed(2))
        : '0'
      const costYuan = cur
        ? (cur.costYuan != null ? cur.costYuan : ((Number(cur.costCent) || 0) / 100).toFixed(2))
        : '0'
      const galleryText = cur && Array.isArray(cur.gallery) ? cur.gallery.join('\n') : ''
      const imgPreview = cur && cur.image
        ? `<img class="thumb" style="max-width:120px;margin-top:8px" src="${field(displayImage(cur.image))}" />`
        : ''
      openModal(`<div class="modal wide"><header><h2>${cur ? '编辑物料' : '新增物料'}</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <p class="hint">已上架到兑换/奖池的物料改动会同步引用处。带 * 为必填。</p>
          <h3 style="font-size:14px;margin:0 0 8px">必填</h3>
          <div class="grid-2">
            <div><label>ID *</label><input id="matId" class="field" value="${field(cur && cur.id || '')}" placeholder="如 sku_mirror，空则自动生成" ${cur ? 'readonly' : ''} /></div>
            <div><label>名称 *</label><input id="matName" class="field" value="${field(cur && cur.name || '')}" /></div>
            <div><label>物料类型 *</label><select id="matKind" class="field">
              <option value="physical" ${(cur&&cur.kind)==='virtual'||(cur&&cur.kind)==='seed'?'':'selected'}>实物 physical</option>
              <option value="virtual" ${(cur&&cur.kind)==='virtual'?'selected':''}>虚拟 virtual</option>
              <option value="seed" ${(cur&&cur.kind)==='seed'?'selected':''}>种子 seed</option>
            </select></div>
            <div><label>排序</label><input id="matSort" class="field" type="number" value="${cur ? (cur.sortOrder || 0) : 0}" /><div class="hint">数字越小越靠前</div></div>
            <div><label>成本（元）*</label><input id="matCostYuan" class="field" type="number" step="0.01" value="${field(costYuan)}" /></div>
            <div><label>参考价（元）*</label><input id="matPriceYuan" class="field" type="number" step="0.01" value="${field(priceYuan)}" /></div>
            <div><label>库存 *</label><input id="matStock" class="field" type="number" value="${cur ? cur.stock : 0}" /></div>
            <div><label>状态 *</label><select id="matStatus" class="field"><option value="on" ${(cur&&cur.status)==='off'?'':'selected'}>启用</option><option value="off" ${(cur&&cur.status)==='off'?'selected':''}>停用</option></select></div>
            <div style="grid-column:1/-1">
              <label>物料主图 *</label>
              <div class="tools" style="margin:0">
                <input id="matImage" class="field" value="${field(cur && (cur.imageRaw || cur.image) || '')}" placeholder="上传或粘贴路径" style="flex:1" />
                <button class="ghost" type="button" id="matUploadImage">选择文件</button>
              </div>
              <div id="matImagePreview">${imgPreview}</div>
              <div class="hint">图片会压缩到约 1MB 内</div>
            </div>
          </div>
          <h3 style="font-size:14px;margin:16px 0 8px">选填</h3>
          <div class="grid-2">
            <div><label>副标题</label><input id="matSubtitle" class="field" value="${field(cur && cur.subtitle || '')}" placeholder="一行卖点" /></div>
            <div><label>库存预警</label><input id="matStockAlarm" class="field" type="number" value="${cur ? (cur.stockAlarm != null ? cur.stockAlarm : 10) : 10}" /></div>
            <div><label>标签</label><input id="matTag" class="field" value="${field(cur && cur.tag || '')}" /></div>
            <div><label>分类</label><input id="matCat" class="field" value="${field(cur && cur.category || '推荐')}" /></div>
            <div><label>规格</label><input id="matSpec" class="field" value="${field(cur && cur.spec || '')}" /></div>
            <div><label>乐豆参考价</label><input id="matPoints" class="field" type="number" value="${cur ? cur.points : 0}" /><div class="hint">兑换默认回填</div></div>
            <div style="grid-column:1/-1"><label>采购链接</label><input id="matPurchase" class="field" value="${field(cur && cur.purchaseUrl || '')}" placeholder="可选" /></div>
            <div style="grid-column:1/-1"><label>详情长图</label><textarea id="matGallery" class="field" rows="3" placeholder="可多张，一行一个 URL；也可下方粘贴">${field(galleryText)}</textarea></div>
            <div style="grid-column:1/-1"><label>详情 HTML</label><textarea id="matDetail" class="field" style="min-height:80px">${field(cur && cur.detailHtml || '')}</textarea></div>
          </div>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitMaterial">保存</button></footer></div>`)
      return
    }
    if (t.id === 'matUploadImage') {
      uploadImage('materials').then((data) => {
        const saved = toStoragePath(data.path || data.url || '') || (data.path || data.url || '')
        const input = document.getElementById('matImage')
        if (input) input.value = saved
        const preview = document.getElementById('matImagePreview')
        if (preview && saved) {
          preview.innerHTML = `<img class="thumb" style="max-width:120px;margin-top:8px" src="${field(displayImage(saved))}" />`
        }
      }).catch((e) => { setFormErr(e.message) })
      return
    }
    if (t.id === 'submitMaterial') {
      const galleryRaw = (document.getElementById('matGallery') || {}).value || ''
      api('/api/admin/materials', 'POST', {
        id: document.getElementById('matId').value,
        name: document.getElementById('matName').value,
        category: document.getElementById('matCat').value,
        kind: document.getElementById('matKind').value,
        spec: document.getElementById('matSpec').value,
        image: document.getElementById('matImage').value,
        points: Number(document.getElementById('matPoints').value),
        stock: Number(document.getElementById('matStock').value),
        stockAlarm: Number(document.getElementById('matStockAlarm').value),
        sortOrder: Number(document.getElementById('matSort').value),
        priceYuan: Number(document.getElementById('matPriceYuan').value),
        costYuan: Number(document.getElementById('matCostYuan').value),
        status: document.getElementById('matStatus').value,
        subtitle: document.getElementById('matSubtitle').value,
        tag: document.getElementById('matTag').value,
        purchaseUrl: document.getElementById('matPurchase').value,
        gallery: galleryRaw,
        detailHtml: document.getElementById('matDetail').value
      }).then(() => {
        window.__materialPickerCache = null
        closeModal()
        return renderMaterials()
      }).catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.dataset.sortMaterial) {
      api('/api/admin/materials/sort', 'POST', { id: t.dataset.sortMaterial, direction: t.dataset.dir || 'up' })
        .then(() => renderMaterials()).catch((e) => { setFormErr(e.message) })
      return
    }
    if (t.dataset.toggleMaterialStatus) {
      const cache = window.__materialCache || []
      const cur = cache.find((x) => x.id === t.dataset.toggleMaterialStatus)
      if (!cur) return
      api('/api/admin/materials', 'POST', {
        id: cur.id,
        name: cur.name,
        status: t.dataset.status,
        kind: cur.kind,
        stock: cur.stock,
        image: cur.imageRaw || cur.image,
        costCent: cur.costCent,
        priceCent: cur.priceCent
      }).then(() => renderMaterials()).catch((e) => { setFormErr(e.message) })
      return
    }
    if (t.dataset.delMaterial) {
      if (!confirm('确认删除该物料？')) return
      api('/api/admin/materials/remove', 'POST', { id: t.dataset.delMaterial })
        .then(() => renderMaterials()).catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.id === 'addBlessTpl' || t.dataset.editBless) {
      const cache = window.__blessCache || []
      const cur = t.dataset.editBless ? cache.find((x) => x.id === t.dataset.editBless) : null
      const cats = window.__blessCats || ['早安', '晚安', '节日', '生日']
      const themes = window.__blessThemes || ['dawn', 'sun', 'night', 'rose', 'term', 'fest', 'birth', 'gift']
      openModal(`<div class="modal"><header><h2>${cur ? '编辑祝福' : '新建祝福'}</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <input type="hidden" id="blId" value="${field(cur && cur.id || '')}" />
          <label>分类</label><select id="blCat" class="field">${cats.map((c)=>`<option ${cur&&cur.cat===c?'selected':''}>${c}</option>`).join('')}</select>
          <label>角标</label><input id="blKicker" class="field" value="${field(cur && cur.kicker || '')}" />
          <label>标题</label><input id="blTitle" class="field" value="${field(cur && cur.title || '')}" />
          <label>配色</label><select id="blTheme" class="field">${themes.map((th)=>`<option ${cur&&cur.theme===th?'selected':''}>${th}</option>`).join('')}</select>
          <label>图片路径</label><input id="blImage" class="field" value="${field(cur && (cur.imageRaw || cur.image) || '')}" />
          <label>句子（一行一句）</label><textarea id="blLines" class="field" style="min-height:120px">${field(cur && (cur.lines||[]).join('\n') || '')}</textarea>
          <label>状态</label><select id="blStatus" class="field"><option value="on" ${(cur&&cur.status)==='off'?'':'selected'}>上架</option><option value="off" ${(cur&&cur.status)==='off'?'selected':''}>下架</option></select>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitBless">保存模板</button></footer></div>`)
      return
    }
    if (t.id === 'submitBless') {
      api('/api/admin/blessings', 'POST', {
        id: document.getElementById('blId').value,
        cat: document.getElementById('blCat').value,
        kicker: document.getElementById('blKicker').value,
        title: document.getElementById('blTitle').value,
        theme: document.getElementById('blTheme').value,
        image: document.getElementById('blImage').value,
        lines: document.getElementById('blLines').value.split('\n'),
        status: document.getElementById('blStatus').value
      }).then(() => { closeModal(); return renderBlessings() }).catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.dataset.delBlessId) {
      api('/api/admin/blessings/remove', 'POST', { id: t.dataset.delBlessId })
        .then(() => renderBlessings()).catch((e) => { setFormErr(e.message)})
      return
    }
    if (t.id === 'refreshMaterialPicker' || (t.closest && t.closest('#refreshMaterialPicker'))) {
      readTable()
      loadMaterialPicker(true)
        .then(() => renderLottery())
        .catch((e) => setFormErr(e.message))
      return
    }
    const pickMatBtn = t.closest && t.closest('[data-pick-material]')
    if (pickMatBtn) {
      const goodsIndex = pickMatBtn.dataset.pickMaterial
      api('/api/admin/materials/picker').then((data) => {
        window.__materialPickerCache = data.list || []
        const list = (data.list || []).map((m) => `
          <button class="shortcut" type="button" data-apply-material="${field(m.id)}"
            data-m-name="${field(m.name)}" data-m-image="${field(m.image)}" data-m-spec="${field(m.spec)}"
            data-m-stock="${m.stock}" data-m-points="${m.points}"
            data-target-goods="${goodsIndex != null ? goodsIndex : ''}" data-target-prize="">
            <strong>${field(m.name)}</strong><div class="hint">${field(m.id)} · ${m.points}乐豆 · 库存${m.stock}</div>
          </button>`).join('')
        openModal(`<div class="modal"><header><h2>选用物料</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
          <div class="body"><div class="shortcut-grid">${list || '<p class="hint">没有启用中的物料</p>'}</div></div></div>`)
      }).catch((e) => { setFormErr(e.message)})
      return
    }
    const applyMatBtn = t.closest && t.closest('[data-apply-material]')
    if (applyMatBtn) {
      readTable()
      const id = applyMatBtn.dataset.applyMaterial
      const name = applyMatBtn.dataset.mName || ''
      const image = toStoragePath(applyMatBtn.dataset.mImage || '')
      const spec = applyMatBtn.dataset.mSpec || ''
      const stock = Number(applyMatBtn.dataset.mStock || 0)
      const points = Number(applyMatBtn.dataset.mPoints || 0)
      if (applyMatBtn.dataset.targetGoods !== '') {
        const g = doc.goods[Number(applyMatBtn.dataset.targetGoods)]
        if (g) {
          g.materialId = id
          g.name = name || g.name
          if (image) g.image = image
          if (spec) g.spec = spec
          g.stock = stock
          if (points > 0) g.points = points
        }
      }
      closeModal()
      render()
      return
    }
    if (t.dataset.link === 'type' || (t.tagName === 'SELECT' && t.dataset.link === 'type')) {
      // handled via change below
    }
    if (t.dataset.delB != null) { readTable(); doc.banners.splice(Number(t.dataset.delB),1); render(); return }
    if (t.dataset.delS != null) { readTable(); doc.steps.splice(Number(t.dataset.delS),1); render(); return }
    if (t.dataset.delM != null) { readTable(); doc.moods.splice(Number(t.dataset.delM),1); render(); return }
    if (t.dataset.delG != null) { readTable(); doc.goods.splice(Number(t.dataset.delG),1); render(); return }
    if (t.dataset.delC != null) { readTable(); doc.coupons.splice(Number(t.dataset.delC),1); render(); return }
    if (t.dataset.delP != null) { readTable(); doc.lottery.prizes.splice(Number(t.dataset.delP),1); render(); return }
    if (t.dataset.delCg != null) { readTable(); doc.checkinGifts.splice(Number(t.dataset.delCg),1); render(); return }

    if (t.id === 'userSearch') {
      userQuery.q = (document.getElementById('userQ')||{}).value || ''
      userQuery.channel = (document.getElementById('userChannel')||{}).value || ''
      userQuery.status = (document.getElementById('userStatus')||{}).value || ''
      userQuery.page = 1
      renderUsers().catch((err) => { setFormErr(err.message)})
      return
    }
    if (t.id === 'userPrev') { userQuery.page = Math.max(1, Number(userQuery.page||1)-1); renderUsers().catch((e)=>{setFormErr(e.message)}); return }
    if (t.id === 'userNext') { userQuery.page = Number(userQuery.page||1)+1; renderUsers().catch((e)=>{setFormErr(e.message)}); return }
    if (t.dataset.userStatus) {
      api('/api/admin/users/update', 'POST', { openid: t.dataset.userStatus, status: t.dataset.status })
        .then(() => renderUsers()).catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.userDetail) {
      try {
        const item = JSON.parse(decodeURIComponent(t.getAttribute('data-user-detail')))
        api('/api/admin/users/detail?openid=' + encodeURIComponent(item.openid)).then((data) => {
          const u = data.user || item
          const actionLabel = { use:'使用', share_friend:'分享好友', share_group:'分享群', share_btn:'分享按钮', save:'保存图片' }
          const notes = (data.notes || []).map((n) => {
            const lines = (Array.isArray(n.items) && n.items.length)
              ? n.items.map((row) => `${row.done ? '✓ ' : '· '}${field(row.text || '')}`).join('<br>')
              : field((n.content || '').slice(0, 120) || '（无事项）')
            return `<div class="todo-row" style="align-items:flex-start"><div><strong>${field(n.title || '备忘')}</strong><div class="hint" style="margin-top:4px;white-space:normal">${lines}</div></div><span class="hint">${new Date(n.updatedAt||0).toLocaleString('zh-CN')}</span></div>`
          }).join('') || '<p class="hint">暂无备忘</p>'
          const posts = (data.posts || []).map((p) => `<div class="todo-row"><span>${field(p.moodName)} · ${field((p.body||'').slice(0,40))}</span><span class="hint">${new Date(p.createdAt||0).toLocaleString('zh-CN')}</span></div>`).join('') || '<p class="hint">暂无心情发表</p>'
          const bless = (data.blessEvents || []).map((e) => `<div class="todo-row"><span>${field(e.tplTitle)} · ${field(actionLabel[e.action]||e.action)}</span><span class="hint">${new Date(e.createdAt||0).toLocaleString('zh-CN')}</span></div>`).join('') || '<p class="hint">暂无祝福行为</p>'
          const orders = (data.orders || []).map((o) => `<div class="todo-row"><span>${field(o.name)} · ${o.pay}乐豆</span><span class="hint">${field(o.status)}</span></div>`).join('') || '<p class="hint">暂无订单</p>'
          openDrawer(`<div class="drawer"><header><h2>用户详情</h2><button class="ghost" type="button" data-close-drawer>关闭</button></header>
            <div class="body">
              ${u.avatar ? `<img class="thumb wide" src="${field(displayImage(u.avatar))}" />` : ''}
              <p><strong>${field(u.nickName)}</strong></p>
              <p class="hint">${field(u.openid)}</p>
              <p>渠道：${field(u.organizationName || u.channel || '默认')} · 乐豆 ${u.points}</p>
              <p>手机：${field(u.phone || '—')} · ${u.status === 'disabled' ? '停用' : '正常'}</p>
              <h3 style="margin:16px 0 8px;font-size:14px">备忘记录</h3>${notes}
              <h3 style="margin:16px 0 8px;font-size:14px">心情发表</h3>${posts}
              <h3 style="margin:16px 0 8px;font-size:14px">祝福使用</h3>${bless}
              <h3 style="margin:16px 0 8px;font-size:14px">兑换订单</h3>${orders}
            </div></div>`)
        }).catch((e)=>{ setFormErr(e.message)})
      } catch (_) {}
      return
    }

    if (t.dataset.wxTab) {
      wxCouponTab = t.dataset.wxTab
      renderWxCoupons().catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.id === 'wxRemoteStatus' || t.id === 'wxSyncStocks') {
      const box = document.getElementById(t.id === 'wxSyncStocks' ? 'wxSyncResult' : 'wxNotifyResult')
      const say = (html) => {
        if (box) box.innerHTML = html
        else setFormErr(String(html).replace(/<[^>]+>/g, ''))
      }
      say('正在查询微信接口…')
      api('/api/admin/wx-coupons/wx-status')
        .then((data) => {
          if (!data.apiReady) throw new Error(data.hint || '证书未配置')
          const cb = data.callback || {}
          const stockLines = (data.stocks || []).map((s) => {
            if (s.error) return `· ${field(s.stockId)} ${field(s.name)} → <span style="color:var(--color-danger)">${field(s.error)}</span>`
            return `· ${field(s.stockId)} ${field(s.stockName || s.name)} → <strong>${field(s.status)}</strong>（${field(s.begin)} ~ ${field(s.end)}）`
          }).join('<br>')
          const listedLines = (data.listed || []).map((s) =>
            `· ${field(s.stockId)} ${field(s.stockName)} → ${field(s.status)}` +
            `；可用 ${field(s.availableBegin || '—')} ~ ${field(s.availableEnd || '—')}` +
            `${s.createTime ? `；创建 ${field(s.createTime)}` : ''}`
          ).join('<br>')
          say(
            `${field(data.note || '')}<br>` +
            `制券商户 ${field(data.mchId)}。回调：${field(cb.notifyUrl || cb.error || '还没写入')}；AppID ${field(cb.appid || '未填')}。${cb.matched ? '与本服务一致。' : (cb.error ? '' : '与本服务不一致时可再写一次。')}<br><br>` +
            `<strong>LDD 已映射批次（查详情）</strong><br>${stockLines || '（无）'}<br><br>` +
            `<strong>条件查询批次列表</strong>${data.listedError ? `：${field(data.listedError)}` : ''}<br>${listedLines || '（空）'}`
          )
          if (t.id === 'wxSyncStocks') return renderWxCoupons()
          return null
        })
        .catch((e) => { say(field(e.message)) })
      return
    }
    if (t.id === 'wxSetCallback') {
      const box = document.getElementById('wxNotifyResult')
      const say = (text) => { if (box) box.textContent = text; else setFormErr(text)}
      say('正在写入…')
      api('/api/admin/wx-coupons/callback', 'POST', {})
        .then((data) => { say(`已写入 ${data.notifyUrl}，AppID ${data.appid}。之后新建批次不用再写。`) })
        .catch((e) => { say(e.message) })
      return
    }
    if (t.id === 'wxOrgFilter') return
    if (t.dataset.wxActQr) {
      api('/api/admin/wx-coupons/activity-qrcode', 'POST', { id: t.dataset.wxActQr })
        .then((data) => {
          const img = data.qrPath
            ? `<img class="thumb wide" style="width:220px;height:220px;background:#fff" src="${field(displayImage(data.qrPath))}" />`
            : ''
          const dl = data.qrPath
            ? `<p style="margin-top:12px"><a class="primary" style="display:inline-block;padding:8px 14px;border-radius:8px;color:#fff;text-decoration:none" href="${field(displayImage(data.qrPath))}" download="领取码-${field(data.name || data.activityId)}.png" target="_blank" rel="noopener">下载二维码</a></p>`
            : ''
          openDrawer(`<div class="drawer"><header><h2>领取小程序码</h2><button class="ghost" type="button" data-close-drawer>关闭</button></header>
            <div class="body">
              ${img}
              ${dl}
              <p class="hint" style="margin-top:12px">扫码进入「${field(data.name || '领券页')}」；用户需登录后才能领取。</p>
              <p class="hint">页面 ${field(data.page)} · scene ${field(data.scene)}</p>
              ${data.warning ? `<div class="err">${field(data.warning)}</div>` : ''}
            </div></div>`)
        })
        .catch((e) => setFormErr(e.message))
      return
    }
    if (t.dataset.wxActActivate) {
      const btn = t
      btn.disabled = true
      setFormErr('正在激活微信批次，请稍候（可能需要几十秒）…')
      api('/api/admin/wx-coupons/activate', 'POST', { id: t.dataset.wxActActivate })
        .then((data) => {
          setFormErr(data.tip || '激活成功')
          return renderWxCoupons()
        })
        .catch((e) => {
          setFormErr(e.message || '激活失败')
          btn.disabled = false
        })
      return
    }
    if (t.dataset.wxActToggle) {
      const next = t.dataset.status === 'on' ? 'on' : 'off'
      const cur = (wxActCacheList || []).find((item) => String(item.id) === String(t.dataset.wxActToggle)) || {}
      if (!cur.id) {
        setFormErr('活动不存在，请刷新后再试')
        return
      }
      api('/api/admin/wx-coupons/activities', 'POST', Object.assign({}, cur, {
        status: next,
        stallMchids: Array.isArray(cur.stallMchids) ? cur.stallMchids.join(',') : (cur.stallMchids || '')
      }))
        .then(() => {
          setFormErr(next === 'on' ? '已启用，用户可领取' : '已停用，暂停发放')
          return renderWxCoupons()
        })
        .catch((e) => setFormErr(e.message))
      return
    }
    if (t.id === 'wxRefreshStat') {
      api('/api/admin/wx-coupons/refresh-stat', 'POST', {})
        .then(() => renderWxCoupons())
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.wxRelease) {
      if (!confirm('将可释放的预留退回「可发起预算」？\n已领取但未在本后台绑定档口核销的券面额会继续占用，待核销或过期后再释放。')) return
      api('/api/admin/wx-coupons/release-remain', 'POST', { id: t.dataset.wxRelease })
        .then((data) => {
          setFormErr(
            data.tip ||
              `已释放 ¥${Number(data.releasedYuan || 0).toFixed(2)}` +
                ((data.withheldYuan || 0) > 0
                  ? `；未核销占用 ¥${Number(data.withheldYuan).toFixed(2)} 暂不退回`
                  : '')
          )
          return renderWxCoupons()
        })
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.id === 'openCreateStock') {
      const isOps = !!(meAdmin.isSuper || meAdmin.isOpsOrg)
      const orgPromise = isOps ? api('/api/admin/organizations') : Promise.resolve({ list: [] })
      const initialOrgId = isOps
        ? (wxOrgFilter || '')
        : String(meAdmin.organizationId || '')
      const walletQs = initialOrgId ? `?organizationId=${encodeURIComponent(initialOrgId)}` : ''
      Promise.all([
        api('/api/admin/bend-merchants'),
        orgPromise,
        initialOrgId || !isOps ? api('/api/admin/wallet' + (isOps ? walletQs : '')).catch(() => ({ wallet: {} })) : Promise.resolve({ wallet: {} })
      ]).then(([data, orgsData, walletData]) => {
        const list = (data.list || []).filter((item) => item.status !== 'off')
        const boxes = list.map((item) => `
          <label style="display:flex;gap:8px;align-items:center;margin:4px 0">
            <input type="checkbox" class="cs-mch" value="${field(item.subMchid)}" checked data-org="${item.organizationId || ''}" />
            <span>${field(item.stallName || item.name)} <span class="mono">${field(item.subMchid)}</span></span>
          </label>`).join('')
        const orgOpts = ((orgsData && orgsData.list) || []).filter((o) => !o.isOps)
          .map((o) => `<option value="${o.id}" ${String(initialOrgId)===String(o.id)?'selected':''}>${field(o.name)}</option>`).join('')
        const pad = (n) => String(n).padStart(2, '0')
        const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
        // 默认：约 5 分钟后开始，连续 7 天（避免「当天 23:59 结束」次日整批不可领）
        const begin = new Date(Date.now() + 5 * 60 * 1000)
        const end = new Date(begin.getTime() + 7 * 24 * 60 * 60 * 1000)
        end.setHours(23, 59, 0, 0)
        const w = (walletData && walletData.wallet) || {}
        const avail = Number(w.availableYuan || 0)
        const frozen = Number(w.frozenYuan || 0)
        const defaultTierName = (faceYuan) => `现金立减券${Number(faceYuan) || 3}元`
        const tierRow = (face, th, max, name, perUser) => `
          <div class="cs-tier grid-2" style="margin-top:8px;padding:10px;border:1px solid var(--color-line);border-radius:8px;position:relative">
            <div style="grid-column:1/-1;display:flex;justify-content:space-between;align-items:center">
              <strong>档位</strong>
              <button class="ghost" type="button" data-cs-del-tier style="padding:2px 8px">删除</button>
            </div>
            <div><label>优惠面额（元） <em>*</em></label><input class="field cs-tier-face" type="number" step="0.1" min="0.1" value="${face}" />
              <span class="hint">微信规定至少 0.1 元</span></div>
            <div><label>支付门槛（元） <em>*</em></label><input class="field cs-tier-th" type="number" step="0.01" min="0.11" value="${th}" />
              <span class="hint">须大于面额；默认面额+1 元；订单金额须 ≥ 门槛</span></div>
            <div><label>名称 <em>*</em></label><input class="field cs-tier-name" placeholder="现金立减券3元" maxlength="20" value="${field(name || '')}" /></div>
            <div><label>发放张数 <em>*</em></label><input class="field cs-tier-max" type="number" min="1" value="${max}" />
              <span class="hint">测试期本后台允许 ≥1；微信官方文档仍写最少 5，过低可能被微信拒收</span></div>
            <div><label>每人可领 <em>*</em></label><input class="field cs-tier-per" type="number" min="1" max="60" value="${perUser != null ? perUser : 1}" />
              <span class="hint">该档每人最多领几张，默认 1</span></div>
          </div>`
        openModal(`<div class="modal wide"><header><h2>创建优惠券活动</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
          <div class="body">
            <div class="err" id="modalErr"></div>
            <div class="panel" id="csBudgetBox" style="margin-bottom:12px" data-available="${avail}" data-frozen="${frozen}">
              <div><strong>可发起预算</strong> <span id="csAvailText">¥ ${avail.toFixed(2)}</span>
                <span class="hint">（活动预留中 ¥ <span id="csFrozenText">${frozen.toFixed(2)}</span>）</span></div>
            </div>
            ${isOps ? `<label>所属公司 <em>*</em></label><select id="csOrg" class="field">${orgOpts || '<option value="">请选择公司</option>'}</select>` : ''}
            <p class="hint" style="margin-top:12px">两套时间：<strong>领取时间</strong>控制小程序列表何时可领并进卡包；<strong>支付可用</strong>写入微信批次，到点后扫档口码才能抵扣（可早领晚用）。</p>
            <div class="grid-2" style="margin-top:8px">
              <div><label>领取开始 <em>*</em></label><input id="csClaimBegin" class="field" type="datetime-local" value="${local(new Date(Date.now() + 2 * 60 * 1000))}" />
                <span class="hint">到点后显示在领券页，可提前进卡包</span></div>
              <div><label>领取结束 <em>*</em></label><input id="csClaimEnd" class="field" type="datetime-local" value="${local(end)}" />
                <span class="hint">过期后不可再领；勿晚于支付可用结束</span></div>
              <div><label>支付可用开始 <em>*</em></label><input id="csBegin" class="field" type="datetime-local" value="${local(begin)}" />
                <span class="hint">微信 available_begin；未到点已领券也不可核销</span></div>
              <div><label>支付可用结束 <em>*</em></label><input id="csEnd" class="field" type="datetime-local" value="${local(end)}" />
                <span class="hint">微信 available_end；过期不可用（最长 90 天）</span></div>
              <div><label>发放状态 <em>*</em></label>
                <select id="csStatus" class="field">
                  <option value="on" selected>启用（可领取发放）</option>
                  <option value="off">停用（仅创建，不发放）</option>
                </select>
              </div>
            </div>
            <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center">
              <label style="margin:0">优惠档位 <em>*</em>（共用上方时间；可多档不同面额/门槛/每人可领）</label>
              <button class="ghost" type="button" id="csAddTier">添加档位</button>
            </div>
            <div id="csTiers">${tierRow(3, 4, 100, defaultTierName(3), 1)}</div>
            <label style="margin-top:12px">使用说明 <em>*</em></label><textarea id="csDesc" class="field" rows="2">到已登记档口扫微信支付商家收款码付款时自动抵扣；订单须满门槛，每笔仅用 1 张；无需在收银台手动选券。</textarea>
            <label>小程序展示说明</label><input id="csHint" class="field" value="扫档口商家收款码付款自动抵扣；满门槛、每笔 1 张" />
            <label style="margin-top:12px">可核销商户 <em>*</em>（最多50）</label>
            <div class="panel" style="max-height:160px;overflow:auto">${boxes || '<p class="hint">还没有启用的核销商户。请先到「核销商户」登记。</p>'}</div>
          </div>
          <footer style="justify-content:space-between;align-items:center;flex-wrap:wrap">
            <div>
              <strong>本批需预留</strong> <span id="csCostText">¥ 0.00</span>
              <span class="hint" id="csBudgetHint"></span>
            </div>
            <div style="display:flex;gap:8px">
              <button class="ghost" type="button" data-close-modal>取消</button>
              <button class="primary" type="button" id="submitCreateStock">创建活动</button>
            </div>
          </footer></div>`)
        const syncBudget = () => {
          const box = document.getElementById('csBudgetBox')
          if (!box) return
          const available = Number(box.getAttribute('data-available') || 0)
          let cost = 0
          let bad = ''
          Array.from(document.querySelectorAll('.cs-tier')).forEach((row) => {
            const face = Number((row.querySelector('.cs-tier-face') || {}).value || 0)
            const th = Number((row.querySelector('.cs-tier-th') || {}).value || 0)
            const max = Number((row.querySelector('.cs-tier-max') || {}).value || 0)
            if (Number.isFinite(face) && face > 0 && Number.isFinite(max) && max > 0) cost += face * max
            if (Number.isFinite(face) && Number.isFinite(th) && th <= face) bad = '门槛须大于面额'
          })
          const costEl = document.getElementById('csCostText')
          const hintEl = document.getElementById('csBudgetHint')
          if (costEl) costEl.textContent = `¥ ${cost.toFixed(2)}`
          if (hintEl) {
            if (bad) {
              hintEl.textContent = ` · ${bad}`
              hintEl.style.color = 'var(--color-danger)'
            } else if (cost <= 0) {
              hintEl.textContent = ''
              hintEl.style.color = ''
            } else if (cost > available + 1e-9) {
              hintEl.textContent = ` · 当前可发起仅 ¥${available.toFixed(2)}，差额 ¥${(cost - available).toFixed(2)}`
              hintEl.style.color = 'var(--color-danger)'
            } else {
              hintEl.textContent = ` · 足够：提交后可发起剩 ¥${(available - cost).toFixed(2)}`
              hintEl.style.color = ''
            }
          }
        }
        const bindTierInputs = (root) => {
          Array.from((root || document).querySelectorAll('.cs-tier-face, .cs-tier-th, .cs-tier-max')).forEach((el) => {
            el.addEventListener('input', () => {
              if (el.classList.contains('cs-tier-face')) {
                const row = el.closest('.cs-tier')
                const face = Number(el.value || 0)
                const th = row && row.querySelector('.cs-tier-th')
                const nameEl = row && row.querySelector('.cs-tier-name')
                if (th && Number.isFinite(face) && face > 0) th.value = (face + 1).toFixed(2)
                if (nameEl && Number.isFinite(face) && face > 0) {
                  const curName = String(nameEl.value || '')
                  if (!curName || /^现金立减券[\d.]+元$/.test(curName) || /^乐多多[\d.]+元$/.test(curName)) {
                    nameEl.value = defaultTierName(face)
                  }
                }
              }
              syncBudget()
            })
          })
        }
        bindTierInputs(document.getElementById('csTiers'))
        const addBtn = document.getElementById('csAddTier')
        if (addBtn) {
          addBtn.addEventListener('click', () => {
            const host = document.getElementById('csTiers')
            if (!host) return
            const n = host.querySelectorAll('.cs-tier').length + 1
            const face = n === 2 ? 5 : n === 3 ? 8 : 3
            host.insertAdjacentHTML('beforeend', tierRow(face, face + 1, 100, defaultTierName(face), 1))
            bindTierInputs(host.lastElementChild)
            syncBudget()
          })
        }
        const tiersHost = document.getElementById('csTiers')
        if (tiersHost) {
          tiersHost.addEventListener('click', (ev) => {
            const btn = ev.target && ev.target.closest && ev.target.closest('[data-cs-del-tier]')
            if (!btn) return
            const rows = tiersHost.querySelectorAll('.cs-tier')
            if (rows.length <= 1) {
              setFormErr('至少保留一个档位')
              return
            }
            const row = btn.closest('.cs-tier')
            if (row) row.remove()
            syncBudget()
          })
        }
        const orgSel = document.getElementById('csOrg')
        if (orgSel) {
          orgSel.addEventListener('change', () => {
            const oid = orgSel.value
            if (!oid) return
            api('/api/admin/wallet?organizationId=' + encodeURIComponent(oid))
              .then((wd) => {
                const ww = (wd && wd.wallet) || {}
                const a = Number(ww.availableYuan || 0)
                const f = Number(ww.frozenYuan || 0)
                const box = document.getElementById('csBudgetBox')
                if (box) {
                  box.setAttribute('data-available', String(a))
                  box.setAttribute('data-frozen', String(f))
                }
                const at = document.getElementById('csAvailText')
                const ft = document.getElementById('csFrozenText')
                if (at) at.textContent = `¥ ${a.toFixed(2)}`
                if (ft) ft.textContent = f.toFixed(2)
                syncBudget()
              })
              .catch((e) => setFormErr(e.message))
          })
        }
        syncBudget()
      }).catch((e) => { setFormErr(e.message) })
      return
    }
    if (t.id === 'submitCreateStock' || (t.closest && t.closest('#submitCreateStock'))) {
      const mchids = Array.from(document.querySelectorAll('.cs-mch:checked')).map((el) => el.value)
      const claimBeginEl = document.getElementById('csClaimBegin')
      const claimEndEl = document.getElementById('csClaimEnd')
      const beginEl = document.getElementById('csBegin')
      const endEl = document.getElementById('csEnd')
      const descEl = document.getElementById('csDesc')
      const statusEl = document.getElementById('csStatus')
      const csOrg = document.getElementById('csOrg')
      const budgetBox = document.getElementById('csBudgetBox')
      ;[claimBeginEl, claimEndEl, beginEl, endEl, descEl, csOrg].forEach((el) => markInvalid(el, false))
      if (csOrg && !Number(csOrg.value)) {
        markInvalid(csOrg, true)
        setFormErr('请选择所属公司')
        return
      }
      if (!(claimBeginEl && claimBeginEl.value) || !(claimEndEl && claimEndEl.value)) {
        markInvalid(claimBeginEl, true)
        markInvalid(claimEndEl, true)
        setFormErr('请填写领取开始与结束时间')
        return
      }
      if (!(beginEl && beginEl.value) || !(endEl && endEl.value)) {
        markInvalid(beginEl, true)
        markInvalid(endEl, true)
        setFormErr('请填写支付可用开始与结束时间')
        return
      }
      if (!(descEl && String(descEl.value || '').trim())) {
        markInvalid(descEl, true)
        setFormErr('请填写使用说明')
        return
      }
      if (!mchids.length) {
        setFormErr('请至少勾选一家可核销商户')
        return
      }
      const tiers = []
      let costYuan = 0
      const tierRows = Array.from(document.querySelectorAll('.cs-tier'))
      for (let i = 0; i < tierRows.length; i++) {
        const row = tierRows[i]
        const nameEl = row.querySelector('.cs-tier-name')
        const faceEl = row.querySelector('.cs-tier-face')
        const thEl = row.querySelector('.cs-tier-th')
        const maxEl = row.querySelector('.cs-tier-max')
        const perEl = row.querySelector('.cs-tier-per')
        ;[nameEl, faceEl, thEl, maxEl, perEl].forEach((el) => markInvalid(el, false))
        const stockName = String((nameEl && nameEl.value) || '').trim()
        const faceYuan = Number(faceEl && faceEl.value)
        const thresholdYuan = Number(thEl && thEl.value)
        const maxCoupons = Number(maxEl && maxEl.value)
        const perUserLimit = Number(perEl && perEl.value)
        if (!stockName) {
          markInvalid(nameEl, true)
          setFormErr(`第 ${i + 1} 档请填写名称`)
          return
        }
        if (!Number.isFinite(faceYuan) || faceYuan < 0.1) {
          markInvalid(faceEl, true)
          setFormErr(`第 ${i + 1} 档优惠面额至少 0.1 元（微信规定，低于此值会报「需要开通特殊权限」）`)
          return
        }
        if (!Number.isFinite(thresholdYuan) || thresholdYuan < 0.1) {
          markInvalid(thEl, true)
          setFormErr(`第 ${i + 1} 档支付门槛至少 0.1 元`)
          return
        }
        if (thresholdYuan <= faceYuan) {
          markInvalid(thEl, true)
          setFormErr(`第 ${i + 1} 档：支付门槛必须大于优惠面额`)
          return
        }
        if (!Number.isFinite(maxCoupons) || maxCoupons < 1) {
          markInvalid(maxEl, true)
          setFormErr(`第 ${i + 1} 档发放张数至少 1 张`)
          return
        }
        if (!Number.isFinite(perUserLimit) || perUserLimit < 1 || perUserLimit > 60) {
          markInvalid(perEl, true)
          setFormErr(`第 ${i + 1} 档每人可领须为 1～60`)
          return
        }
        if (perUserLimit > maxCoupons) {
          markInvalid(perEl, true)
          setFormErr(`第 ${i + 1} 档每人可领不能超过发放张数`)
          return
        }
        costYuan += faceYuan * maxCoupons
        tiers.push({ stockName, faceYuan, thresholdYuan, maxCoupons, perUserLimit })
      }
      if (!tiers.length) {
        setFormErr('请至少添加一个档位')
        return
      }
      setFormErr('')
      const submitBtn = document.getElementById('submitCreateStock')
      if (submitBtn) submitBtn.disabled = true
      const status = (statusEl && statusEl.value) === 'off' ? 'off' : 'on'
      const orgId = csOrg ? Number(csOrg.value) : Number(meAdmin.organizationId || 0)
      const walletQs = (meAdmin.isSuper || meAdmin.isOpsOrg) && orgId
        ? `?organizationId=${encodeURIComponent(orgId)}`
        : ''
      // 提交前重新拉取可发起预算，避免弹窗打开后余额已变，或属性未同步
      api('/api/admin/wallet' + walletQs)
        .then((wd) => {
          const ww = (wd && wd.wallet) || {}
          const availableYuan = Number(ww.availableYuan || 0)
          const frozenYuan = Number(ww.frozenYuan || 0)
          if (budgetBox) {
            budgetBox.setAttribute('data-available', String(availableYuan))
            budgetBox.setAttribute('data-frozen', String(frozenYuan))
          }
          const at = document.getElementById('csAvailText')
          const ft = document.getElementById('csFrozenText')
          if (at) at.textContent = `¥ ${availableYuan.toFixed(2)}`
          if (ft) ft.textContent = frozenYuan.toFixed(2)
          const costEl = document.getElementById('csCostText')
          const hintEl = document.getElementById('csBudgetHint')
          if (costEl) costEl.textContent = `¥ ${costYuan.toFixed(2)}`
          if (costYuan > availableYuan + 1e-9) {
            if (hintEl) {
              hintEl.textContent = ` · 当前可发起预算仅 ¥${availableYuan.toFixed(2)}，差额 ¥${(costYuan - availableYuan).toFixed(2)}`
              hintEl.style.color = 'var(--color-danger)'
            }
            setFormErr(
              `本批需预留 ¥${costYuan.toFixed(2)}，当前可发起预算仅 ¥${availableYuan.toFixed(2)}（差额 ¥${(
                costYuan - availableYuan
              ).toFixed(2)}）。请先「补充发券预算」或减少张数`
            )
            if (submitBtn) submitBtn.disabled = false
            return null
          }
          if (hintEl) {
            hintEl.textContent = ` · 提交后可发起预算 ¥ ${(availableYuan - costYuan).toFixed(2)}`
            hintEl.style.color = ''
          }
          return api('/api/admin/wx-coupons/create-stocks', 'POST', {
            organizationId: orgId,
            claimBegin: claimBeginEl.value,
            claimEnd: claimEndEl.value,
            availableBegin: beginEl.value,
            availableEnd: endEl.value,
            description: descEl.value,
            displayHint: (document.getElementById('csHint') || {}).value || '',
            jumpTarget: 'PAYMENT_CODE',
            preventApiAbuse: true,
            naturalPersonLimit: false,
            combineUse: false,
            autoShelf: status === 'on',
            status,
            mchids,
            tiers
          })
        })
        .then((data) => {
          if (!data) return
          closeModal()
          wxCouponTab = 'acts'
          const n = (data.created && data.created.length) || 1
          setFormErr(
            (data.tip || `已创建 ${n} 个优惠券活动`) +
            (data.frozenYuan != null ? `，已预留 ¥${Number(data.frozenYuan).toFixed(2)}` : '') +
            (status === 'off' ? '（当前停用，启用后才可发放）' : '')
          )
          return renderWxCoupons()
        })
        .catch((e) => {
          setFormErr(e.message || '创建失败')
          if (submitBtn) submitBtn.disabled = false
        })
      return
    }
    if (t.id === 'openApplyRecharge') {
      let meta = { orgId: '', orgs: [], payee: {} }
      try { meta = JSON.parse(document.getElementById('walletMeta').innerHTML) } catch (_) {}
      const orgOpts = (meta.orgs || []).map((o) => `<option value="${o.id}" ${String(meta.orgId)===String(o.id)?'selected':''}>${field(o.name)}</option>`).join('')
      const payee = meta.payee || {}
      openModal(`<div class="modal wide"><header><h2>补充发券预算</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="err" id="modalErr"></div>
          <p class="hint">打款用于贵司<strong>微信支付优惠券活动预算</strong>，确认到账后记入可发起预算，不是平台抽成或代扣。请按申请金额付款并上传回单/转账截图。</p>
          ${payMethodsHtml(payee, '')}
          ${(meAdmin.isSuper || meAdmin.isOpsOrg) ? `<label>公司 <em>*</em></label><select id="rcOrg" class="field">${orgOpts}</select>` : ''}
          <label>金额（元） <em>*</em></label><input id="rcAmount" class="field" type="number" min="1" step="0.01" value="1000" />
          <label>付款户名</label><input id="rcPayer" class="field" placeholder="选填，便于财务核对" />
          <label>回单/转账截图 <em>*</em></label>
          <div class="img-cell" id="rcReceiptCell">
            <div class="img-empty">无图</div>
            <div class="img-actions"><button class="ghost" type="button" id="rcUploadReceipt">上传回单/转账截图</button></div>
            <input type="hidden" id="rcReceipt" value="" />
          </div>
          <label>备注</label><input id="rcRemark" class="field" />
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitApplyRecharge">提交预算申请</button></footer></div>`)
      return
    }
    if (t.id === 'rcUploadReceipt' || (t.closest && t.closest('#rcUploadReceipt'))) {
      uploadImage('recharges').then((data) => {
        const saved = toStoragePath(data.path || data.url || '') || (data.path || data.url || '')
        const input = document.getElementById('rcReceipt')
        const cell = document.getElementById('rcReceiptCell')
        if (input) input.value = saved
        if (cell) {
          cell.classList.remove('is-invalid')
          let img = cell.querySelector('img')
          const empty = cell.querySelector('.img-empty')
          if (!img) {
            img = document.createElement('img')
            img.className = 'thumb'
            if (empty) empty.replaceWith(img)
            else cell.insertBefore(img, cell.firstChild)
          }
          img.src = displayImage(saved)
        }
        setFormErr('')
      }).catch((e) => { setFormErr(e.message) })
      return
    }
    if (t.id === 'submitApplyRecharge' || (t.closest && t.closest('#submitApplyRecharge'))) {
      const rcOrg = document.getElementById('rcOrg')
      const amountEl = document.getElementById('rcAmount')
      const receiptEl = document.getElementById('rcReceipt')
      const receiptCell = document.getElementById('rcReceiptCell')
      const amountYuan = Number(amountEl && amountEl.value)
      const receiptPath = String((receiptEl && receiptEl.value) || '').trim()
      const orgId = rcOrg ? Number(rcOrg.value) : Number(meAdmin.organizationId || 0)
      markInvalid(rcOrg, false)
      markInvalid(amountEl, false)
      markInvalid(receiptCell, false)
      if (rcOrg && !orgId) {
        markInvalid(rcOrg, true)
        setFormErr('请选择公司')
        return
      }
      if (!Number.isFinite(amountYuan) || amountYuan < 1) {
        markInvalid(amountEl, true)
        setFormErr('请填写预算金额，至少 1 元')
        return
      }
      if (amountYuan > 1000000) {
        markInvalid(amountEl, true)
        setFormErr('单笔预算金额过大')
        return
      }
      if (!receiptPath) {
        markInvalid(receiptCell, true)
        setFormErr('请上传回单/转账截图')
        return
      }
      setFormErr('')
      const submitBtn = document.getElementById('submitApplyRecharge')
      if (submitBtn) submitBtn.disabled = true
      api('/api/admin/wallet/recharges', 'POST', {
        organizationId: orgId,
        amountYuan,
        payerName: (document.getElementById('rcPayer') || {}).value || '',
        receiptPath,
        remark: (document.getElementById('rcRemark') || {}).value || ''
      }).then(async (data) => {
        closeModal()
        await renderWxWallet()
        const nextPayee = data.payee || {}
        const code = (data.recharge && data.recharge.remittanceCode) || ''
        openModal(`<div class="modal wide"><header><h2>请完成预算打款</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
          <div class="body">
            <p><strong>记入公司</strong> ${field(data.organizationName || '—')} 的发券预算</p>
            <p>金额 <strong>¥ ${Number((data.recharge && data.recharge.amountYuan) || 0).toFixed(2)}</strong></p>
            <p>汇款识别码 <strong class="mono" style="font-size:18px">${field(code)}</strong></p>
            ${payMethodsHtml(nextPayee, code)}
            <p class="hint" style="margin-top:8px">${field(data.tip || '')}</p>
          </div>
          <footer><button class="primary" type="button" data-close-modal>我知道了</button></footer></div>`)
      }).catch((e) => {
        setFormErr(e.message || '提交失败')
        if (submitBtn) submitBtn.disabled = false
      })
      return
    }
    if (t.dataset.showTransfer) {
      let list = []
      let payee = {}
      try {
        const walletMeta = document.getElementById('walletMeta')
        const approveMeta = document.getElementById('approveMeta')
        if (walletMeta) {
          const meta = JSON.parse(walletMeta.innerHTML)
          list = meta.list || []
          payee = meta.payee || {}
        }
        if (approveMeta) {
          const meta = JSON.parse(approveMeta.innerHTML)
          list = meta.list || list
          payee = meta.payee || payee
        }
      } catch (_) {}
      const cur = list.find((item) => String(item.id) === String(t.dataset.showTransfer)) || {}
      const tr = cur.transfer || {}
      openModal(`<div class="modal wide"><header><h2>打款信息</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <p><strong>记入公司</strong> ${field(cur.organizationName || '—')} 的发券预算</p>
          <p>金额 <strong>¥ ${Number(cur.amountYuan || 0).toFixed(2)}</strong> · 状态 ${field(cur.statusLabel || '待确认')}</p>
          <p>汇款识别码 <strong class="mono" style="font-size:18px">${field(cur.remittanceCode || '')}</strong></p>
          ${payMethodsHtml(Object.assign({}, payee, {
            accountName: tr.accountName || payee.accountName,
            bankName: tr.bankName || payee.bankName,
            bankAccount: tr.accountNo || payee.bankAccount,
            etaHint: cur.etaHint || payee.etaHint,
            supportPhone: cur.supportPhone || payee.supportPhone
          }), cur.remittanceCode || '')}
        </div>
        <footer><button class="ghost" type="button" data-close-modal>关闭</button></footer></div>`)
      return
    }
    if (t.dataset.openApprove) {
      let meta = { list: [], payee: {} }
      try { meta = JSON.parse(document.getElementById('approveMeta').innerHTML) } catch (_) {}
      const cur = (meta.list || []).find((item) => String(item.id) === String(t.dataset.openApprove)) || {}
      openModal(`<div class="modal wide"><header><h2>确认预算到账</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="err" id="modalErr"></div>
          <p><strong>公司</strong> ${field(cur.organizationName || cur.organizationId || '—')}</p>
          <p class="hint">识别码 ${field(cur.remittanceCode)} · 申请 ¥ ${Number(cur.amountYuan || 0).toFixed(2)}（记入该公司发券预算）</p>
          <label>结算账户是否已到账 <em>*</em></label>
          <select id="apFunds" class="field"><option value="1">是，已到账</option><option value="0">否，未到账</option></select>
          <label>微信支付营销资金是否已另行备足（制券方运营账户）</label>
          <select id="apWxTop" class="field"><option value="0">否（可稍后备，不影响本次记入该公司预算）</option><option value="1">是，营销资金已备足</option></select>
          <label>银行流水号 / 回单号</label><input id="apSerial" class="field" value="${field(cur.bankSerial || '')}" placeholder="与回单二选一必填" />
          <label>实到金额（元） <em>*</em></label><input id="apAmount" class="field" type="number" min="0.01" step="0.01" value="${Number(cur.amountYuan || 0)}" />
          <label>付款户名</label><input id="apPayer" class="field" value="${field(cur.payerName || '')}" />
          <label>审批备注</label><input id="apRemark" class="field" />
          ${cur.receiptPath ? `<p class="hint"><a href="${field(displayImage(cur.receiptPath))}" target="_blank" rel="noopener">查看回单</a></p>` : '<p class="hint">无回单时请填写流水号</p>'}
          <input type="hidden" id="apReceipt" value="${field(cur.receiptPath || '')}" />
        </div>
        <footer>
          <button class="ghost" type="button" data-close-modal>取消</button>
          <button class="primary" type="button" id="submitApproveRecharge" data-id="${field(cur.id)}">确认记入发券预算</button>
        </footer></div>`)
      return
    }
    if (t.id === 'submitApproveRecharge' || (t.closest && t.closest('#submitApproveRecharge'))) {
      const btn = t.id === 'submitApproveRecharge' ? t : t.closest('#submitApproveRecharge')
      const fundsEl = document.getElementById('apFunds')
      const serialEl = document.getElementById('apSerial')
      const amountEl = document.getElementById('apAmount')
      const receiptPath = String((document.getElementById('apReceipt') || {}).value || '').trim()
      const bankSerial = String((serialEl && serialEl.value) || '').trim()
      const arrivedAmountYuan = Number(amountEl && amountEl.value)
      markInvalid(fundsEl, false)
      markInvalid(serialEl, false)
      markInvalid(amountEl, false)
      if (!fundsEl || fundsEl.value !== '1') {
        markInvalid(fundsEl, true)
        setFormErr('未到账不能记入预算，请改用驳回')
        return
      }
      if (!bankSerial && !receiptPath) {
        markInvalid(serialEl, true)
        setFormErr('确认到账需填写银行流水号，或确保申请单已有回单')
        return
      }
      if (!Number.isFinite(arrivedAmountYuan) || arrivedAmountYuan <= 0) {
        markInvalid(amountEl, true)
        setFormErr('请填写有效的实到金额')
        return
      }
      setFormErr('')
      if (btn) btn.disabled = true
      api('/api/admin/wallet/recharges/confirm', 'POST', {
        id: btn && btn.dataset.id,
        fundsArrived: true,
        wxCouponTopped: document.getElementById('apWxTop').value === '1',
        bankSerial,
        arrivedAmountYuan,
        payerName: (document.getElementById('apPayer') || {}).value || '',
        receiptPath: receiptPath || undefined,
        remark: (document.getElementById('apRemark') || {}).value || ''
      }).then(() => {
        closeModal()
        setFormErr('已记入该公司发券预算')
        return renderWalletApprove()
      }).catch((e) => {
        setFormErr(e.message || '确认失败')
        if (btn) btn.disabled = false
      })
      return
    }
    if (t.dataset.rejectRecharge) {
      const reason = window.prompt('驳回原因', '')
      if (reason == null) return
      if (!String(reason).trim()) {
        setFormErr('请填写驳回原因')
        return
      }
      api('/api/admin/wallet/recharges/reject', 'POST', { id: t.dataset.rejectRecharge, reason: String(reason).trim() })
        .then(() => {
          if (view === 'walletApprove') return renderWalletApprove()
          return renderWxWallet()
        })
        .catch((e) => { setFormErr(e.message) })
      return
    }
    if (t.dataset.wxActEdit) {
      const hit = (wxActCacheList || []).find((item) => String(item.id) === String(t.dataset.wxActEdit))
      if (!hit || !hit.id) {
        setFormErr('活动数据未加载，请刷新页面后再点编辑')
        return
      }
      const cur = Object.assign({}, hit, {
        stallMchids: Array.isArray(hit.stallMchids) ? hit.stallMchids.join(',') : (hit.stallMchids || '')
      })
      const pad = (n) => String(n).padStart(2, '0')
      const toLocal = (ms) => {
        const n = Number(ms) || 0
        if (!n) return ''
        const d = new Date(n)
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
      }
      openModal(`<div class="modal wide"><header><h2>编辑优惠券活动</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="err" id="modalErr"></div>
          <p class="hint">面额 / 门槛 / 张数 / <strong>支付可用时间</strong>（微信批次）建批后不可改。可改领取时间、展示文案、发放状态与核销商户。</p>
          <input type="hidden" id="waId" value="${field(cur.id)}" />
          <input type="hidden" id="waStock" value="${field(cur.stockId)}" />
          <input type="hidden" id="waFace" value="${field(cur.faceYuan)}" />
          <input type="hidden" id="waTh" value="${field(cur.thresholdYuan)}" />
          <input type="hidden" id="waWeight" value="${field(cur.probabilityWeight || 100)}" />
          <input type="hidden" id="waFuse" value="${field(cur.budgetFuseCent || 0)}" />
          <input type="hidden" id="waOpenBegin" value="${field(cur.openBeginHm || '00:00')}" />
          <input type="hidden" id="waOpenEnd" value="${field(cur.openEndHm || '23:59')}" />
          <input type="hidden" id="waBeginAt" value="${toLocal(cur.availableBeginTime)}" />
          <input type="hidden" id="waEndAt" value="${toLocal(cur.availableEndTime)}" />
          <div class="panel" style="margin-bottom:12px">
            <div><strong>${field(cur.displayTitle || cur.name)}</strong></div>
            <div class="hint mono">stock_id：${field(cur.stockId || '—')}</div>
            <div class="hint">面额 ${field(cur.faceYuan)} 元 · 满 ${field(cur.thresholdYuan)} 元 · 微信状态 ${field(cur.wxStatus || '—')}</div>
            <div class="hint">支付可用（微信） ${toLocal(cur.availableBeginTime) || '—'} ~ ${toLocal(cur.availableEndTime) || '—'}</div>
            <div class="hint">创建 ${fmtTime(cur.createdAt)}</div>
          </div>
          <label>活动名</label><input id="waName" class="field" value="${field(cur.name)}" />
          <label>展示标题</label><input id="waTitle" class="field" value="${field(cur.displayTitle)}" />
          <label>展示说明</label><input id="waHint" class="field" value="${field(cur.displayHint)}" placeholder="扫档口商家收款码付款自动抵扣" />
          <div class="grid-2" style="margin-top:12px">
            <div><label>每人可领</label><input id="waLimit" class="field" type="number" min="1" max="60" value="${field(cur.perUserLimit || 1)}" /></div>
            <div><label>发放状态</label><select id="waStatus" class="field"><option value="on" ${cur.status!=='off'?'selected':''}>启用</option><option value="off" ${cur.status==='off'?'selected':''}>停用</option></select></div>
            <div><label>领取开始</label><input id="waClaimBegin" class="field" type="datetime-local" value="${toLocal(cur.claimBeginTime || cur.availableBeginTime)}" />
              <span class="hint">到点可领进卡包；可早于支付可用</span></div>
            <div><label>领取结束</label><input id="waClaimEnd" class="field" type="datetime-local" value="${toLocal(cur.claimEndTime || cur.availableEndTime)}" />
              <span class="hint">勿晚于支付可用结束</span></div>
          </div>
          <label>可核销商户号（逗号分隔）</label><textarea id="waStalls" class="field" rows="2">${field(cur.stallMchids)}</textarea>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitWxAct">保存</button></footer></div>`)
      return
    }
    if (t.id === 'submitWxAct') {
      const editId = String((document.getElementById('waId') || {}).value || '')
      const hit = (wxActCacheList || []).find((item) => String(item.id) === editId)
      if (!editId || !hit) {
        setFormErr('活动不存在，请关闭后刷新再编辑')
        return
      }
      let curOrg = Number(hit.organizationId || meAdmin.organizationId || 0)
      if ((meAdmin.isSuper || meAdmin.isOpsOrg) && wxOrgFilter) curOrg = Number(wxOrgFilter)
      const beginVal = (document.getElementById('waBeginAt') || {}).value || ''
      const endVal = (document.getElementById('waEndAt') || {}).value || ''
      const claimBeginVal = (document.getElementById('waClaimBegin') || {}).value || ''
      const claimEndVal = (document.getElementById('waClaimEnd') || {}).value || ''
      const parseLocalMs = (raw) => {
        const s = String(raw || '').trim()
        if (!s) return undefined
        const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
        if (!m) return undefined
        const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`)
        return Number.isFinite(ms) ? ms : undefined
      }
      const payload = {
        id: editId,
        name: document.getElementById('waName').value,
        stockId: document.getElementById('waStock').value || hit.stockId,
        organizationId: curOrg || undefined,
        faceYuan: Number(document.getElementById('waFace').value),
        thresholdYuan: Number(document.getElementById('waTh').value),
        probabilityWeight: Number(document.getElementById('waWeight').value) || 100,
        perUserLimit: Number(document.getElementById('waLimit').value),
        openBeginHm: document.getElementById('waOpenBegin').value || '00:00',
        openEndHm: document.getElementById('waOpenEnd').value || '23:59',
        budgetFuseCent: Number(document.getElementById('waFuse').value) || 0,
        status: document.getElementById('waStatus').value,
        displayTitle: document.getElementById('waTitle').value,
        displayHint: document.getElementById('waHint').value,
        stallMchids: document.getElementById('waStalls').value,
        wxStatus: hit.wxStatus
      }
      // 支付可用时间建批后不可改：仍回传原值，避免被清空
      const beginMs = parseLocalMs(beginVal)
      const endMs = parseLocalMs(endVal)
      if (beginMs != null) payload.availableBeginTime = beginMs
      if (endMs != null) payload.availableEndTime = endMs
      const claimBeginMs = parseLocalMs(claimBeginVal)
      const claimEndMs = parseLocalMs(claimEndVal)
      if (claimBeginMs != null) payload.claimBeginTime = claimBeginMs
      if (claimEndMs != null) payload.claimEndTime = claimEndMs
      if (claimBeginMs != null && claimEndMs != null && claimEndMs <= claimBeginMs) {
        setFormErr('领取结束必须晚于领取开始')
        return
      }
      if (claimEndMs != null && endMs != null && claimEndMs > endMs) {
        setFormErr('领取结束不能晚于支付可用结束')
        return
      }
      api('/api/admin/wx-coupons/activities', 'POST', payload)
        .then(() => { closeModal(); wxCouponTab = 'acts'; return renderWxCoupons() })
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.wxActDel) {
      if (
        !confirm(
          '删除本地活动？将退回未用预留并尽量暂停微信发放。\n' +
            '若仍有已领取未核销的券，须先「释放未用预留」或等核销/过期后再删。\n' +
            '说明：API 券通常不在商户平台「管理代金券」列表，属正常现象。'
        )
      ) {
        return
      }
      api('/api/admin/wx-coupons/activities/remove', 'POST', { id: t.dataset.wxActDel })
        .then((data) => {
          setFormErr(data.tip || '已删除')
          wxCouponTab = 'acts'
          return renderWxCoupons()
        })
        .catch((e) => {
          setFormErr(e.message)
        })
      return
    }
    if (t.id === 'openBendMch' || t.dataset.mchEdit) {
      const cur = t.dataset.mchEdit
        ? (bendMerchantCache.find((item) => item.subMchid === t.dataset.mchEdit) || {})
        : {}
      const orgTpl = document.getElementById('bendMchOrgs')
      const orgSelect = (meAdmin.isSuper || meAdmin.isOpsOrg)
        ? `<label>所属公司</label><select id="bmOrg" class="field">${(orgTpl && orgTpl.innerHTML) || '<option value="">先开通公司</option>'}</select>`
        : ''
      const entryType = cur.entryType || 'formal_mch'
      const payMode = cur.payMode || (entryType === 'biz_version' ? 'official_qr' : 'leduo_jsapi')
      openModal(`<div class="modal"><header><h2>${cur.subMchid ? '编辑核销商户' : '登记核销商户'}</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <p class="hint">按档口实际情况选择入驻方式。两种都可核销代金券，关键是商户号正确且在批次可用名单中。</p>
          ${orgSelect}
          <label>入驻方式 <em>*</em></label>
          <select id="bmEntryType" class="field">
            <option value="biz_version" ${entryType === 'biz_version' ? 'selected' : ''}>存量商业版（已开通，用官方门店码）</option>
            <option value="formal_mch" ${entryType !== 'biz_version' ? 'selected' : ''}>新开正式商户（商家助手/商户平台）</option>
          </select>
          <label>商户名称 <em>*</em></label><input id="bmName" class="field" value="${field(cur.name)}" />
          <label>档口名称</label><input id="bmStall" class="field" value="${field(cur.stallName)}" placeholder="选填，如：海鲜区 12 号；付款海报优先显示此名" />
          <label>微信支付商户号 <em>*</em></label><input id="bmMch" class="field" value="${field(cur.subMchid)}" placeholder="商业版「商家信息」或商家助手里的商户号" ${cur.subMchid ? 'readonly' : ''} />
          <label>现场核销方式 <em>*</em></label>
          <select id="bmPayMode" class="field">
            <option value="official_qr" ${payMode === 'official_qr' ? 'selected' : ''}>官方门店码（商业版/商家助手下载）</option>
            <option value="leduo_jsapi" ${payMode === 'leduo_jsapi' ? 'selected' : ''}>乐多多付款码（后台生成海报）</option>
            <option value="both" ${payMode === 'both' ? 'selected' : ''}>双码并行</option>
          </select>
          <div id="bmBizFields" style="${entryType === 'biz_version' ? '' : 'display:none'}">
            <label>商业版管理员微信</label><input id="bmBizWechat" class="field" value="${field(cur.bizAdminWechat)}" placeholder="选填，便于联系下载门店码" />
            <label class="check" style="display:flex;gap:8px;align-items:flex-start;margin-top:12px"><input id="bmStoreQrReady" type="checkbox" ${cur.storeQrReady ? 'checked' : ''} /><span>已确认该档口已保存并张贴商业版/官方门店收款码</span></label>
          </div>
          <div id="bmFormalFields" style="${entryType === 'biz_version' ? 'display:none' : ''}">
            <label>开户渠道</label>
            <select id="bmFormalChannel" class="field">
              <option value="merchant_assistant" ${(cur.formalOpenChannel || 'merchant_assistant') === 'merchant_assistant' ? 'selected' : ''}>微信支付商家助手</option>
              <option value="pay_platform" ${cur.formalOpenChannel === 'pay_platform' ? 'selected' : ''}>商户平台 pay.weixin.qq.com</option>
              <option value="other" ${cur.formalOpenChannel === 'other' ? 'selected' : ''}>其他</option>
            </select>
          </div>
          <label>商户 LOGO（选填）</label>
          <p class="hint" style="margin:0 0 8px">用于收款海报二维码中心与付款页头像；不上传则用灰色默认图。</p>
          <div class="img-cell" style="margin-bottom:12px">
            ${cur.logo ? `<img class="thumb" id="bmLogoPreview" src="${field(displayImage(cur.logo))}" />` : '<div class="img-empty" id="bmLogoPreview">无</div>'}
            <div class="img-actions">
              <button class="ghost" type="button" id="bmLogoUpload">上传</button>
              <button class="danger" type="button" id="bmLogoClear" ${cur.logo ? '' : 'disabled'}>清除</button>
            </div>
            <input type="hidden" id="bmLogo" value="${field(cur.logo || '')}" />
          </div>
          <label>联系人</label><input id="bmContact" class="field" value="${field(cur.contact)}" placeholder="选填" />
          <label>手机号</label><input id="bmPhone" class="field" value="${field(cur.phone)}" placeholder="选填，填则须11位" />
          <label>状态</label><select id="bmStatus" class="field"><option value="on" ${cur.status==='off'?'':'selected'}>启用</option><option value="off" ${cur.status==='off'?'selected':''}>停用</option></select>
          <label>备注</label><input id="bmNote" class="field" value="${field(cur.note)}" />
          ${cur.subMchid ? '' : `<label class="check" style="display:flex;gap:8px;align-items:flex-start;margin-top:12px"><input id="bmConfirmMch" type="checkbox" /><span>已确认该档口已开通微信支付商户号（非个人收款码 / 非经营码），可作为优惠券核销商户</span></label>`}
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitBendMch">保存</button></footer></div>`)
      const org = document.getElementById('bmOrg')
      if (org && cur.organizationId) org.value = String(cur.organizationId)
      const entryEl = document.getElementById('bmEntryType')
      const syncEntryFields = () => {
        const v = (entryEl && entryEl.value) || 'formal_mch'
        const biz = document.getElementById('bmBizFields')
        const formal = document.getElementById('bmFormalFields')
        if (biz) biz.style.display = v === 'biz_version' ? '' : 'none'
        if (formal) formal.style.display = v === 'biz_version' ? 'none' : ''
        const payEl = document.getElementById('bmPayMode')
        if (payEl && !cur.subMchid) {
          payEl.value = v === 'biz_version' ? 'official_qr' : 'leduo_jsapi'
        }
      }
      if (entryEl) entryEl.addEventListener('change', syncEntryFields)
      syncEntryFields()
      const logoUpload = document.getElementById('bmLogoUpload')
      const logoClear = document.getElementById('bmLogoClear')
      if (logoUpload) {
        logoUpload.addEventListener('click', () => {
          uploadImage('merchants').then((data) => {
            const saved = toStoragePath(data.path || data.url || '') || (data.path || data.url || '')
            const hidden = document.getElementById('bmLogo')
            if (hidden) hidden.value = saved
            const preview = document.getElementById('bmLogoPreview')
            const src = displayImage(saved)
            if (preview && src) {
              if (preview.tagName === 'IMG') preview.src = src
              else {
                const img = document.createElement('img')
                img.className = 'thumb'
                img.id = 'bmLogoPreview'
                img.src = src
                preview.replaceWith(img)
              }
            }
            if (logoClear) logoClear.disabled = !saved
          }).catch((e) => setFormErr((e && e.message) || '上传失败'))
        })
      }
      if (logoClear) {
        logoClear.addEventListener('click', () => {
          const hidden = document.getElementById('bmLogo')
          if (hidden) hidden.value = ''
          const preview = document.getElementById('bmLogoPreview')
          if (preview) {
            const empty = document.createElement('div')
            empty.className = 'img-empty'
            empty.id = 'bmLogoPreview'
            empty.textContent = '无'
            preview.replaceWith(empty)
          }
          logoClear.disabled = true
        })
      }
      return
    }
    if (t.id === 'submitBendMch' || (t.closest && t.closest('#submitBendMch'))) {
      const confirmBox = document.getElementById('bmConfirmMch')
      const nameEl = document.getElementById('bmName')
      const stallEl = document.getElementById('bmStall')
      const mchEl = document.getElementById('bmMch')
      const contactEl = document.getElementById('bmContact')
      const phoneEl = document.getElementById('bmPhone')
      const org = document.getElementById('bmOrg')
      const entryEl = document.getElementById('bmEntryType')
      const payEl = document.getElementById('bmPayMode')
      ;[nameEl, stallEl, mchEl, contactEl, phoneEl, org, entryEl, payEl].forEach((el) => markInvalid(el, false))
      if (confirmBox && !confirmBox.checked) {
        setFormErr('请先勾选确认：该商家已开通微信支付商户号（非个人收款码）')
        return
      }
      if (org && !Number(org.value)) {
        markInvalid(org, true)
        setFormErr('请选择所属公司')
        return
      }
      if (!(nameEl && String(nameEl.value || '').trim())) {
        markInvalid(nameEl, true)
        setFormErr('请填写商户名称')
        return
      }
      const mchid = String((mchEl && mchEl.value) || '').trim()
      if (!/^\d{8,20}$/.test(mchid)) {
        markInvalid(mchEl, true)
        setFormErr('请填写有效的微信支付商户号（8–20位数字）')
        return
      }
      const phone = String((phoneEl && phoneEl.value) || '').replace(/\s+/g, '')
      if (phone && !/^1\d{10}$/.test(phone)) {
        markInvalid(phoneEl, true)
        setFormErr('手机号须为11位，或不填')
        return
      }
      const entryType = (entryEl && entryEl.value) || 'formal_mch'
      const payMode = (payEl && payEl.value) || 'leduo_jsapi'
      const storeQrReady = !!(document.getElementById('bmStoreQrReady') || {}).checked
      const isEdit = !!(mchEl && mchEl.readOnly)
      if (entryType === 'biz_version' && (payMode === 'official_qr' || payMode === 'both') && !storeQrReady && !isEdit) {
        setFormErr('商业版请勾选：已确认已保存并张贴官方门店收款码')
        return
      }
      setFormErr('')
      const submitBtn = document.getElementById('submitBendMch')
      if (submitBtn) submitBtn.disabled = true
      api('/api/admin/bend-merchants', 'POST', {
        organizationId: org ? Number(org.value) : 0,
        name: nameEl.value,
        stallName: stallEl.value,
        mchid,
        contact: contactEl.value,
        phone,
        entryType,
        payMode,
        bizAdminWechat: ((document.getElementById('bmBizWechat') || {}).value || ''),
        storeQrReady,
        formalOpenChannel: ((document.getElementById('bmFormalChannel') || {}).value || 'merchant_assistant'),
        logo: ((document.getElementById('bmLogo') || {}).value || ''),
        status: (document.getElementById('bmStatus') || {}).value || 'on',
        note: (document.getElementById('bmNote') || {}).value || '',
        confirmMerchantReady: true
      }).then(() => { closeModal(); return renderBendMerchants() })
        .catch((e) => {
          setFormErr(e.message || '保存失败')
          if (submitBtn) submitBtn.disabled = false
        })
      return
    }
    if (t.id === 'openBendMchBulk') {
      const orgTpl = document.getElementById('bendMchOrgs')
      const orgSelect = (meAdmin.isSuper || meAdmin.isOpsOrg)
        ? `<label>所属公司</label><select id="bmBulkOrg" class="field">${(orgTpl && orgTpl.innerHTML) || '<option value="">先开通公司</option>'}</select>`
        : ''
      openModal(`<div class="modal"><header><h2>批量登记市场经营商户</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          ${orgSelect}
          <label>本批默认入驻方式</label>
          <select id="bmBulkEntryType" class="field">
            <option value="formal_mch" selected>新开正式商户</option>
            <option value="biz_version">存量商业版</option>
          </select>
          <label>本批默认核销方式</label>
          <select id="bmBulkPayMode" class="field">
            <option value="leduo_jsapi" selected>乐多多付款码</option>
            <option value="official_qr">官方门店码</option>
            <option value="both">双码并行</option>
          </select>
          <p class="hint">一行一个。商户号,商户名称,档口名称,联系人,手机。商户号必须是已开通的微信支付商户号，个人收款码不可用。后续可逐户编辑入驻/核销字段。</p>
          <textarea id="bmBulk" class="field" rows="12" placeholder="1900000101,鲜活海鲜,海鲜区12号,张三,13800000000"></textarea>
          <label class="check" style="display:flex;gap:8px;align-items:flex-start;margin-top:12px"><input id="bmBulkConfirm" type="checkbox" /><span>已确认名单内商家均已开通微信支付商户号，可作为发券活动可用商户</span></label>
          <label class="check" style="display:flex;gap:8px;align-items:flex-start;margin-top:8px"><input id="bmBulkStoreQr" type="checkbox" /><span>若本批含商业版/官方门店码，已确认档口已张贴门店码</span></label>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitBendMchBulk">创建</button></footer></div>`)
      const bulkEntry = document.getElementById('bmBulkEntryType')
      const bulkPay = document.getElementById('bmBulkPayMode')
      if (bulkEntry && bulkPay) {
        bulkEntry.addEventListener('change', () => {
          if (bulkEntry.value === 'biz_version') bulkPay.value = 'official_qr'
          else bulkPay.value = 'leduo_jsapi'
        })
      }
      return
    }
    if (t.id === 'submitBendMchBulk') {
      const bulkConfirm = document.getElementById('bmBulkConfirm')
      if (bulkConfirm && !bulkConfirm.checked) {
        setFormErr('请先确认名单内商家均已开通微信支付商户号')
        return
      }
      const org = document.getElementById('bmBulkOrg')
      const entryType = ((document.getElementById('bmBulkEntryType') || {}).value || 'formal_mch')
      const payMode = ((document.getElementById('bmBulkPayMode') || {}).value || 'leduo_jsapi')
      const storeQrReady = !!(document.getElementById('bmBulkStoreQr') || {}).checked
      if (entryType === 'biz_version' && (payMode === 'official_qr' || payMode === 'both') && !storeQrReady) {
        setFormErr('商业版批次请勾选：已确认档口已张贴门店码')
        return
      }
      api('/api/admin/bend-merchants/bulk', 'POST', {
        organizationId: org ? Number(org.value) : 0,
        text: document.getElementById('bmBulk').value,
        entryType,
        payMode,
        storeQrReady,
        confirmMerchantReady: true
      }).then((data) => {
        closeModal()
        setFormErr('已创建 ' + ((data && data.saved) || 0) + ' 家')
        return renderBendMerchants()
      }).catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.mchPayQr) {
      const mchid = t.dataset.mchPayQr
      const cur = bendMerchantCache.find((item) => item.subMchid === mchid) || {}
      openModal(`<div class="modal"><header><h2>生成档口付款方码</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="err" id="modalErr"></div>
          <p class="hint">商户 ${field(cur.name)} / ${field(mchid)}。未发正式版时微信无法生成 URL 方码（错误 85079），系统会自动改用<strong>小程序码</strong>，微信扫一扫可直达付款页。请把测试号加入体验成员；正式发布后可选「正式版」。</p>
          <label>打开小程序版本</label>
          <select id="mchPayEnv" class="field">
            <option value="trial" selected>体验版（未发正式版时选这个）</option>
            <option value="release">正式版（已发布后给顾客用）</option>
            <option value="develop">开发版（仅开发者）</option>
          </select>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitMchPayQr" data-mchid="${field(mchid)}">生成方码海报</button></footer></div>`)
      return
    }
    if (t.id === 'submitMchPayQr') {
      const mchid = t.dataset.mchid || ''
      const envVersion = ((document.getElementById('mchPayEnv') || {}).value || 'trial')
      const errBox = document.getElementById('modalErr')
      const btn = document.getElementById('submitMchPayQr')
      if (btn) btn.disabled = true
      if (errBox) errBox.textContent = ''
      api('/api/admin/bend-merchants/pay-qrcode', 'POST', { mchid, envVersion })
        .then((data) => {
          closeModal()
          const img = data.qrPath
            ? `<img style="display:block;width:min(320px,100%);height:auto;margin:0 auto;background:#fff;border-radius:8px" src="${field(displayImage(data.qrPath))}" alt="付款海报" />`
            : ''
          const dlName = `档口付款码-${data.storeName || data.registeredMchid || 'poster'}-${data.envVersion || 'trial'}.png`
          const dl = data.qrPath
            ? `<p style="margin-top:12px;text-align:center"><button type="button" class="primary" data-download-poster="${field(displayImage(data.qrPath))}" data-download-name="${field(dlName)}">下载收款海报</button></p>`
            : ''
          openDrawer(`<div class="drawer"><header><h2>档口方码收款海报（${field(data.envLabel || data.envVersion)}）</h2><button class="ghost" type="button" data-close-drawer>关闭</button></header>
            <div class="body">
              ${img || '<p class="err">海报未生成，请看下方警告</p>'}
              ${dl}
              <p><strong>店名</strong> ${field(data.storeName || data.merchantName)}　<span class="mono">${field(data.registeredMchid)}</span></p>
              <p><strong>收款商户号</strong> <span class="mono">${field(data.payMchid)}</span>（市场/制券号）</p>
              <p class="hint">码制：方码（标准 QR）　版本 ${field(data.envLabel)}　页面 ${field(data.page)}</p>
              ${data.scanUrl ? `<p class="hint" style="word-break:break-all">扫码链接 ${field(data.scanUrl)}</p>` : ''}
              <p class="hint">${field(data.tip)}</p>
              ${data.warning ? `<div class="err">${field(data.warning)}</div>` : ''}
            </div></div>`)
        })
        .catch((e) => {
          if (errBox) errBox.textContent = e.message || '生成失败'
          if (btn) btn.disabled = false
        })
      return
    }
    if (t.dataset.mchDel) {
      if (!confirm('删除该商户？已创建的微信批次不会自动去掉这个商户号。')) return
      api('/api/admin/bend-merchants/remove', 'POST', { mchid: t.dataset.mchDel })
        .then(() => renderBendMerchants())
        .catch((e)=>{setFormErr(e.message)})
      return
    }

    if (t.id === 'openCreateCoupon') {
      const orgTpl = document.getElementById('couponOrgOptions')
      const orgSelect = (meAdmin.isSuper || meAdmin.isOpsOrg)
        ? `<label>公司</label><select id="bcOrg" class="field">${(orgTpl && orgTpl.innerHTML) || '<option value=\"\">先建公司</option>'}</select>`
        : ''
      openModal(`<div class="modal"><header><h2>创建门店乐豆券</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="err" id="modalErr"></div>
          <p class="hint">这是本系统门店乐豆券，不是微信支付优惠券。扫码付款抵扣请关闭后去「微信优惠券」→「创建优惠券活动」。</p>
          ${orgSelect}
          <label>券名称</label><input id="bcName" class="field" placeholder="门店满减券" />
          <div class="grid-2" style="margin-top:12px">
            <div><label>减免乐豆</label><input id="bcOff" class="field" type="number" value="20" /></div>
            <div><label>使用门槛</label><input id="bcMin" class="field" type="number" value="100" /></div>
            <div><label>失效小时</label><input id="bcExpire" class="field" type="number" value="72" /></div>
            <div><label>分配机制</label><select id="bcMode" class="field"><option value="direct">直接领取</option><option value="random">随机领取</option></select></div>
            <div><label>随机成功率%</label><input id="bcRate" class="field" type="number" value="50" /></div>
            <div><label>库存(-1不限)</label><input id="bcStock" class="field" type="number" value="-1" /></div>
          </div>
          <label>适用范围文案</label><input id="bcScope" class="field" placeholder="全场日用品" />
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitCoupon">创建</button></footer></div>`)
      return
    }
    if (t.id === 'submitCoupon') {
      api('/api/admin/bend-coupons', 'POST', {
        organizationId: Number((document.getElementById('bcOrg')||{}).value || meAdmin.organizationId || 0),
        name: document.getElementById('bcName').value,
        off: Number(document.getElementById('bcOff').value),
        min: Number(document.getElementById('bcMin').value),
        expireHours: Number(document.getElementById('bcExpire').value),
        claimMode: document.getElementById('bcMode').value,
        randomRate: Number(document.getElementById('bcRate').value),
        stock: Number(document.getElementById('bcStock').value),
        scopeText: document.getElementById('bcScope').value
      }).then(() => { closeModal(); return renderBendCoupons() })
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.couponQr) {
      api('/api/admin/bend-coupons/qrcode', 'POST', { id: t.dataset.couponQr })
        .then((data) => {
          openDrawer(`<div class="drawer"><header><h2>优惠券小程序码</h2><button class="ghost" type="button" data-close-drawer>关闭</button></header>
            <div class="body">
              ${data.qrPath ? `<img class="thumb wide" style="width:220px;height:220px" src="${field(displayImage(data.qrPath))}" />` : ''}
              <p class="hint">页面 ${field(data.page)}</p>
              <p class="hint">scene ${field(data.scene)}</p>
              ${data.warning ? `<div class="err">${field(data.warning)}</div>` : '<p>已生成。用户扫码进入券详情。</p>'}
            </div></div>`)
          return renderBendCoupons()
        }).catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.couponOff) {
      api('/api/admin/bend-coupons/update', 'POST', { id: t.dataset.couponOff, status: t.dataset.status })
        .then(() => renderBendCoupons()).catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.couponDel) {
      if (!confirm('确认删除这张券？')) return
      api('/api/admin/bend-coupons/remove', 'POST', { id: t.dataset.couponDel })
        .then(() => renderBendCoupons()).catch((e)=>{setFormErr(e.message)})
      return
    }

    if (t.id === 'openCreateBend') {
      openModal(`<div class="modal wide"><header><h2>开通公司账号</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="grid-2">
            <div><label>公司名称</label><input id="bendOrgName" class="field" /></div>
            <div><label>联系人</label><input id="bendContact" class="field" /></div>
            <div><label>手机号</label><input id="bendPhone" class="field" /></div>
            <div><label>状态</label><select id="bendStatus" class="field"><option value="active">启用</option><option value="disabled">停用</option></select></div>
          </div>
          <label>简介</label><textarea id="bendBrief" class="field" rows="2"></textarea>
          <label>公司 Logo</label>
          <div class="img-cell" id="bendLogoCell">
            <div class="img-empty">无图</div>
            <div class="img-actions">
              <button class="ghost" type="button" data-upload-org-logo>上传</button>
              <button class="danger" type="button" data-clear-org-logo>清除</button>
            </div>
            <input type="hidden" id="bendLogo" value="" />
          </div>
          <div class="grid-2" style="margin-top:12px">
            <div><label>登录账号（可留空，稍后再建）</label><input id="bendUser" class="field" /></div>
            <div><label>初始密码</label><input id="bendPass" class="field" type="password" /></div>
          </div>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitBend">保存</button></footer></div>`)
      return
    }
    if (t.id === 'submitBend') {
      const username = document.getElementById('bendUser').value.trim()
      const payload = {
        organizationName: document.getElementById('bendOrgName').value,
        contact: document.getElementById('bendContact').value,
        phone: document.getElementById('bendPhone').value,
        brief: document.getElementById('bendBrief').value,
        logo: document.getElementById('bendLogo').value,
        username: username || undefined,
        password: document.getElementById('bendPass').value || undefined
      }
      api('/api/admin/bend-users', 'POST', payload)
        .then(async (data) => {
          const orgId = data.organization && data.organization.id
          const status = document.getElementById('bendStatus').value
          if (orgId && status === 'disabled') {
            await api('/api/admin/organizations/update', 'POST', { id: orgId, status })
          }
          closeModal()
          return renderBendUsers()
        })
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.editOrg) {
      const id = Number(t.dataset.editOrg)
      const hit = bendOrgCache.find((item) => Number(item.organization.id) === id)
      const org = (hit && hit.organization) || {}
      const logoSrc = org.logo ? displayImage(org.logo) : ''
      openModal(`<div class="modal wide"><header><h2>编辑公司资料</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="grid-2">
            <div><label>公司名称</label><input id="editOrgName" class="field" value="${field(org.name)}" /></div>
            <div><label>状态</label><select id="editOrgStatus" class="field"><option value="active" ${org.status==='active'?'selected':''}>启用</option><option value="disabled" ${org.status!=='active'?'selected':''}>停用</option></select></div>
            <div><label>联系人</label><input id="editOrgContact" class="field" value="${field(org.contact || '')}" /></div>
            <div><label>手机号</label><input id="editOrgPhone" class="field" value="${field(org.phone || '')}" /></div>
          </div>
          <label>简介</label><textarea id="editOrgBrief" class="field" rows="2">${field(org.brief || '')}</textarea>
          <div class="grid-2">
            <div><label>发票抬头</label><input id="editOrgInvoice" class="field" value="${field(org.invoiceTitle || '')}" /></div>
            <div><label>税号</label><input id="editOrgTax" class="field" value="${field(org.taxNo || '')}" /></div>
            <div><label>开户行</label><input id="editOrgBank" class="field" value="${field(org.bankName || '')}" /></div>
            <div><label>银行账号</label><input id="editOrgBankAcc" class="field" value="${field(org.bankAccount || '')}" /></div>
          </div>
          <label>公司 Logo</label>
          <div class="img-cell" id="editLogoCell">
            ${logoSrc ? `<img class="thumb" src="${field(logoSrc)}" />` : '<div class="img-empty">无图</div>'}
            <div class="img-actions">
              <button class="ghost" type="button" data-upload-org-logo>上传</button>
              <button class="danger" type="button" data-clear-org-logo>清除</button>
            </div>
            <input type="hidden" id="editOrgLogo" value="${field(org.logo || '')}" />
          </div>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitEditOrg" data-id="${id}">保存资料</button></footer></div>`)
      return
    }
    if (t.id === 'submitEditOrg') {
      api('/api/admin/organizations/update', 'POST', {
        id: Number(t.dataset.id),
        name: document.getElementById('editOrgName').value,
        status: document.getElementById('editOrgStatus').value,
        contact: document.getElementById('editOrgContact').value,
        phone: document.getElementById('editOrgPhone').value,
        brief: document.getElementById('editOrgBrief').value,
        logo: document.getElementById('editOrgLogo').value,
        invoiceTitle: document.getElementById('editOrgInvoice').value,
        taxNo: document.getElementById('editOrgTax').value,
        bankName: document.getElementById('editOrgBank').value,
        bankAccount: document.getElementById('editOrgBankAcc').value
      }).then(() => { closeModal(); return renderBendUsers() })
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.uploadOrgLogo != null || t.hasAttribute('data-upload-org-logo')) {
      uploadImage('orgs').then((data) => {
        const saved = toStoragePath(data.path || data.url || '') || (data.path || data.url || '')
        const input = document.getElementById('editOrgLogo') || document.getElementById('bendLogo')
        const cell = document.getElementById('editLogoCell') || document.getElementById('bendLogoCell')
        if (input) input.value = saved
        if (cell) {
          const preview = displayImage(saved)
          let img = cell.querySelector('img')
          const empty = cell.querySelector('.img-empty')
          if (!img) {
            img = document.createElement('img')
            img.className = 'thumb'
            if (empty) empty.replaceWith(img)
            else cell.insertBefore(img, cell.firstChild)
          }
          img.src = preview
        }
      }).catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.clearOrgLogo != null || t.hasAttribute('data-clear-org-logo')) {
      const input = document.getElementById('editOrgLogo') || document.getElementById('bendLogo')
      const cell = document.getElementById('editLogoCell') || document.getElementById('bendLogoCell')
      if (input) input.value = ''
      if (cell) {
        const img = cell.querySelector('img')
        if (img) {
          const empty = document.createElement('div')
          empty.className = 'img-empty'
          empty.textContent = '无图'
          img.replaceWith(empty)
        }
      }
      return
    }
    if (t.dataset.orgQr) {
      api('/api/admin/org-qrcode', 'POST', { organizationId: Number(t.dataset.orgQr) })
        .then((data) => {
          openDrawer(`<div class="drawer"><header><h2>渠道小程序码</h2><button class="ghost" type="button" data-close-drawer>关闭</button></header>
            <div class="body">
              ${data.qrPath ? `<img class="thumb wide" style="width:220px;height:220px" src="${field(displayImage(data.qrPath))}" />` : ''}
              <p><strong>${field(data.organizationName)}</strong></p>
              <p class="hint">渠道码 ${field(data.channelCode)}</p>
              <p class="hint">scene ${field(data.scene)}</p>
              ${data.warning ? `<div class="err">${field(data.warning)}</div>` : '<p>用户扫码进入小程序后，渠道记为该公司名称。</p>'}
            </div></div>`)
        }).catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.delOrg) {
      if (!confirm('确认删除该公司？其下账号也会删除。')) return
      api('/api/admin/organizations/remove', 'POST', { id: Number(t.dataset.delOrg) })
        .then(() => renderBendUsers()).catch((e)=>{setFormErr(e.message)})
      return
    }

    if (t.id === 'openCreateStaff' || t.dataset.editStaff) {
      let meta = { orgs: [], roles: [], staff: [], canManageAll: false, isOps: false }
      try { meta = JSON.parse(document.getElementById('staffMeta').innerHTML) } catch (_) {}
      const editing = t.dataset.editStaff ? meta.staff.find((user) => Number(user.id) === Number(t.dataset.editStaff)) : null
      const selfOnly = !meta.canManageAll
      const orgLocked = !meta.isOps
      openModal(`<div class="modal wide"><header><h2>${editing ? '编辑' : '新建'} B 端账号</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="grid-2">
            <div><label>用户名</label><input id="staffUser" class="field" value="${field(editing ? editing.username : '')}" ${editing ? 'disabled' : ''} /></div>
            <div><label>显示名</label><input id="staffName" class="field" value="${field(editing ? editing.displayName : '')}" /></div>
            <div><label>角色</label><select id="staffRole" class="field" ${selfOnly ? 'disabled' : ''}>${meta.roles.map((role)=>`<option value="${role.id}" ${editing && Number(editing.roleId)===Number(role.id)?'selected':''}>${field(role.name)}</option>`).join('')}</select></div>
            <div><label>状态</label><select id="staffStatus" class="field" ${selfOnly ? 'disabled' : ''}><option value="active" ${!editing || editing.status==='active'?'selected':''}>启用</option><option value="disabled" ${editing && editing.status!=='active'?'selected':''}>停用</option></select></div>
          </div>
          <label>所属组织</label>
          <select id="staffOrg" class="field" ${orgLocked ? 'disabled' : ''}>${meta.orgs.map((org)=>`<option value="${org.id}" ${editing && Number(editing.organizationId)===Number(org.id)?'selected':(!editing && Number(org.id)===Number(meAdmin.organizationId)?'selected':'')}>${field(org.name)}</option>`).join('')}</select>
          ${selfOnly ? '<p class="hint">仅自己权限的账号只能改显示名和密码。</p>' : bendScopeControls(editing ? editing.bendDataScope : 'company')}
          <label>密码${editing ? '（留空不改）' : '（新建必填）'}</label>
          <input id="staffPass" class="field" type="password" />
        </div>
        <footer><button class="ghost" type="button" data-close-modal>关闭</button><button class="primary" type="button" id="submitStaff" data-id="${editing ? editing.id : ''}">保存账号</button></footer></div>`)
      return
    }
    if (t.id === 'submitStaff') {
      let meta = { canManageAll: false }
      try { meta = JSON.parse(document.getElementById('staffMeta').innerHTML) } catch (_) {}
      const scopeInput = document.querySelector('input[name="bendDataScope"]:checked')
      const id = t.dataset.id
      const body = {
        displayName: document.getElementById('staffName').value,
        password: document.getElementById('staffPass').value || undefined
      }
      if (meta.canManageAll) {
        body.organizationId = Number(document.getElementById('staffOrg').value)
        body.roleId = Number(document.getElementById('staffRole').value)
        body.status = document.getElementById('staffStatus').value
        body.bendDataScope = scopeInput && scopeInput.value === 'company' ? 'company' : 'self'
        body.bendCompanyModules = []
      }
      const req = id
        ? api('/api/admin/staff/update', 'POST', { id: Number(id), ...body })
        : api('/api/admin/staff', 'POST', {
            ...body,
            username: document.getElementById('staffUser').value,
            password: document.getElementById('staffPass').value
          })
      req.then(() => { closeModal(); return renderBendStaff() })
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.offUser) {
      const refresh = view === 'staff' ? renderStaff : renderBendStaff
      api('/api/admin/staff/update', 'POST', { id: Number(t.dataset.offUser), status: t.dataset.status })
        .then(() => refresh()).catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.delUser) {
      if (!confirm('确认删除该账号？')) return
      const refresh = view === 'staff' ? renderStaff : renderBendStaff
      api('/api/admin/staff/remove', 'POST', { id: Number(t.dataset.delUser) })
        .then(() => refresh()).catch((e)=>{setFormErr(e.message)})
      return
    }

    if (t.id === 'openCreateOps' || t.dataset.editOps) {
      let meta = { roles: [], staff: [] }
      try { meta = JSON.parse(document.getElementById('opsMeta').innerHTML) } catch (_) {}
      const editing = t.dataset.editOps ? meta.staff.find((user) => Number(user.id) === Number(t.dataset.editOps)) : null
      openModal(`<div class="modal"><header><h2>${editing ? '编辑' : '新建'}运营账号</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <div class="grid-2">
            <div><label>用户名</label><input id="opsUser" class="field" value="${field(editing ? editing.username : '')}" ${editing ? 'disabled' : ''} /></div>
            <div><label>显示名</label><input id="opsName" class="field" value="${field(editing ? editing.displayName : '')}" /></div>
          </div>
          <label>角色</label>
          <select id="opsRole" class="field">${meta.roles.map((role)=>`<option value="${role.id}" ${editing && Number(editing.roleId)===Number(role.id)?'selected':''}>${field(role.name)}</option>`).join('')}</select>
          <label>状态</label>
          <select id="opsStatus" class="field"><option value="active" ${!editing || editing.status==='active'?'selected':''}>启用</option><option value="disabled" ${editing && editing.status!=='active'?'selected':''}>停用</option></select>
          <label>密码${editing ? '（留空不改）' : ''}</label>
          <input id="opsPass" class="field" type="password" />
        </div>
        <footer><button class="ghost" type="button" data-close-modal>关闭</button><button class="primary" type="button" id="submitOps" data-id="${editing ? editing.id : ''}">保存</button></footer></div>`)
      return
    }
    if (t.id === 'submitOps') {
      const id = t.dataset.id
      const body = {
        displayName: document.getElementById('opsName').value,
        roleId: Number(document.getElementById('opsRole').value),
        status: document.getElementById('opsStatus').value,
        password: document.getElementById('opsPass').value || undefined
      }
      const req = id
        ? api('/api/admin/staff/update', 'POST', { id: Number(id), ...body })
        : api('/api/admin/staff', 'POST', {
            ...body,
            username: document.getElementById('opsUser').value,
            password: document.getElementById('opsPass').value
          })
      req.then(() => { closeModal(); return renderStaff() })
        .catch((e)=>{setFormErr(e.message)})
      return
    }

    if (t.id === 'openCreateRole' || t.dataset.editRole) {
      let meta = { allRoles: [] }
      try { meta = JSON.parse(document.getElementById('opsMeta').innerHTML) } catch (_) {}
      const editing = t.dataset.editRole ? meta.allRoles.find((role) => Number(role.id) === Number(t.dataset.editRole)) : null
      openModal(`<div class="modal wide"><header><h2>${editing ? '编辑' : '添加'}角色</h2><button class="ghost" type="button" data-close-modal>关闭</button></header>
        <div class="body">
          <label>角色名称</label><input id="roleName" class="field" value="${field(editing ? editing.name : '')}" />
          <p class="hint" style="margin:8px 0 0">运营商管理勾选项与左侧菜单一一对应：优惠券数据、微信优惠券、发券预算、核销商户、门店乐豆券。</p>
          <div style="margin-top:12px">${checks('role', expandSelectedModules(editing ? editing.modules : []))}</div>
        </div>
        <footer><button class="ghost" type="button" data-close-modal>取消</button><button class="primary" type="button" id="submitRole" data-id="${editing ? editing.id : ''}">保存</button></footer></div>`)
      return
    }
    if (t.id === 'submitRole') {
      const id = t.dataset.id
      const body = {
        name: document.getElementById('roleName').value,
        modules: [...document.querySelectorAll('[data-role]:checked')].map((input) => input.dataset.role)
      }
      const req = id
        ? api('/api/admin/roles/update', 'POST', { id: Number(id), ...body })
        : api('/api/admin/roles', 'POST', body)
      req.then(() => { closeModal(); return renderStaff() })
        .catch((e)=>{setFormErr(e.message)})
      return
    }
    if (t.dataset.delRole) {
      api('/api/admin/roles/remove', 'POST', { id: Number(t.dataset.delRole) })
        .then(() => renderStaff()).catch((e)=>{setFormErr(e.message)})
      return
    }
  })

  document.body.addEventListener('change', (event) => {
    const matSel = event.target && event.target.closest && event.target.closest('[data-material-select]')
    if (matSel && view === 'lottery') {
      readTable()
      applyMaterialToPrize(matSel.dataset.materialSelect, matSel.value)
      renderLottery().catch((e) => setFormErr(e.message))
      return
    }
    const prizeType = event.target && event.target.closest && event.target.closest('[data-p][data-k="type"]')
    if (prizeType && view === 'lottery') {
      readTable()
      renderLottery().catch((e) => setFormErr(e.message))
      return
    }
    const cg = event.target && event.target.closest && event.target.closest('[data-cg][data-k="type"]')
    if (cg && view === 'checkin') {
      readTable()
      render()
      return
    }
    const el = event.target
    if (el && el.dataset && el.dataset.link === 'pathPreset') {
      const box = el.closest('.link-box')
      if (!box) return
      const pathInput = box.querySelector('[data-link="path"]')
      const val = el.value
      if (val && val !== '__custom__') {
        if (pathInput) {
          pathInput.value = val
          pathInput.hidden = true
        }
        readTable()
      } else if (val === '__custom__') {
        if (pathInput) {
          pathInput.hidden = false
          pathInput.focus()
        }
      } else if (pathInput) {
        pathInput.value = ''
        pathInput.hidden = true
      }
      return
    }
    if (el && el.dataset && el.dataset.link === 'type') {
      const box = el.closest('.link-box')
      if (!box) return
      const type = el.value
      const pathInput = box.querySelector('[data-link="path"]')
      const pathPreset = box.querySelector('[data-link="pathPreset"]')
      box.querySelectorAll('[data-link]').forEach((node) => {
        if (node === el) return
        const key = node.dataset.link
        if (key === 'pathPreset') {
          node.hidden = type !== 'path'
          return
        }
        if (key === 'path') {
          const presetVal = pathPreset ? pathPreset.value : ''
          const known = BANNER_PATHS.some((p) => p.path === String((pathInput && pathInput.value) || '').trim())
          node.hidden = type !== 'path' || (presetVal !== '__custom__' && (known || !String((pathInput && pathInput.value) || '').trim()))
          return
        }
        const show =
          (type === 'html' && key === 'htmlUrl') ||
          (type === 'article' && key === 'articleId') ||
          (type === 'miniprogram' && (key === 'appId' || key === 'mpPath'))
        node.hidden = !show
      })
    }
    if (el && (el.id === 'bendScopeSelf' || (el.dataset && el.dataset.bend))) {
      const root = el.closest('.modal') || document
      if (el.id === 'bendScopeSelf' && el.checked) {
        root.querySelectorAll('[data-bend]').forEach((input) => { input.checked = false })
      } else if (el.dataset && el.dataset.bend && el.checked) {
        const self = root.querySelector('#bendScopeSelf')
        if (self) self.checked = false
      } else {
        syncBendScopeUi(root)
      }
    }
    if (el && el.id === 'wxOrgFilter') {
      wxOrgFilter = el.value || ''
      renderWxCoupons().catch((e)=>{setFormErr(e.message)})
    }
    if (el && el.id === 'walletOrgFilter') {
      walletOrgFilter = el.value || ''
      renderWxWallet().catch((e)=>{setFormErr(e.message)})
    }
    if (el && el.id === 'walletApproveOrgFilter') {
      walletApproveOrgFilter = el.value || ''
      renderWalletApprove().catch((e)=>{setFormErr(e.message)})
    }
    if (el && el.id === 'walletApproveFilter') {
      walletApproveFilter = el.value
      renderWalletApprove().catch((e)=>{setFormErr(e.message)})
    }
    if (el && el.id === 'walletRechargeStatusFilter') {
      walletRechargeStatusFilter = el.value || ''
      renderWxWallet().catch((e)=>{setFormErr(e.message)})
    }
  })

  document.getElementById('saveBtn').addEventListener('click', async () => {
    const btn = document.getElementById('saveBtn')
    if (btn && btn.disabled) return
    setFormErr('')
    try {
      if (!doc || typeof doc !== 'object') throw new Error('内容未加载，请刷新后重试')
      if (!doc.lottery || typeof doc.lottery !== 'object') doc.lottery = { prizes: [] }
      if (!Array.isArray(doc.lottery.prizes)) doc.lottery.prizes = []
      readTable()
      if (btn) {
        btn.disabled = true
        btn.textContent = '保存中…'
      }
      const data = await api('/api/admin/catalog', 'PUT', doc)
      doc = (data && data.doc) || doc
      setFormErr('已保存')
      try {
        const appErr = document.getElementById('appErr')
        if (appErr) appErr.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      } catch (_) {}
      await render()
    } catch (err) {
      setFormErr((err && err.message) || '保存失败')
      try {
        const appErr = document.getElementById('appErr')
        if (appErr) appErr.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      } catch (_) {}
    } finally {
      if (btn) {
        btn.disabled = false
        btn.textContent = '保存'
      }
    }
  })

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    try { await api('/api/admin/logout', 'POST', {}) } catch (_) {}
    localStorage.removeItem(TOKEN_KEY)
    showLogin()
  })

  async function boot() {
    const session = await api('/api/admin/me')
    meAdmin = session.admin
    moduleCatalog = session.modules || []
    if (Array.isArray(session.bendModules) && session.bendModules.length) BEND_DATA_KEYS = session.bendModules.slice()
    const person = meAdmin.displayName || meAdmin.username || '乐'
    const roleLine = [meAdmin.roleName, meAdmin.organizationName].filter(Boolean).join(' · ')
    document.getElementById('who').innerHTML = `<span class="avatar">${field(String(person).slice(0, 1))}</span><span class="who-copy"><b>${field(person)}</b><small>${field(roleLine)}</small></span>`
    if (meAdmin.isSuper || meAdmin.isOpsOrg) {
      const data = await api('/api/admin/catalog')
      doc = data.doc
    }
    showApp()
    if (!canSee(view)) view = 'overview'
    render()
  }

  if (token()) boot().catch(() => showLogin())
})()
