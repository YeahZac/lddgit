/**
 * 微信支付官方门店收款码海报：绿底白卡 + 方形收款码（中心 LOGO）+ 店名 +「经营」+ 底栏。
 * 中文用 sharp/pango 栅格化，避免云端 SVG 缺字变方框。
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')
const QRCode = require('qrcode')

const W = 828
const H = 1124
const GREEN = '#07C160'
const REF = path.join(__dirname, 'public/admin/assets/haichuan-wxpay-qr.jpg')
const BADGE = path.join(__dirname, 'public/admin/assets/badge-jingying.png')
const DEFAULT_LOGO = path.join(__dirname, 'public/admin/assets/merchant-logo-default.png')
const TITLE_BAR = path.join(__dirname, 'public/admin/assets/poster-title-wxpay.png')
const FOOT_TEXT = path.join(__dirname, 'public/admin/assets/poster-foot-wxpay-text.png')

const QR = { left: 176, top: 248, size: 476 }
const NAME = { left: 140, top: 732, width: 548, height: 64 }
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
  // sharp text size is in 1024ths of a point roughly via pango markup size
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

/**
 * 生成方形收款码 PNG（可扫链接），中心叠圆形 LOGO + 绿勾角标。
 * @param {string} content QR 内容（URL Link / HTTPS）
 * @param {Buffer|null} logoBuf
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

  // 右下角绿勾（经营认证感）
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
  const { buf: nameBuf, width: nameW } = await renderNamePng(storeName)
  const badgeBuf = fs.existsSync(BADGE)
    ? await sharp(BADGE).resize({ height: 40 }).png().toBuffer()
    : await sharp({
        create: { width: 72, height: 34, channels: 3, background: '#07C160' }
      })
        .png()
        .toBuffer()
  const badgeMeta = await sharp(badgeBuf).metadata()
  const badgeW = badgeMeta.width || 72
  const gap = 14
  const groupW = nameW + gap + badgeW
  const startX = Math.max(8, Math.round((NAME.width - groupW) / 2))
  const nameY = Math.max(0, Math.round((NAME.height - (await sharp(nameBuf).metadata()).height) / 2))
  const badgeY = Math.max(0, Math.round((NAME.height - (badgeMeta.height || 40)) / 2))
  const canvas = await sharp({
    create: {
      width: NAME.width,
      height: NAME.height,
      channels: 3,
      background: '#ffffff'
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

/**
 * @param {Buffer} qrPng 方形码 PNG
 * @param {string} storeName 后台商户名称
 * @param {Buffer|null} logoBuf 可选，已叠进 qr 时可忽略
 */
async function composeWxpayPoster(qrPng, storeName, _logoBuf = null) {
  if (!qrPng || !Buffer.isBuffer(qrPng)) throw new Error('缺少收款码图片')

  const pad = 10
  const matte = await sharp({
    create: {
      width: QR.size + pad * 2,
      height: QR.size + pad * 2,
      channels: 3,
      background: '#ffffff'
    }
  })
    .png()
    .toBuffer()

  const qrResized = await sharp(qrPng)
    .resize(QR.size, QR.size, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer()

  const nameRow = await nameRowComposite(storeName)

  const basePath = fs.existsSync(REF) ? REF : ''
  if (basePath) {
    let base = await sharp(basePath).resize(W, H, { fit: 'fill' }).png().toBuffer()
    // 覆盖顶部标题条，确保中文不是模板残留
    const layers = [
      { input: matte, left: QR.left - pad, top: QR.top - pad },
      { input: qrResized, left: QR.left, top: QR.top },
      { input: nameRow, left: NAME.left, top: NAME.top }
    ]
    if (fs.existsSync(TITLE_BAR)) {
      layers.unshift({
        input: await sharp(TITLE_BAR).resize(W, 80).png().toBuffer(),
        left: 0,
        top: 48
      })
    }
    return sharp(base).composite(layers).png().toBuffer()
  }

  // 无参考图时纯绘
  const bg = await sharp({
    create: { width: W, height: H, channels: 3, background: GREEN }
  })
    .png()
    .toBuffer()
  const card = await sharp({
    create: {
      width: 672,
      height: 760,
      channels: 3,
      background: '#ffffff'
    }
  })
    .png()
    .toBuffer()
  const layers = [
    { input: card, left: 78, top: 168 },
    { input: matte, left: QR.left - pad, top: QR.top - pad },
    { input: qrResized, left: QR.left, top: QR.top },
    { input: nameRow, left: NAME.left, top: NAME.top }
  ]
  if (fs.existsSync(TITLE_BAR)) {
    layers.push({ input: await sharp(TITLE_BAR).resize(W, 80).png().toBuffer(), left: 0, top: 48 })
  }
  if (fs.existsSync(FOOT_TEXT)) {
    layers.push({
      input: await sharp(FOOT_TEXT).png().toBuffer(),
      left: Math.round(W / 2 - 40),
      top: H - 110
    })
  }
  return sharp(bg).composite(layers).png().toBuffer()
}

module.exports = {
  composeWxpayPoster,
  makeSquarePayQr,
  defaultLogoBuffer,
  W,
  H,
  TEMPLATE: REF,
  DEFAULT_LOGO
}
