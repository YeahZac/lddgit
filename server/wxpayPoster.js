/**
 * 微信支付门店收款码海报（对齐官方样张）：
 * 绿底弧面 +「推荐使用微信支付」+ 干净白卡 + 方码/LOGO + 店名「优惠商户」+ 底栏微信支付。
 * 中文用内置/系统 CJK 字体渲染，避免 □□□ 缺字。
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')
const QRCode = require('qrcode')

const W = 828
const H = 1124
const GREEN = '#07C160'
const ASSETS = path.join(__dirname, 'public/admin/assets')
const FONTS_DIR = path.join(ASSETS, 'fonts')
const BADGE_ASSET = path.join(ASSETS, 'badge-youhui.png')
const DEFAULT_LOGO = path.join(ASSETS, 'merchant-logo-default.png')
const TITLE_BAR = path.join(ASSETS, 'poster-title-wxpay.png')
const FOOT_TEXT = path.join(ASSETS, 'poster-foot-wxpay-text.png')

/** 白卡与内容槽位（干净圆角卡，无“脚”外凸） */
const CARD = { left: 78, top: 168, width: 672, height: 720, radius: 28 }
const QR = { left: 186, top: 236, size: 456 }
const NAME = { left: 90, top: 708, width: 648, height: 110 }
const LOGO_SIZE = 88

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
    // pango 需要可识别的 family 名；给通用 sans，实际走 fontfile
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

/**
 * 标准方形 QR（方码），中心叠圆形商户 LOGO + 绿勾角标。
 */
async function makeSquarePayQr(content, logoBuf = null) {
  const raw = await QRCode.toBuffer(String(content || ''), {
    type: 'png',
    errorCorrectionLevel: 'H',
    margin: 1,
    width: 720,
    color: { dark: '#000000', light: '#FFFFFF' }
  })
  let logo = logoBuf && Buffer.isBuffer(logoBuf) ? logoBuf : await defaultLogoBuffer()
  const logoCircle = await sharp(logo)
    .resize(LOGO_SIZE, LOGO_SIZE, { fit: 'cover' })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${LOGO_SIZE}" height="${LOGO_SIZE}">
            <circle cx="${LOGO_SIZE / 2}" cy="${LOGO_SIZE / 2}" r="${LOGO_SIZE / 2}" fill="#fff"/>
          </svg>`
        ),
        blend: 'dest-in'
      }
    ])
    .png()
    .toBuffer()

  const pad = 7
  const ringSize = LOGO_SIZE + pad * 2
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

  const checkSize = 34
  const check = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${checkSize}" height="${checkSize}">
    <circle cx="${checkSize / 2}" cy="${checkSize / 2}" r="${checkSize / 2}" fill="#07C160"/>
    <path d="M9 18 l5 5 11-12" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`)

  const qrMeta = await sharp(raw).metadata()
  const side = qrMeta.width || 720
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

async function ensureYouhuiBadge() {
  // 优先运行时绘制「优惠商户」，左右留足内边距避免字被裁切
  try {
    const label = await renderTextPng('优惠商户', {
      color: '#ffffff',
      pt: 22,
      maxW: 280,
      maxH: 56,
      weight: 'bold'
    })
    // pango 有时会把墨水边裁掉，额外扩一圈透明边再贴进绿底
    const expand = 6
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
    const padX = 28
    const padY = 16
    const bw = Math.max(168, (pm.width || label.width) + padX * 2)
    const bh = Math.max(56, (pm.height || label.height) + padY * 2)
    const bg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${bw}" height="${bh}">
        <rect x="0" y="0" width="${bw}" height="${bh}" rx="12" ry="12" fill="#07C160"/>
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
      return sharp(BADGE_ASSET).resize({ height: 56 }).png().toBuffer()
    }
    throw new Error('无法生成「优惠商户」标签')
  }
}

async function nameRowComposite(storeName) {
  const title = truncateName(storeName)
  const len = [...title].length
  const pt = len <= 3 ? 38 : len <= 6 ? 34 : len <= 9 ? 30 : 26
  const name = await renderTextPng(title, {
    color: '#1A1A1A',
    pt,
    maxW: Math.max(160, NAME.width - 200),
    maxH: NAME.height - 8,
    weight: 'bold'
  })
  let badgeBuf = await ensureYouhuiBadge()
  let badgeMeta = await sharp(badgeBuf).metadata()
  const maxBadgeH = Math.max(40, NAME.height - 16)
  if ((badgeMeta.height || 0) > maxBadgeH) {
    badgeBuf = await sharp(badgeBuf).resize({ height: maxBadgeH }).png().toBuffer()
    badgeMeta = await sharp(badgeBuf).metadata()
  }
  const badgeW = badgeMeta.width || 128
  const badgeH = badgeMeta.height || 44
  const gap = 14
  const groupW = name.width + gap + badgeW
  // 若店名+标签超出画布，略缩小店名字号区域
  let nameBuf = name.buf
  let nameW = name.width
  let nameH = name.height
  if (groupW > NAME.width - 8) {
    const scale = (NAME.width - 8 - gap - badgeW) / Math.max(1, nameW)
    if (scale > 0.5 && scale < 1) {
      nameW = Math.max(40, Math.floor(nameW * scale))
      nameH = Math.max(24, Math.floor(nameH * scale))
      nameBuf = await sharp(name.buf).resize(nameW, nameH).png().toBuffer()
    }
  }
  const finalGroupW = nameW + gap + badgeW
  const startX = Math.max(0, Math.round((NAME.width - finalGroupW) / 2))
  const nameY = Math.max(0, Math.round((NAME.height - nameH) / 2))
  const badgeY = Math.max(0, Math.round((NAME.height - badgeH) / 2))

  // 透明底：避免多出一块白条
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
  // 官方样张：绿区底部轻微上凸弧，接到白底
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="260">
      <path d="M0 70 Q ${W / 2} 0 ${W} 70 L ${W} 260 L 0 260 Z" fill="#ffffff"/>
    </svg>`
  )
  return sharp(svg).png().toBuffer()
}

async function titleBanner() {
  if (fs.existsSync(TITLE_BAR)) {
    return sharp(TITLE_BAR).resize(W, 80).png().toBuffer()
  }
  const t = await renderTextPng('推荐使用微信支付', {
    color: '#ffffff',
    pt: 36,
    maxW: W - 100,
    maxH: 72,
    weight: 'bold'
  })
  return t.buf
}

async function footBrand() {
  const icon = await sharp(wxPayIconSvg(52)).png().toBuffer()
  let textBuf
  if (fs.existsSync(FOOT_TEXT)) {
    textBuf = await sharp(FOOT_TEXT).resize({ height: 36 }).png().toBuffer()
  } else {
    const t = await renderTextPng('微信支付', {
      color: '#666666',
      pt: 28,
      maxW: 200,
      maxH: 40,
      weight: 'bold'
    })
    textBuf = t.buf
  }
  const tMeta = await sharp(textBuf).metadata()
  const gap = 12
  const totalW = 52 + gap + (tMeta.width || 120)
  const canvas = await sharp({
    create: {
      width: totalW,
      height: 56,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 }
    }
  })
    .png()
    .toBuffer()
  return {
    buf: await sharp(canvas)
      .composite([
        { input: icon, left: 0, top: 2 },
        { input: textBuf, left: 52 + gap, top: Math.round((56 - (tMeta.height || 36)) / 2) }
      ])
      .png()
      .toBuffer(),
    width: totalW
  }
}

/** 纯绘底板：干净圆角白卡，无外凸脚 */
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
      { input: wave, left: 0, top: H - 260 },
      { input: card, left: CARD.left, top: CARD.top },
      {
        input: title,
        left: Math.max(0, Math.round((W - (titleMeta.width || W)) / 2)),
        top: 58
      },
      {
        input: foot.buf,
        left: Math.round((W - foot.width) / 2),
        top: H - 112
      }
    ])
    .png()
    .toBuffer()
}

/**
 * @param {Buffer} qrPng 方形码 PNG（已含中心 LOGO）
 * @param {string} storeName 后台录入的商户名称
 */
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
  TEMPLATE: null,
  DEFAULT_LOGO
}
