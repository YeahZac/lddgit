/**
 * 微信开放数据解密（微信运动等）
 * @see https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/signature.html
 */
const crypto = require('crypto')

const APPID = process.env.WX_APPID || process.env.WECHAT_APPID || 'wx06a34299f6fe01e3'

function shanghaiYmd(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date instanceof Date ? date : new Date(date))
  const y = parts.find((p) => p.type === 'year').value
  const m = parts.find((p) => p.type === 'month').value
  const d = parts.find((p) => p.type === 'day').value
  return `${y}-${m}-${d}`
}

function decryptOpenData(sessionKey, encryptedData, iv) {
  const key = Buffer.from(String(sessionKey || ''), 'base64')
  const data = Buffer.from(String(encryptedData || ''), 'base64')
  const ivBuf = Buffer.from(String(iv || ''), 'base64')
  if (key.length !== 16) throw new Error('session_key 无效，请重新登录后再同步')
  if (!data.length || ivBuf.length !== 16) throw new Error('步数数据无效，请重试')
  const decipher = crypto.createDecipheriv('aes-128-cbc', key, ivBuf)
  decipher.setAutoPadding(true)
  const decoded = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  const json = JSON.parse(decoded)
  if (!json || typeof json !== 'object') throw new Error('步数解密失败')
  const wmAppId = json.watermark && json.watermark.appid
  if (wmAppId && String(wmAppId) !== String(APPID)) {
    throw new Error('步数数据校验失败（appid 不匹配），请确认云托管 WX_APPID')
  }
  return json
}

/**
 * 取东八区「今日」步数；0 步合法。未命中今日则回退列表末项（官方通常末项为当天）。
 */
function todayStepFromWeRun(payload) {
  const list = (payload && (payload.stepInfoList || payload.stepInfo)) || []
  if (!Array.isArray(list) || !list.length) return 0
  const today = shanghaiYmd()
  let matched = null
  let matchedTs = -1
  list.forEach((row) => {
    const ts = Number(row.timestamp || row.time || 0)
    const ms = ts > 1e12 ? ts : ts * 1000
    const day = shanghaiYmd(new Date(ms))
    const n = Math.max(0, Math.round(Number(row.step != null ? row.step : row.steps) || 0))
    if (day === today && ms >= matchedTs) {
      matchedTs = ms
      matched = n
    }
  })
  if (matched != null) return matched
  const last = list[list.length - 1] || {}
  return Math.max(0, Math.round(Number(last.step != null ? last.step : last.steps) || 0))
}

module.exports = {
  decryptOpenData,
  todayStepFromWeRun,
  shanghaiYmd
}
