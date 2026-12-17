/**
 * 微信支付收银台立牌海报
 * Hallmark · studied-DNA (source: image · 官方收款立牌样张)
 * 官方规格：148 × 210 mm @ 200dpi
 *
 * 底板：真实样张（标题 / 绿底弧面 / 白卡 / 底栏「微信支付」原样保留）
 * 可替换：二维码、中心 LOGO、商户名 +「优惠认证」橙标
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')
const QRCode = require('qrcode')

/** 官方立牌 148×210mm @ 200dpi */
const MM_W = 148
const MM_H = 210
const DPI = 200
const W = Math.round((MM_W / 25.4) * DPI) // 1165
const H = Math.round((MM_H / 25.4) * DPI) // 1654

const ASSETS = path.join(__dirname, 'public/admin/assets')
const FONTS_DIR = path.join(ASSETS, 'fonts')
const BADGE_ASSET = path.join(ASSETS, 'badge-youhui.png')
const DEFAULT_LOGO = path.join(ASSETS, 'merchant-logo-default.png')
const BASE_PNG = path.join(ASSETS, 'wxpay-poster-base.png')
const REF_JPG = path.join(ASSETS, 'wxpay-poster-ref.jpg')

/**
 * 样张 828×1124 stretch 到 148:210 后，在 1165×1654 底板上实测的槽位
 * 顶栏 / 底栏字号随样张原样保留；店名远小于顶栏标题
 */
const SRC_W = 828
const SRC_H = 1124

/** 白卡内二维码（含 quiet zone） */
const QR = {
  left: 258,
  top: 355,
  size: 646
}
/** 店名行：与码底拉开间距，字号克制 */
const NAME = {
  left: 240,
  top: 1050,
  width: 686,
  height: 48
}

/** 「优惠认证」橙标 */
const BADGE_ORANGE = '#FF8A00'
const BADGE_LABEL = '优惠认证'

const FONT_CANDIDATES = [
  path.join(FONTS_DIR, 'NotoSansSC-Bold.otf'),
  path.join(FONTS_DIR, 'NotoSansSC-Regular.otf'),
  path.join(FONTS_DIR, 'ArialUnicode.ttf'),
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/truetype/wqy/wqy-microhei.ttc',
  '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
  '/usr/share/fonts/wqy-zenhei/wqy-zenhei.ttc',
  '/usr/share/fonts/ttf-wqy-zenhei/wqy-zenhei.ttc',
  '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
  '/Library/Fonts/Arial Unicode.ttf',
  '/System/Library/Fonts/STHeiti Medium.ttc',
  '/System/Library/Fonts/PingFang.ttc',
  '/System/Library/Fonts/Hiragino Sans GB.ttc'
]

let cachedFont = null

function resolveFontFile() {
  if (cachedFont !== null) return cachedFont
  for (const p of FONT_CANDIDATES) {
    try {
      if (p && fs.existsSync(p)) {
        cachedFont = p
        return cachedFont
      }
    } catch (_) {}
  }
  cachedFont = ''
  return cachedFont
}

function truncateName(name, max = 12) {
  const s = String(name || '店铺收款').trim() || '店铺收款'
  if ([...s].length <= max) return s
  return `${[...s].slice(0, max - 1).join('')}…`
}

function escapePango(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

async function renderTextPng(str, { color = '#1A1A1A', pt = 32, maxW = 400, maxH = 60, weight = 'bold' } = {}) {
  const fontfile = resolveFontFile()
  const size = Math.round(pt * 1024)
  const opts = {
    text: `<span foreground="${color}" size="${size}" weight="${weight}">${escapePango(str)}</span>`,
    width: maxW,
    height: maxH,
    rgba: true,
    align: 'centre'
  }
  if (fontfile) {
    opts.fontfile = fontfile
    opts.font = 'sans'
  }
  const buf = await sharp({ text: opts }).png().toBuffer()
  const meta = await sharp(buf).metadata()
  return { buf, width: meta.width || 40, height: meta.height || 24 }
}

async function defaultLogoBuffer() {
  if (fs.existsSync(DEFAULT_LOGO)) return fs.readFileSync(DEFAULT_LOGO)
  return sharp({
    create: {
      width: 200,
      height: 200,
      channels: 3,
      background: '#E8E8E8'
    }
  })
    .png()
    .toBuffer()
}

/**
 * 从官方样张生成底板：只擦掉码区与店名行，保留标题/绿底/弧面/底栏原貌
 */
async function ensurePosterBase() {
  if (fs.existsSync(BASE_PNG)) {
    const meta = await sharp(BASE_PNG).metadata()
    if (meta.width === W && meta.height === H) return BASE_PNG
  }
  if (!fs.existsSync(REF_JPG)) {
    throw new Error('缺少收款立牌样张，无法生成底板')
  }
  // 样张坐标擦除：码区 + 店名/标签带（略加高，给店名下移留白）
  const cover = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SRC_W}" height="${SRC_H}">
    <rect x="175" y="235" width="478" height="478" rx="4" ry="4" fill="#ffffff"/>
    <rect x="160" y="700" width="510" height="80" fill="#ffffff"/>
  </svg>`)
  const cleaned = await sharp(REF_JPG)
    .composite([{ input: cover }])
    .png()
    .toBuffer()
  await sharp(cleaned).resize(W, H, { fit: 'fill' }).png().toFile(BASE_PNG)
  return BASE_PNG
}

/** 在已有码图（标准 QR 或小程序码）中心叠 LOGO + 绿勾 */
async function overlayLogoOnCode(rawBuf, logoBuf = null) {
  const meta = await sharp(rawBuf).metadata()
  const side = Math.max(meta.width || 640, meta.height || 640)
  const raw = await sharp(rawBuf)
    .resize(side, side, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer()
  let logo = logoBuf && Buffer.isBuffer(logoBuf) ? logoBuf : await defaultLogoBuffer()
  const logoPx = Math.round(side * 0.17)
  const logoCircle = await sharp(logo)
    .resize(logoPx, logoPx, { fit: 'cover' })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${logoPx}" height="${logoPx}">
            <circle cx="${logoPx / 2}" cy="${logoPx / 2}" r="${logoPx / 2}" fill="#fff"/>
          </svg>`
        ),
        blend: 'dest-in'
      }
    ])
    .png()
    .toBuffer()

  const pad = Math.max(6, Math.round(logoPx * 0.08))
  const ringSize = logoPx + pad * 2
  const ringMask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ringSize}" height="${ringSize}">
      <circle cx="${ringSize / 2}" cy="${ringSize / 2}" r="${ringSize / 2}" fill="#fff"/>
    </svg>`
  )
  const ring = await sharp({
    create: {
      width: ringSize,
      height: ringSize,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    }
  })
    .composite([
      { input: logoCircle, left: pad, top: pad },
      { input: ringMask, blend: 'dest-in' }
    ])
    .png()
    .toBuffer()

  const checkSize = Math.max(28, Math.round(logoPx * 0.36))
  const check = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${checkSize}" height="${checkSize}">
    <circle cx="${checkSize / 2}" cy="${checkSize / 2}" r="${checkSize / 2}" fill="#07C160"/>
    <path d="M${checkSize * 0.26} ${checkSize * 0.52} l${checkSize * 0.15} ${checkSize * 0.15} l${checkSize * 0.32} ${-checkSize * 0.35}" fill="none" stroke="#fff" stroke-width="${Math.max(3, checkSize * 0.1)}" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`)

  const left = Math.round((side - ringSize) / 2)
  const top = left
  return sharp(raw)
    .composite([
      { input: ring, left, top },
      {
        input: await sharp(check).png().toBuffer(),
        left: left + ringSize - checkSize + 2,
        top: top + ringSize - checkSize + 2
      }
    ])
    .png()
    .toBuffer()
}

async function makeSquarePayQr(content, logoBuf = null) {
  const qrPx = Math.max(640, QR.size * 2)
  const raw = await QRCode.toBuffer(String(content || ''), {
    type: 'png',
    errorCorrectionLevel: 'H',
    margin: 1,
    width: qrPx,
    color: { dark: '#000000', light: '#FFFFFF' }
  })
  return overlayLogoOnCode(raw, logoBuf)
}

/** 小程序码（getwxacodeunlimit）叠 LOGO，未发正式版时用它扫码直达 */
async function makeWxaCodePayQr(wxaPng, logoBuf = null) {
  if (!wxaPng || !Buffer.isBuffer(wxaPng)) throw new Error('缺少小程序码图片')
  return overlayLogoOnCode(wxaPng, logoBuf)
}

/** 「优惠认证」小橙标：略低于店名 */
async function ensureYouhuiBadge(targetH) {
  const h = Math.max(18, Math.round(targetH || NAME.height * 0.72))
  try {
    const pt = Math.max(10, Math.round(h * 0.46))
    const label = await renderTextPng(BADGE_LABEL, {
      color: '#ffffff',
      pt,
      maxW: Math.round(W * 0.22),
      maxH: Math.round(h * 0.92),
      weight: 'bold'
    })
    const expand = 2
    const paddedLabel = await sharp({
      create: {
        width: label.width + expand * 2,
        height: label.height + expand * 2,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      }
    })
      .composite([{ input: label.buf, left: expand, top: expand }])
      .png()
      .toBuffer()
    const pm = await sharp(paddedLabel).metadata()
    const padX = Math.round(h * 0.42)
    const padY = Math.round(h * 0.2)
    const bw = Math.max(Math.round(h * 2.6), (pm.width || label.width) + padX * 2)
    const bh = Math.max(h, (pm.height || label.height) + padY * 2)
    const radius = Math.max(5, Math.round(bh * 0.28))
    const bg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${bw}" height="${bh}">
        <rect x="0" y="0" width="${bw}" height="${bh}" rx="${radius}" ry="${radius}" fill="${BADGE_ORANGE}"/>
      </svg>`
    )
    return sharp(bg)
      .composite([
        {
          input: paddedLabel,
          left: Math.round((bw - (pm.width || 0)) / 2),
          top: Math.round((bh - (pm.height || 0)) / 2)
        }
      ])
      .png()
      .toBuffer()
  } catch (_) {
    if (fs.existsSync(BADGE_ASSET)) {
      return sharp(BADGE_ASSET).resize({ height: h }).png().toBuffer()
    }
    throw new Error('无法生成「优惠认证」标签')
  }
}

async function nameRowComposite(storeName) {
  const title = truncateName(storeName)
  const len = [...title].length
  // 店名再收一档：六字名约 22pt，避免「海川测试商户」抢视觉
  const pt = len <= 4 ? 26 : len <= 7 ? 22 : len <= 10 ? 20 : 18
  const name = await renderTextPng(title, {
    color: '#1A1A1A',
    pt,
    maxW: Math.max(120, NAME.width - Math.round(W * 0.22)),
    maxH: NAME.height,
    weight: 'bold'
  })

  let badgeBuf = await ensureYouhuiBadge(Math.max(18, Math.round(name.height * 0.75)))
  let badgeMeta = await sharp(badgeBuf).metadata()
  const maxBadgeH = Math.max(20, NAME.height - 4)
  if ((badgeMeta.height || 0) > maxBadgeH) {
    badgeBuf = await sharp(badgeBuf).resize({ height: maxBadgeH }).png().toBuffer()
    badgeMeta = await sharp(badgeBuf).metadata()
  }

  const badgeW = badgeMeta.width || 90
  const badgeH = badgeMeta.height || 28
  const gap = Math.round(W * 0.012)
  let nameBuf = name.buf
  let nameW = name.width
  let nameH = name.height
  if (nameW + gap + badgeW > NAME.width - 4) {
    const scale = (NAME.width - 4 - gap - badgeW) / Math.max(1, nameW)
    if (scale > 0.55 && scale < 1) {
      nameW = Math.max(36, Math.floor(nameW * scale))
      nameH = Math.max(18, Math.floor(nameH * scale))
      nameBuf = await sharp(name.buf).resize(nameW, nameH).png().toBuffer()
    }
  }

  const groupW = nameW + gap + badgeW
  const startX = Math.max(0, Math.round((NAME.width - groupW) / 2))
  const nameY = Math.max(0, Math.round((NAME.height - nameH) / 2))
  const badgeY = Math.max(0, Math.round((NAME.height - badgeH) / 2))

  const canvas = await sharp({
    create: {
      width: NAME.width,
      height: NAME.height,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 }
    }
  })
    .png()
    .toBuffer()

  return sharp(canvas)
    .composite([
      { input: nameBuf, left: startX, top: nameY },
      { input: badgeBuf, left: startX + nameW + gap, top: badgeY }
    ])
    .png()
    .toBuffer()
}

async function composeWxpayPoster(qrPng, storeName, _logoBuf = null) {
  if (!qrPng || !Buffer.isBuffer(qrPng)) throw new Error('缺少收款码图片')

  const basePath = await ensurePosterBase()
  const qrResized = await sharp(qrPng)
    .resize(QR.size, QR.size, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer()
  const nameRow = await nameRowComposite(storeName)

  return sharp(basePath)
    .composite([
      { input: qrResized, left: QR.left, top: QR.top },
      { input: nameRow, left: NAME.left, top: NAME.top }
    ])
    .png()
    .toBuffer()
}

module.exports = {
  composeWxpayPoster,
  makeSquarePayQr,
  makeWxaCodePayQr,
  overlayLogoOnCode,
  defaultLogoBuffer,
  resolveFontFile,
  ensurePosterBase,
  W,
  H,
  MM_W,
  MM_H,
  DPI,
  QR,
  NAME,
  TEMPLATE: BASE_PNG,
  DEFAULT_LOGO
}
