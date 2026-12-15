/**
 * 按微信支付官方门店收款码海报合成（参考图：绿底白卡 + 店名 +「经营」+ 底栏）。
 * 优先叠在官方参考底图上；无底图时纯 SVG 绘制。店名 = 后台商户名称。
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')

const W = 828
const H = 1124
const GREEN = '#07C160'
const REF = path.join(__dirname, 'public/admin/assets/haichuan-wxpay-qr.jpg')
const TEMPLATE = path.join(__dirname, 'public/admin/assets/wxpay-poster-template.png')

/** 参考图 haichuan-wxpay-qr.jpg（828×1124）上的码区与店名行 */
const QR = { left: 176, top: 248, size: 476 }
/** 仅覆盖原店名+经营标，避免大白条破坏波形 */
const NAME = { left: 140, top: 732, width: 548, height: 64 }

function escapeXml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function truncateName(name, max = 14) {
  const s = String(name || '店铺收款').trim() || '店铺收款'
  if ([...s].length <= max) return s
  return `${[...s].slice(0, max - 1).join('')}…`
}

function resolveFontFamily() {
  const candidates = [
    path.join(__dirname, 'assets/fonts/NotoSansSC-Bold.otf'),
    path.join(__dirname, 'assets/fonts/wqy-microhei.ttc'),
    '/System/Library/Fonts/Hiragino Sans GB.ttc',
    '/System/Library/Fonts/STHeiti Medium.ttc',
    '/usr/share/fonts/truetype/wqy/wqy-microhei.ttc',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
    '/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc'
  ]
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const href = `file://${file.replace(/ /g, '%20')}`
      return {
        family: 'LeduoPosterCJK',
        faceCss: `@font-face{font-family:'LeduoPosterCJK';src:url('${href}');}`,
        file
      }
    }
  }
  return {
    family: 'Hiragino Sans GB, STHeiti, WenQuanYi Micro Hei, Noto Sans CJK SC, Microsoft YaHei, sans-serif',
    faceCss: '',
    file: ''
  }
}

function nameRowSvg(storeName) {
  const font = resolveFontFamily()
  const title = truncateName(storeName)
  const len = [...title].length
  const fontSize = len <= 4 ? 44 : len <= 8 ? 38 : len <= 12 ? 32 : 28
  const textW = len * fontSize * 0.92
  const gap = 14
  const badgeW = 72
  const badgeH = 34
  const groupW = textW + gap + badgeW
  const startX = Math.max(8, (NAME.width - groupW) / 2)
  const midY = NAME.height / 2
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg width="${NAME.width}" height="${NAME.height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <style type="text/css"><![CDATA[
      ${font.faceCss}
      .cjk { font-family: ${font.family}; }
    ]]></style>
  </defs>
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text x="${startX + textW / 2}" y="${midY}" text-anchor="middle" dominant-baseline="middle" class="cjk"
    font-size="${fontSize}" font-weight="600" fill="#1a1a1a">${escapeXml(title)}</text>
  <rect x="${startX + textW + gap}" y="${midY - badgeH / 2}" width="${badgeW}" height="${badgeH}"
    rx="8" ry="8" fill="#07C160"/>
  <text x="${startX + textW + gap + badgeW / 2}" y="${midY}" text-anchor="middle" dominant-baseline="middle" class="cjk"
    font-size="22" font-weight="600" fill="#ffffff">经营</text>
</svg>`)
}

function fullPosterSvg(storeName) {
  const font = resolveFontFamily()
  const title = truncateName(storeName)
  const len = [...title].length
  const nameSize = len <= 4 ? 44 : len <= 8 ? 38 : 32
  const badgeW = 72
  const badgeH = 34
  const gap = 12
  const textW = len * nameSize * 0.92
  const rowW = textW + gap + badgeW
  const rowX = (W - rowW) / 2
  const card = { left: 78, top: 168, width: 672, height: 760, radius: 28 }
  const nameY = card.top + card.height - 78
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <style type="text/css"><![CDATA[
      ${font.faceCss}
      .cjk { font-family: ${font.family}; }
    ]]></style>
  </defs>
  <rect width="${W}" height="${H}" fill="${GREEN}"/>
  <text x="${W / 2}" y="96" text-anchor="middle" class="cjk"
    font-size="36" font-weight="600" fill="#ffffff">推荐使用微信支付</text>
  <rect x="${card.left}" y="${card.top}" width="${card.width}" height="${card.height}"
    rx="${card.radius}" ry="${card.radius}" fill="#ffffff"/>
  <text x="${rowX + textW / 2}" y="${nameY}" text-anchor="middle" dominant-baseline="middle" class="cjk"
    font-size="${nameSize}" font-weight="600" fill="#1a1a1a">${escapeXml(title)}</text>
  <rect x="${rowX + textW + gap}" y="${nameY - badgeH / 2}" width="${badgeW}" height="${badgeH}"
    rx="8" ry="8" fill="#07C160"/>
  <text x="${rowX + textW + gap + badgeW / 2}" y="${nameY}" text-anchor="middle" dominant-baseline="middle" class="cjk"
    font-size="22" font-weight="600" fill="#ffffff">经营</text>
  <path d="M0 ${H - 168} C ${W * 0.25} ${H - 210}, ${W * 0.55} ${H - 120}, ${W} ${H - 168} L ${W} ${H} L 0 ${H} Z" fill="#ffffff"/>
  <circle cx="${W / 2 - 90}" cy="${H - 90}" r="28" fill="#07C160"/>
  <path d="M ${W / 2 - 102} ${H - 90} l8 8 16-18" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="${W / 2 - 90 + 44}" y="${H - 78}" class="cjk" font-size="40" font-weight="700" fill="#111">微信支付</text>
</svg>`)
}

/**
 * @param {Buffer} qrPng 小程序码 PNG
 * @param {string} storeName 后台商户名称
 * @returns {Promise<Buffer>}
 */
async function composeWxpayPoster(qrPng, storeName) {
  if (!qrPng || !Buffer.isBuffer(qrPng)) {
    throw new Error('缺少收款码图片')
  }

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

  const nameSvg = nameRowSvg(storeName)

  // 优先：官方参考底图（版式最接近图2）
  const basePath = fs.existsSync(REF) ? REF : fs.existsSync(TEMPLATE) ? TEMPLATE : ''
  if (basePath) {
    const base = await sharp(basePath)
      .resize(W, H, { fit: 'fill' })
      .png()
      .toBuffer()
    return sharp(base)
      .composite([
        { input: matte, left: QR.left - pad, top: QR.top - pad },
        { input: qrResized, left: QR.left, top: QR.top },
        { input: nameSvg, left: NAME.left, top: NAME.top }
      ])
      .png()
      .toBuffer()
  }

  // 兜底：纯绘
  const drawn = await sharp(fullPosterSvg(storeName)).png().toBuffer()
  const qrLeft = Math.round((W - QR.size) / 2)
  const qrTop = 224
  return sharp(drawn)
    .composite([
      { input: matte, left: qrLeft - pad, top: qrTop - pad },
      { input: qrResized, left: qrLeft, top: qrTop }
    ])
    .png()
    .toBuffer()
}

module.exports = {
  composeWxpayPoster,
  W,
  H,
  TEMPLATE: REF,
  resolveFontFamily
}
