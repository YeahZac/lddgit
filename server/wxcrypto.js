/**
 * 微信开放数据解密（微信运动 / 旧版手机号等）
 */
const crypto = require('crypto')

function decryptOpenData(sessionKey, encryptedData, iv) {
  const key = Buffer.from(String(sessionKey || ''), 'base64')
  const data = Buffer.from(String(encryptedData || ''), 'base64')
  const ivBuf = Buffer.from(String(iv || ''), 'base64')
  if (key.length !== 16) throw new Error('session_key 无效，请重新登录后再同步')
  if (!data.length || ivBuf.length !== 16) throw new Error('步数数据无效，请重试')
  const decipher = crypto.createDecipheriv('aes-128-cbc', key, ivBuf)
  decipher.setAutoPadding(true)
  let decoded = decipher.update(data, undefined, 'utf8')
  decoded += decipher.final('utf8')
  const json = JSON.parse(decoded)
  if (!json || typeof json !== 'object') throw new Error('步数解密失败')
  return json
}

function todayStepFromWeRun(payload) {
  const list = (payload && payload.stepInfoList) || []
  if (!Array.isArray(list) || !list.length) return 0
  const last = list[list.length - 1]
  return Math.max(0, Math.round(Number(last && last.step) || 0))
}

module.exports = {
  decryptOpenData,
  todayStepFromWeRun
}
