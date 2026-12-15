/**
 * 小程序内扫码：识别档口付款小程序码 / scene，跳转收款页。
 */

function parseStallMchidFromQuery(query) {
  const q = query || {}
  if (q.m) return String(q.m)
  if (q.mchid) return String(q.mchid)
  const scene = decodeURIComponent(String(q.scene || ''))
  if (!scene) return ''
  if (scene.indexOf('m=') === 0) return scene.slice(2).split('&')[0]
  const parts = {}
  scene.split('&').forEach((pair) => {
    const i = pair.indexOf('=')
    if (i > 0) parts[pair.slice(0, i)] = pair.slice(i + 1)
  })
  return parts.m || parts.mchid || ''
}

function parseQueryFromPath(path) {
  const raw = String(path || '')
  const qIndex = raw.indexOf('?')
  if (qIndex < 0) return { page: raw.replace(/^\//, ''), query: {} }
  const page = raw.slice(0, qIndex).replace(/^\//, '')
  const search = raw.slice(qIndex + 1)
  const query = {}
  search.split('&').forEach((pair) => {
    const i = pair.indexOf('=')
    if (i > 0) query[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1))
  })
  return { page, query }
}

function stallPayUrlFromScan(res) {
  const scan = res || {}
  if (scan.path) {
    const { page, query } = parseQueryFromPath(scan.path)
    if (page.indexOf('stall-pay') >= 0) {
      const mchid = parseStallMchidFromQuery(query)
      if (mchid) return `/pages/stall-pay/stall-pay?m=${encodeURIComponent(mchid)}`
      const scene = query.scene ? `scene=${encodeURIComponent(query.scene)}` : ''
      return scene ? `/pages/stall-pay/stall-pay?${scene}` : '/pages/stall-pay/stall-pay'
    }
  }
  const result = String(scan.result || '')
  const mMatch = result.match(/(?:^|[?&]|scene=)m[=:](\d{8,20})/)
  if (mMatch) return `/pages/stall-pay/stall-pay?m=${encodeURIComponent(mMatch[1])}`
  const onlyDigits = result.match(/^(\d{8,20})$/)
  if (onlyDigits) return `/pages/stall-pay/stall-pay?m=${encodeURIComponent(onlyDigits[1])}`
  return ''
}

function scanStallPay() {
  return new Promise((resolve, reject) => {
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ['qrCode'],
      success: (res) => {
        const url = stallPayUrlFromScan(res)
        if (!url) {
          reject(new Error('未识别到档口付款码，请扫描乐多多档口收款码'))
          return
        }
        wx.navigateTo({
          url,
          success: () => resolve(url),
          fail: (err) => reject(err || new Error('打开收款页失败'))
        })
      },
      fail: (err) => {
        const msg = (err && (err.errMsg || err.message)) || '扫码取消'
        if (/cancel/i.test(msg)) reject(new Error('已取消扫码'))
        else reject(new Error(msg))
      }
    })
  })
}

module.exports = {
  parseStallMchidFromQuery,
  stallPayUrlFromScan,
  scanStallPay
}
