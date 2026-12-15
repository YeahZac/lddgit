/**
 * 按微信支付门店收款码海报样式合成：绿底 + 白卡 + 收款码 + 店名 +「经营」标。
 */
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')

const TEMPLATE = path.join(__dirname, 'public/admin/assets/wxpay-poster-template.png')
const W = 1050
const H = 1404

/** 模板上二维码区域（基于 1050×1404） */
const QR = { left: 215, top: 300, size: 620 }
/** 大面积白底盖住模板原店名/经营标，再居中重绘 */
const NAME = { left: 90, top: 940, width: 870, height: 150 }

function escapeXml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function truncateName(name, max = 12) {
  const s = String(name || '店铺收款').trim() || '店铺收款'
  if ([...s].length <= max) return s
  return `${[...s].slice(0, max - 1).join('')}…`
}

function nameRowSvg(storeName) {
  const title = truncateName(storeName)
  const len = [...title].length
  const fontSize = len <= 6 ? 48 : len <= 9 ? 42 : 36
  const approxTextWidth = len * fontSize * 0.95
  const gap = 14
  const badgeW = 86
  const badgeH = 40
  const groupW = approxTextWidth + gap + badgeW
  const startX = Math.max(20, (NAME.width - groupW) / 2)
  const textX = startX + approxTextWidth / 2
  const badgeX = startX + approxTextWidth + gap
  const midY = NAME.height / 2
  return Buffer.from(
    `<svg width="${NAME.width}" height="${NAME.height}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text x="${textX}" y="${midY}" text-anchor="middle" dominant-baseline="middle"
    font-family="PingFang SC, Hiragino Sans GB, Noto Sans CJK SC, Microsoft YaHei, sans-serif"
    font-size="${fontSize}" font-weight="600" fill="#222222">${escapeXml(title)}</text>
  <rect x="${badgeX}" y="${midY - badgeH / 2}" width="${badgeW}" height="${badgeH}" rx="8" ry="8" fill="#09BB07"/>
  <text x="${badgeX + badgeW / 2}" y="${midY}" text-anchor="middle" dominant-baseline="middle"
    font-family="PingFang SC, Hiragino Sans GB, Noto Sans CJK SC, Microsoft YaHei, sans-serif"
    font-size="24" font-weight="600" fill="#ffffff">经营</text>
</svg>`
  )
}

/**
 * @param {Buffer} qrPng 小程序收款码 PNG
 * @param {string} storeName 店铺展示名
 * @returns {Promise<Buffer>}
 */
async function composeWxpayPoster(qrPng, storeName) {
  if (!qrPng || !Buffer.isBuffer(qrPng)) {
    throw new Error('缺少收款码图片')
  }
  if (!fs.existsSync(TEMPLATE)) {
    throw new Error('缺少海报模板 wxpay-poster-template.png')
  }

  const qrResized = await sharp(qrPng)
    .resize(QR.size, QR.size, { fit: 'fill' })
    .png()
    .toBuffer()

  // 白底垫在码下方，盖住模板原码（含中心图）
  const qrMatte = await sharp({
    create: {
      width: QR.size + 16,
      height: QR.size + 16,
      channels: 3,
      background: '#ffffff'
    }
  })
    .png()
    .toBuffer()

  const nameSvg = nameRowSvg(storeName)

  return sharp(TEMPLATE)
    .composite([
      { input: qrMatte, left: QR.left - 8, top: QR.top - 8 },
      { input: qrResized, left: QR.left, top: QR.top },
      { input: nameSvg, left: NAME.left, top: NAME.top }
    ])
    .png()
    .toBuffer()
}

module.exports = {
  composeWxpayPoster,
  TEMPLATE,
  W,
  H
}
