/**
 * 微信支付门店收款码海报（1:1 对齐官方样张）：
 * 以真实海报底图为底板（绿底弧面 + 白卡轮廓 +「推荐使用微信支付」+ 底栏微信支付），
 * 仅替换：二维码内容、中心 LOGO、店铺名称 +「经营」标。
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')
const QRCode = require('qrcode')

const W = 828
const H = 1124
const GREEN = '#07C160'
const ASSETS = path.join(__dirname, 'public/admin/assets')
const BASE = path.join(ASSETS, 'wxpay-poster-base.png')
const BADGE = path.join(ASSETS, 'badge-jingying.png')
const DEFAULT_LOGO = path.join(ASSETS, 'merchant-logo-default.png')
const TITLE_BAR = path.join(ASSETS, 'poster-title-wxpay.png')
const FOOT_TEXT = path.join(ASSETS, 'poster-foot-wxpay-text.png')

/** 相对 828×1124 官方样张测得的槽位（对齐真实收款海报） */
const QR = { left: 194, top: 256, size: 440 }
const NAME = { left: 110, top: 728, width: 608, height: 78 }
const LOGO_SIZE = 88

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

async function renderNamePng(storeName) {
  const title = truncateName(storeName)
  const len = [...title].length
  const pt = len <= 3 ? 38 : len <= 6 ? 34 : len <= 9 ? 30 : 26
  const size = Math.round(pt * 1024)
  const textBuf = await sharp({
    text: {
      text: `<span foreground="#1A1A1A" size="${size}" weight="bold">${escapePango(title)}</span>`,
      width: Math.max(120, NAME.width - 150),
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

async function ensureJingyingBadge() {
  if (fs.existsSync(BADGE)) {
    return sharp(BADGE).resize({ height: 38 }).png().toBuffer()
  }
  const label = await sharp({
    text: {
      text: '<span foreground="#ffffff" size="22528" weight="bold">经营</span>',
      width: 90,
      height: 36,
      rgba: true,
      align: 'centre'
    }
  })
    .png()
    .toBuffer()
  const lm = await sharp(label).metadata()
  const bw = Math.max(72, (lm.width || 48) + 28)
  const bh = 38
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${bw}" height="${bh}">
      <rect x="0" y="0" width="${bw}" height="${bh}" rx="8" ry="8" fill="#07C160"/>
    </svg>`
  )
  return sharp(bg)
    .composite([
      {
        input: label,
        left: Math.round((bw - (lm.width || 40)) / 2),
        top: Math.round((bh - (lm.height || 28)) / 2)
      }
    ])
    .png()
    .toBuffer()
}

async function nameRowComposite(storeName) {
  const { buf: nameBuf, width: nameW, height: nameH } = await renderNamePng(storeName)
  const badgeBuf = await ensureJingyingBadge()
  const badgeMeta = await sharp(badgeBuf).metadata()
  const badgeW = badgeMeta.width || 72
  const badgeH = badgeMeta.height || 38
  const gap = 12
  const groupW = nameW + gap + badgeW
  const startX = Math.max(0, Math.round((NAME.width - groupW) / 2))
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

async function loadBaseTemplate() {
  if (fs.existsSync(BASE)) {
    return sharp(BASE).resize(W, H, { fit: 'fill' }).png().toBuffer()
  }
  // 无底图时回退纯绘（比例对齐官方样张）
  const bg = await sharp({
    create: { width: W, height: H, channels: 3, background: GREEN }
  })
    .png()
    .toBuffer()
  const card = await roundedCard(672, 760, 28)
  const wave = await bottomWave()
  const title = await titleBanner()
  const foot = await footBrand()
  const titleMeta = await sharp(title).metadata()
  return sharp(bg)
    .composite([
      { input: wave, left: 0, top: H - 280 },
      { input: card, left: 78, top: 168 },
      {
        input: title,
        left: Math.max(0, Math.round((W - (titleMeta.width || W)) / 2)),
        top: 56
      },
      {
        input: foot.buf,
        left: Math.round((W - foot.width) / 2),
        top: H - 118
      }
    ])
    .png()
    .toBuffer()
}

/**
 * @param {Buffer} qrPng 方形码 PNG（已含中心 LOGO）
 * @param {string} storeName 后台商户名称
 */
async function composeWxpayPoster(qrPng, storeName, _logoBuf = null) {
  if (!qrPng || !Buffer.isBuffer(qrPng)) throw new Error('缺少收款码图片')

  const base = await loadBaseTemplate()
  const qrResized = await sharp(qrPng)
    .resize(QR.size, QR.size, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer()
  const nameRow = await nameRowComposite(storeName)

  // 白底垫在二维码下方，避免底图残留干扰
  const qrMat = await sharp({
    create: {
      width: QR.size + 16,
      height: QR.size + 16,
      channels: 3,
      background: '#ffffff'
    }
  })
    .png()
    .toBuffer()

  return sharp(base)
    .composite([
      { input: qrMat, left: QR.left - 8, top: QR.top - 8 },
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
  W,
  H,
  TEMPLATE: BASE,
  DEFAULT_LOGO
}
