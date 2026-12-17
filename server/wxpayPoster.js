/**
 * 微信支付收银台立牌海报
 * 官方规格：148 × 210 mm（微信开放文档 · 小程序物料设计指引）
 * 输出：200dpi 像素图，比例严格 148:210
 *
 * 可替换：二维码、中心 LOGO、商户名称
 * 固定：绿底弧面、推荐使用微信支付、优惠商户标、底栏微信支付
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
const GREEN = '#07C160'

const ASSETS = path.join(__dirname, 'public/admin/assets')
const FONTS_DIR = path.join(ASSETS, 'fonts')
const BADGE_ASSET = path.join(ASSETS, 'badge-youhui.png')
const DEFAULT_LOGO = path.join(ASSETS, 'merchant-logo-default.png')
const TITLE_BAR = path.join(ASSETS, 'poster-title-wxpay.png')
const FOOT_TEXT = path.join(ASSETS, 'poster-foot-wxpay-text.png')

/** 相对画布比例（对齐真实立牌样张） */
const CARD = {
  left: Math.round(W * 0.094),
  top: Math.round(H * 0.145),
  width: Math.round(W * 0.812),
  height: Math.round(H * 0.62),
  radius: Math.round(W * 0.034)
}
const QR = {
  left: Math.round(W * 0.205),
  top: Math.round(H * 0.195),
  size: Math.round(W * 0.59)
}
const NAME = {
  left: Math.round(W * 0.12),
  top: Math.round(H * 0.675),
  width: Math.round(W * 0.76),
  height: Math.round(H * 0.048)
}
const LOGO_SIZE = Math.round(QR.size * 0.17)
const TITLE_TOP = Math.round(H * 0.048)
const WAVE_H = Math.round(H * 0.195)
const FOOT_ICON = Math.round(W * 0.088)
const FOOT_TEXT_H = Math.round(H * 0.048)
const FOOT_BOTTOM = Math.round(H * 0.048)

const FONT_CANDIDATES = [
  path.join(FONTS_DIR, 'NotoSansSC-Bold.otf'),
  path.join(FONTS_DIR, 'NotoSansSC-Regular.otf'),
  path.join(FONTS_DIR, 'ArialUnicode.ttf'),
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc',
  '/usr/share/fonts/truetype/wqy/wqy-microhei.ttc',
  '/usr/share/fonts/wqy-zenhei/wqy-zenhei.ttc',
  '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
  '/Library/Fonts/Arial Unicode.ttf',
  '/System/Library/Fonts/STHeiti Medium.ttc'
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

function wxPayIconSvg(size = 56) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 56 56">
  <circle cx="28" cy="28" r="28" fill="#07C160"/>
  <path d="M18 29.5 l6.5 6.5 14-15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`)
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
  let logo = logoBuf && Buffer.isBuffer(logoBuf) ? logoBuf : await defaultLogoBuffer()
  const logoPx = Math.round(qrPx * 0.17)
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

  const qrMeta = await sharp(raw).metadata()
  const side = qrMeta.width || qrPx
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

/** 小号「优惠商户」标：高度贴近店名字号 */
async function ensureYouhuiBadge(targetH) {
  const h = Math.max(28, Math.round(targetH || NAME.height * 0.62))
  try {
    const pt = Math.max(14, Math.round(h * 0.42))
    const label = await renderTextPng('优惠商户', {
      color: '#ffffff',
      pt,
      maxW: Math.round(W * 0.28),
      maxH: Math.round(h * 0.9),
      weight: 'bold'
    })
    const expand = 3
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
    const padX = Math.round(h * 0.45)
    const padY = Math.round(h * 0.22)
    const bw = Math.max(Math.round(h * 2.8), (pm.width || label.width) + padX * 2)
    const bh = Math.max(h, (pm.height || label.height) + padY * 2)
    const radius = Math.max(6, Math.round(bh * 0.22))
    const bg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${bw}" height="${bh}">
        <rect x="0" y="0" width="${bw}" height="${bh}" rx="${radius}" ry="${radius}" fill="#07C160"/>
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
    throw new Error('无法生成「优惠商户」标签')
  }
}

async function nameRowComposite(storeName) {
  const title = truncateName(storeName)
  const len = [...title].length
  // 立牌店名克制：对齐官方样张，约等于白卡宽度的中等字号
  const pt = len <= 4 ? 22 : len <= 7 ? 20 : len <= 10 ? 18 : 17
  const name = await renderTextPng(title, {
    color: '#1A1A1A',
    pt,
    maxW: Math.max(140, NAME.width - Math.round(W * 0.26)),
    maxH: NAME.height - 2,
    weight: 'bold'
  })

  // 标签高度略低于店名字高，避免抢视觉
  let badgeBuf = await ensureYouhuiBadge(Math.max(26, Math.round(name.height * 0.92)))
  let badgeMeta = await sharp(badgeBuf).metadata()
  const maxBadgeH = Math.max(28, NAME.height - 8)
  if ((badgeMeta.height || 0) > maxBadgeH) {
    badgeBuf = await sharp(badgeBuf).resize({ height: maxBadgeH }).png().toBuffer()
    badgeMeta = await sharp(badgeBuf).metadata()
  }

  const badgeW = badgeMeta.width || 100
  const badgeH = badgeMeta.height || 32
  const gap = Math.round(W * 0.014)
  let nameBuf = name.buf
  let nameW = name.width
  let nameH = name.height
  if (nameW + gap + badgeW > NAME.width - 8) {
    const scale = (NAME.width - 8 - gap - badgeW) / Math.max(1, nameW)
    if (scale > 0.55 && scale < 1) {
      nameW = Math.max(40, Math.floor(nameW * scale))
      nameH = Math.max(20, Math.floor(nameH * scale))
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

async function roundedCard(width, height, radius, color = '#ffffff') {
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="${color}"/>
    </svg>`
  )
  return sharp(svg).png().toBuffer()
}

async function bottomWave() {
  const rise = Math.round(WAVE_H * 0.28)
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${WAVE_H}">
      <path d="M0 ${rise} Q ${W / 2} 0 ${W} ${rise} L ${W} ${WAVE_H} L 0 ${WAVE_H} Z" fill="#ffffff"/>
    </svg>`
  )
  return sharp(svg).png().toBuffer()
}

async function titleBanner() {
  const titleH = Math.round(H * 0.055)
  if (fs.existsSync(TITLE_BAR)) {
    return sharp(TITLE_BAR).resize(W, titleH).png().toBuffer()
  }
  const t = await renderTextPng('推荐使用微信支付', {
    color: '#ffffff',
    pt: Math.round(W * 0.042),
    maxW: W - Math.round(W * 0.12),
    maxH: titleH,
    weight: 'bold'
  })
  return t.buf
}

async function footBrand() {
  const iconSize = FOOT_ICON
  const icon = await sharp(wxPayIconSvg(iconSize)).resize(iconSize, iconSize).png().toBuffer()
  let textBuf
  if (fs.existsSync(FOOT_TEXT)) {
    textBuf = await sharp(FOOT_TEXT).resize({ height: FOOT_TEXT_H }).png().toBuffer()
  } else {
    const t = await renderTextPng('微信支付', {
      color: '#2A2A2A',
      pt: Math.round(W * 0.048),
      maxW: Math.round(W * 0.42),
      maxH: Math.round(FOOT_TEXT_H * 1.35),
      weight: 'bold'
    })
    textBuf = t.buf
  }
  const tMeta = await sharp(textBuf).metadata()
  const gap = Math.round(W * 0.018)
  const totalW = iconSize + gap + (tMeta.width || 120)
  const totalH = Math.max(iconSize, tMeta.height || FOOT_TEXT_H) + 4
  const canvas = await sharp({
    create: {
      width: totalW,
      height: totalH,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 }
    }
  })
    .png()
    .toBuffer()
  return {
    buf: await sharp(canvas)
      .composite([
        { input: icon, left: 0, top: Math.round((totalH - iconSize) / 2) },
        {
          input: textBuf,
          left: iconSize + gap,
          top: Math.round((totalH - (tMeta.height || FOOT_TEXT_H)) / 2)
        }
      ])
      .png()
      .toBuffer(),
    width: totalW,
    height: totalH
  }
}

async function buildCleanBase() {
  const bg = await sharp({
    create: { width: W, height: H, channels: 3, background: GREEN }
  })
    .png()
    .toBuffer()
  const card = await roundedCard(CARD.width, CARD.height, CARD.radius)
  const wave = await bottomWave()
  const title = await titleBanner()
  const foot = await footBrand()
  const titleMeta = await sharp(title).metadata()
  return sharp(bg)
    .composite([
      { input: wave, left: 0, top: H - WAVE_H },
      { input: card, left: CARD.left, top: CARD.top },
      {
        input: title,
        left: Math.max(0, Math.round((W - (titleMeta.width || W)) / 2)),
        top: TITLE_TOP
      },
      {
        input: foot.buf,
        left: Math.round((W - foot.width) / 2),
        top: H - FOOT_BOTTOM - (foot.height || FOOT_ICON)
      }
    ])
    .png()
    .toBuffer()
}

async function composeWxpayPoster(qrPng, storeName, _logoBuf = null) {
  if (!qrPng || !Buffer.isBuffer(qrPng)) throw new Error('缺少收款码图片')

  const base = await buildCleanBase()
  const qrResized = await sharp(qrPng)
    .resize(QR.size, QR.size, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer()
  const nameRow = await nameRowComposite(storeName)

  return sharp(base)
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
  defaultLogoBuffer,
  resolveFontFile,
  W,
  H,
  MM_W,
  MM_H,
  DPI,
  TEMPLATE: null,
  DEFAULT_LOGO
}
