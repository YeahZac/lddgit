/**
 * 微信支付门店收款码海报（纯绘）：
 * 绿底 + 「推荐使用微信支付」+ 白卡方形 QR（中心商户 LOGO）+ 店名「经营」+ 底栏微信支付。
 * 不再贴参考照片底图，避免残留字/半截标题；中文用 sharp/pango 或预渲染 PNG。
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')
const QRCode = require('qrcode')

const W = 828
const H = 1124
const GREEN = '#07C160'
const ASSETS = path.join(__dirname, 'public/admin/assets')
const BADGE = path.join(ASSETS, 'badge-jingying.png')
const DEFAULT_LOGO = path.join(ASSETS, 'merchant-logo-default.png')
const TITLE_BAR = path.join(ASSETS, 'poster-title-wxpay.png')
const FOOT_TEXT = path.join(ASSETS, 'poster-foot-wxpay-text.png')

const CARD = { left: 78, top: 168, width: 672, height: 760, radius: 28 }
const QR = { left: 176, top: 248, size: 476 }
const NAME = { left: 120, top: 748, width: 588, height: 72 }
const LOGO_SIZE = 96

function truncateName(name, max = 14) {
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

async function renderNamePng(storeName) {
  const title = truncateName(storeName)
  const len = [...title].length
  const pt = len <= 4 ? 36 : len <= 8 ? 30 : len <= 12 ? 26 : 22
  const size = Math.round(pt * 1024)
  const textBuf = await sharp({
    text: {
      text: `<span foreground="#1a1a1a" size="${size}" weight="bold">${escapePango(title)}</span>`,
      width: Math.max(120, NAME.width - 160),
      height: NAME.height,
      rgba: true,
      align: 'centre'
    }
  })
    .png()
    .toBuffer()
  const meta = await sharp(textBuf).metadata()
  return { buf: textBuf, width: meta.width || 120, height: meta.height || 40 }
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

/** 微信绿气泡 LOGO（底栏） */
function wxPayIconSvg(size = 56) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 56 56">
  <circle cx="28" cy="28" r="28" fill="#07C160"/>
  <path d="M18 29.5 l6.5 6.5 14-15" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`)
}

/**
 * 生成标准方形 QR（方码），中心叠圆形商户 LOGO + 绿勾角标。
 */
async function makeSquarePayQr(content, logoBuf = null) {
  const raw = await QRCode.toBuffer(String(content || ''), {
    type: 'png',
    errorCorrectionLevel: 'H',
    margin: 1,
    width: 640,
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

  const pad = 8
  const ring = await sharp({
    create: {
      width: LOGO_SIZE + pad * 2,
      height: LOGO_SIZE + pad * 2,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    }
  })
    .composite([{ input: logoCircle, left: pad, top: pad }])
    .png()
    .toBuffer()

  const check = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36">
    <circle cx="18" cy="18" r="18" fill="#07C160"/>
    <path d="M10 19 l5 5 11-12" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`)

  const qrMeta = await sharp(raw).metadata()
  const side = qrMeta.width || 640
  const left = Math.round((side - (LOGO_SIZE + pad * 2)) / 2)
  const top = left
  return sharp(raw)
    .composite([
      { input: ring, left, top },
      {
        input: await sharp(check).png().toBuffer(),
        left: left + LOGO_SIZE + pad * 2 - 28,
        top: top + LOGO_SIZE + pad * 2 - 28
      }
    ])
    .png()
    .toBuffer()
}

async function nameRowComposite(storeName) {
  const { buf: nameBuf, width: nameW, height: nameH } = await renderNamePng(storeName)
  const badgeBuf = fs.existsSync(BADGE)
    ? await sharp(BADGE).resize({ height: 40 }).png().toBuffer()
    : await sharp({
        create: { width: 72, height: 34, channels: 3, background: '#07C160' }
      })
        .png()
        .toBuffer()
  const badgeMeta = await sharp(badgeBuf).metadata()
  const badgeW = badgeMeta.width || 72
  const badgeH = badgeMeta.height || 40
  const gap = 14
  const groupW = nameW + gap + badgeW
  const startX = Math.max(8, Math.round((NAME.width - groupW) / 2))
  const nameY = Math.max(0, Math.round((NAME.height - nameH) / 2))
  const badgeY = Math.max(0, Math.round((NAME.height - badgeH) / 2))
  const canvas = await sharp({
    create: {
      width: NAME.width,
      height: NAME.height,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 }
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

/** 底部白色弧面 */
async function bottomWave() {
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="280">
      <path d="M0 80 Q ${W / 2} 0 ${W} 80 L ${W} 280 L 0 280 Z" fill="#ffffff"/>
    </svg>`
  )
  return sharp(svg).png().toBuffer()
}

async function titleBanner() {
  if (fs.existsSync(TITLE_BAR)) {
    return sharp(TITLE_BAR).resize(W, 80).png().toBuffer()
  }
  const size = Math.round(34 * 1024)
  return sharp({
    text: {
      text: `<span foreground="#ffffff" size="${size}" weight="bold">推荐使用微信支付</span>`,
      width: W - 80,
      height: 80,
      rgba: true,
      align: 'centre'
    }
  })
    .png()
    .toBuffer()
}

async function footBrand() {
  const icon = await sharp(wxPayIconSvg(52)).png().toBuffer()
  let textBuf
  if (fs.existsSync(FOOT_TEXT)) {
    textBuf = await sharp(FOOT_TEXT).resize({ height: 36 }).png().toBuffer()
  } else {
    const size = Math.round(28 * 1024)
    textBuf = await sharp({
      text: {
        text: `<span foreground="#666666" size="${size}">微信支付</span>`,
        width: 200,
        height: 40,
        rgba: true,
        align: 'centre'
      }
    })
      .png()
      .toBuffer()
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

/**
 * @param {Buffer} qrPng 方形码 PNG
 * @param {string} storeName 后台商户名称
 */
async function composeWxpayPoster(qrPng, storeName, _logoBuf = null) {
  if (!qrPng || !Buffer.isBuffer(qrPng)) throw new Error('缺少收款码图片')

  const bg = await sharp({
    create: { width: W, height: H, channels: 3, background: GREEN }
  })
    .png()
    .toBuffer()

  const card = await roundedCard(CARD.width, CARD.height, CARD.radius)
  const qrResized = await sharp(qrPng)
    .resize(QR.size, QR.size, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer()
  const nameRow = await nameRowComposite(storeName)
  const title = await titleBanner()
  const wave = await bottomWave()
  const foot = await footBrand()

  const titleMeta = await sharp(title).metadata()
  const titleLeft = Math.max(0, Math.round((W - (titleMeta.width || W)) / 2))
  const titleTop = 56

  return sharp(bg)
    .composite([
      { input: wave, left: 0, top: H - 280 },
      { input: card, left: CARD.left, top: CARD.top },
      { input: title, left: titleLeft, top: titleTop },
      { input: qrResized, left: QR.left, top: QR.top },
      { input: nameRow, left: NAME.left, top: NAME.top },
      {
        input: foot.buf,
        left: Math.round((W - foot.width) / 2),
        top: H - 118
      }
    ])
    .png()
    .toBuffer()
}

module.exports = {
  composeWxpayPoster,
  makeSquarePayQr,
  defaultLogoBuffer,
  W,
  H,
  TEMPLATE: null,
  DEFAULT_LOGO
}
