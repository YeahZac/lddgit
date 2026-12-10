/**
 * 微信支付营销辅助：发券插件 V2 签名、环境探测、支付通知字段抽取。
 * 规则真值在微信侧；本模块只签名与解析，不做额度判定。
 */
const crypto = require('crypto')

function env(name, fallback = '') {
  const v = String(process.env[name] || '').trim()
  return v || fallback
}

function status() {
  const mchId = env('WX_PAY_MCH_ID') || env('WX_MCH_ID')
  const apiV2Key = env('WX_PAY_APIV2_KEY') || env('WX_APIV2_KEY')
  const apiV3Key = env('WX_PAY_APIV3_KEY') || env('WX_APIV3_KEY')
  const notifyToken = env('WX_PAY_NOTIFY_TOKEN') || ''
  return {
    mchId,
    hasApiV2Key: !!apiV2Key,
    hasApiV3Key: !!apiV3Key,
    createCouponMerchant: env('WX_PAY_CREATE_MCH_ID') || mchId,
    sendCouponMerchant: env('WX_PAY_SEND_MCH_ID') || mchId,
    pluginReady: !!(mchId && apiV2Key),
    notifyConfigured: !!notifyToken || !!apiV3Key,
    hint: !mchId
      ? '缺少 WX_PAY_MCH_ID（发券商户号）'
      : !apiV2Key
        ? '缺少 WX_PAY_APIV2_KEY（发券插件 HMAC-SHA256 用）'
        : '发券插件签名可用'
  }
}

function apiV2Key() {
  return env('WX_PAY_APIV2_KEY') || env('WX_APIV2_KEY')
}

function sendCouponMerchant() {
  return env('WX_PAY_SEND_MCH_ID') || env('WX_PAY_MCH_ID') || env('WX_MCH_ID')
}

function createCouponMerchant() {
  return env('WX_PAY_CREATE_MCH_ID') || sendCouponMerchant()
}

/** 字典序拼接 + HMAC-SHA256，对齐发券插件 V2 签名 */
function signSendCouponParams(params) {
  const key = apiV2Key()
  const mch = sendCouponMerchant()
  if (!key || !mch) {
    const err = new Error('未配置发券商户号或 APIv2 密钥，无法签名')
    err.status = 503
    throw err
  }
  const bag = { send_coupon_merchant: mch }
  ;(params || []).forEach((item, index) => {
    bag[`stock_id${index}`] = String(item.stock_id || '')
    bag[`out_request_no${index}`] = String(item.out_request_no || '')
    if (item.create_coupon_merchant) {
      bag[`create_coupon_merchant${index}`] = String(item.create_coupon_merchant)
    }
    if (item.coupon_code) bag[`coupon_code${index}`] = String(item.coupon_code)
  })
  const pairs = Object.keys(bag)
    .filter((k) => bag[k] !== undefined && bag[k] !== '')
    .sort()
    .map((k) => `${k}=${bag[k]}`)
  const raw = `${pairs.join('&')}&key=${key}`
  const sign = crypto.createHmac('sha256', key).update(raw, 'utf8').digest('hex').toUpperCase()
  return { sign, send_coupon_merchant: mch, rawForDebug: process.env.WX_PAY_DEBUG === '1' ? raw : undefined }
}

function yuanToFen(n) {
  const x = Number(n)
  if (!Number.isFinite(x)) return 0
  return Math.round(x * 100)
}

function fenToYuan(n) {
  return (Number(n) || 0) / 100
}

/**
 * 从支付成功通知里抽 promotion_detail（代金券核销）。
 * 服务商场景注意 sub_mchid；补贴口径用 other_contribute。
 */
function extractCouponRedeems(notifyBody) {
  const body = notifyBody && typeof notifyBody === 'object' ? notifyBody : {}
  const resource = body.resource || body
  const transactionId = String(resource.transaction_id || body.transaction_id || '')
  const openid = String(
    (resource.payer && resource.payer.openid) ||
      resource.openid ||
      body.openid ||
      ''
  )
  const subMchid = String(resource.sub_mchid || body.sub_mchid || '')
  const total = Number(
    (resource.amount && resource.amount.total) || resource.total_fee || body.total_fee || 0
  )
  const payerTotal = Number(
    (resource.amount && resource.amount.payer_total) || resource.payer_total || 0
  )
  const promotions = []
    .concat(resource.promotion_detail || [])
    .concat(body.promotion_detail || [])
    .filter(Boolean)

  const out = []
  for (const item of promotions) {
    const type = String(item.type || item.promotion_type || '').toUpperCase()
    if (type && type !== 'COUPON' && type !== 'DISCOUNT') continue
    const couponId = String(item.coupon_id || item.promotion_id || item.stock_id || '')
    if (!couponId) continue
    const stockId = String(item.activity_id || item.stock_id || item.wxpay_activity_id || '')
    out.push({
      couponId,
      transactionId,
      openid,
      subMchid,
      stockId,
      orderAmount: total,
      discountAmount: Number(item.amount || 0),
      otherContribute: Number(item.other_contribute != null ? item.other_contribute : item.amount || 0),
      wxpayContribute: Number(item.wxpay_contribute || 0),
      merchantContribute: Number(item.merchant_contribute || 0),
      payerTotal: payerTotal || Math.max(0, total - Number(item.amount || 0)),
      raw: item
    })
  }
  return out
}

module.exports = {
  status,
  signSendCouponParams,
  sendCouponMerchant,
  createCouponMerchant,
  extractCouponRedeems,
  yuanToFen,
  fenToYuan,
  env
}
