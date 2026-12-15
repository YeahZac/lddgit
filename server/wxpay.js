/**
 * 直连普通商户：制券 + Native 扫码支付。
 * 制券方/收款方默认 1118007658。市场经营户登记号只是代金券「可用商户」，不是子商户。
 */
const crypto = require('crypto')
const fs = require('fs')
const https = require('https')

/** 已坐实的制券方：登录账号即商户号。环境变量可覆盖，不要再配另一个 mchid。 */
const MAKER_MCH_ID = '1118007658'

function env(name, fallback = '') {
  const v = String(process.env[name] || '').trim()
  return v || fallback
}

function makerMchId() {
  return env('WX_PAY_MCH_ID') || env('WX_MCH_ID') || MAKER_MCH_ID
}

function privateKeyPem() {
  const inline = env('WX_PAY_PRIVATE_KEY')
  if (inline) return inline.replace(/\\n/g, '\n')
  const file = env('WX_PAY_PRIVATE_KEY_PATH')
  if (!file) return ''
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (_) {
    return ''
  }
}

function certSerial() {
  return env('WX_PAY_CERT_SERIAL')
}

function status() {
  const mchId = makerMchId()
  const apiV2Key = env('WX_PAY_APIV2_KEY') || env('WX_APIV2_KEY')
  const apiV3Key = env('WX_PAY_APIV3_KEY') || env('WX_APIV3_KEY')
  const appId = env('WX_APPID') || env('WECHAT_APPID') || 'wx06a34299f6fe01e3'
  const hasCert = !!(certSerial() && privateKeyPem())
  return {
    mchId,
    makerMchId: MAKER_MCH_ID,
    appId,
    direct: true,
    hasApiV2Key: !!apiV2Key,
    hasApiV3Key: !!apiV3Key,
    hasCert,
    apiReady: !!(mchId && hasCert),
    createCouponMerchant: env('WX_PAY_CREATE_MCH_ID') || mchId,
    sendCouponMerchant: env('WX_PAY_SEND_MCH_ID') || mchId,
    pluginReady: !!(mchId && apiV2Key),
    notifyConfigured: !!apiV3Key,
    hint: !hasCert
      ? '代调微信还缺商户 API 证书：WX_PAY_CERT_SERIAL、WX_PAY_PRIVATE_KEY'
      : !apiV2Key
        ? '缺少 WX_PAY_APIV2_KEY（发券插件签名）'
        : !apiV3Key
          ? '可建批次；核销回调解密还缺 WX_PAY_APIV3_KEY'
          : '可在后台建批次、激活并设置核销回调'
  }
}

function apiV2Key() {
  return env('WX_PAY_APIV2_KEY') || env('WX_APIV2_KEY')
}

function sendCouponMerchant() {
  return env('WX_PAY_SEND_MCH_ID') || makerMchId()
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

/** 营销事件 resource.ciphertext（AEAD_AES_256_GCM，APIv3 密钥） */
function decryptNotifyResource(body) {
  const resource = body && body.resource
  if (!resource || !resource.ciphertext) return null
  const key = env('WX_PAY_APIV3_KEY') || env('WX_APIV3_KEY')
  if (!key) {
    const err = new Error('核销回调已加密，请配置 WX_PAY_APIV3_KEY')
    err.status = 503
    throw err
  }
  const buf = Buffer.from(String(resource.ciphertext), 'base64')
  const authTag = buf.subarray(buf.length - 16)
  const data = buf.subarray(0, buf.length - 16)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, String(resource.nonce || ''))
  const aad = resource.associated_data
  if (aad) decipher.setAAD(Buffer.from(String(aad)))
  decipher.setAuthTag(authTag)
  const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  return JSON.parse(plain)
}

/**
 * 营销事件 COUPON.USE。出资方为制券方时，面额记入 other_contribute。
 * consume_mchid 是扫码核销的市场经营商户号，不是子商户。
 */
function fromMarketingUse(resource) {
  const consume = resource.consume_information || {}
  const normal = resource.normal_coupon_information || {}
  const amount = Number(normal.coupon_amount || resource.coupon_amount || consume.consume_amount || 0)
  const consumeMchid = String(consume.consume_mchid || resource.consume_mchid || '')
  const maker = String(resource.stock_creator_mchid || makerMchId())
  const fundedByMaker = !consumeMchid || consumeMchid !== maker
  const when = Date.parse(consume.consume_time || resource.create_time || '')
  return {
    couponId: String(resource.coupon_id || ''),
    transactionId: String(consume.transaction_id || resource.transaction_id || ''),
    openid: String(
      resource.openid ||
        consume.openid ||
        (resource.payer && resource.payer.openid) ||
        ''
    ),
    subMchid: consumeMchid,
    stockId: String(resource.stock_id || ''),
    orderAmount: Number(consume.consume_amount || 0),
    discountAmount: amount,
    otherContribute: fundedByMaker ? amount : 0,
    wxpayContribute: 0,
    merchantContribute: fundedByMaker ? 0 : amount,
    payerTotal: 0,
    redeemTime: Number.isFinite(when) ? when : Date.now(),
    raw: resource
  }
}

/**
 * 核销明细。优先解析营销事件推送（COUPON.USE），其次兼容支付通知里的 promotion_detail。
 * 补贴口径用 other_contribute（出资方 = 其他商户 / 制券方）。
 */
function extractCouponRedeems(notifyBody) {
  const body = notifyBody && typeof notifyBody === 'object' ? notifyBody : {}
  let resource = body
  if (body.resource && body.resource.ciphertext) {
    resource = decryptNotifyResource(body) || {}
  } else if (body.resource && typeof body.resource === 'object') {
    resource = body.resource
  }
  const eventType = String(body.event_type || resource.event_type || '').toUpperCase()
  const isMarketingUse =
    eventType === 'COUPON.USE' ||
    !!resource.consume_information ||
    (resource.status === 'USED' && resource.coupon_id && resource.stock_id)
  if (isMarketingUse) {
    const row = fromMarketingUse(resource)
    return row.couponId ? [row] : []
  }

  const transactionId = String(resource.transaction_id || body.transaction_id || '')
  const openid = String(
    (resource.payer && resource.payer.openid) ||
      resource.openid ||
      body.openid ||
      ''
  )
  const consumeMchid = String(
    resource.mchid ||
      body.mchid ||
      resource.sub_mchid ||
      body.sub_mchid ||
      ''
  )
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
    const discount = Number(item.amount || 0)
    const other = item.other_contribute != null ? Number(item.other_contribute) : discount
    out.push({
      couponId,
      transactionId,
      openid,
      subMchid: consumeMchid,
      stockId,
      orderAmount: total,
      discountAmount: discount,
      otherContribute: other,
      wxpayContribute: Number(item.wxpay_contribute || 0),
      merchantContribute: Number(item.merchant_contribute || 0),
      payerTotal: payerTotal || Math.max(0, total - discount),
      raw: item
    })
  }
  return out
}

/** APIv3 商户证书签名。urlPath 含 query，不含域名。 */
function apiV3(method, urlPath, body) {
  const mchid = makerMchId()
  const serial = certSerial()
  const pem = privateKeyPem()
  if (!mchid || !serial || !pem) {
    const err = new Error('缺少商户 API 证书：WX_PAY_CERT_SERIAL 与 WX_PAY_PRIVATE_KEY')
    err.status = 503
    throw err
  }
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const nonce = crypto.randomBytes(16).toString('hex')
  const payload = body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body)
  const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${payload}\n`
  const signature = crypto.createSign('RSA-SHA256').update(message).sign(pem, 'base64')
  const authorization =
    `WECHATPAY2-SHA256-RSA2048 mchid="${mchid}",nonce_str="${nonce}",timestamp="${timestamp}",serial_no="${serial}",signature="${signature}"`
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.mch.weixin.qq.com',
        path: urlPath,
        method,
        headers: {
          Authorization: authorization,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'leduo-wxpay'
        }
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json = {}
          try {
            json = text ? JSON.parse(text) : {}
          } catch (_) {
            json = { message: text.slice(0, 180) }
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(json)
            return
          }
          const err = new Error(json.message || json.code || `微信接口失败 ${res.statusCode}`)
          err.status = 400
          err.detail = json
          reject(err)
        })
      }
    )
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

/**
 * 申请银行转账充值到运营账户（或基本户/手续费户）。
 * 返回财付通备付金收款信息，商户/B 端仍需网银转账；不是静默扣款。
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012585425
 */
async function applyBankTransferRecharge({ outRechargeNo, amountCent, accountType = 'OPERATION' }) {
  const outNo = String(outRechargeNo || '').replace(/[^a-zA-Z0-9]/g, '')
  const amount = Math.round(Number(amountCent) || 0)
  if (!outNo) {
    const err = new Error('缺少商户充值单号')
    err.status = 400
    throw err
  }
  if (amount < 100) {
    const err = new Error('充值金额至少 1 元')
    err.status = 400
    throw err
  }
  const type = String(accountType || 'OPERATION').toUpperCase()
  if (!['BASIC', 'OPERATION', 'FEES'].includes(type)) {
    const err = new Error('充值入账账户无效')
    err.status = 400
    throw err
  }
  return apiV3('POST', '/v3/recharge/bank-transfer-recharges/apply', {
    out_recharge_no: outNo,
    recharge_scene: 'NORMAL_BANK_TRANSFER',
    account_type: type,
    recharge_amount: { amount, currency: 'CNY' }
  })
}

/** 查询银行转账充值结果 */
async function queryBankTransferRecharge(outRechargeNo) {
  const outNo = String(outRechargeNo || '').replace(/[^a-zA-Z0-9]/g, '')
  if (!outNo) {
    const err = new Error('缺少商户充值单号')
    err.status = 400
    throw err
  }
  return apiV3(
    'GET',
    `/v3/recharge/bank-transfer-recharges/out-recharge-no/${encodeURIComponent(outNo)}`
  )
}

const PAY_NOTIFY_URL = env('WX_PAY_NOTIFY_URL') || 'https://ldd.linyio.com/api/wxpay/pay-notify'

function appId() {
  return env('WX_APPID') || env('WECHAT_APPID') || 'wx06a34299f6fe01e3'
}

function newOutTradeNo(prefix = 'LDN') {
  const rand = crypto.randomBytes(3).toString('hex')
  return `${prefix}${Date.now()}${rand}`.slice(0, 32)
}

function buildOrderBody({
  description,
  amountFen,
  outTradeNo,
  attach = '',
  notifyUrl = PAY_NOTIFY_URL,
  timeExpire,
  openid
}) {
  const total = Math.round(Number(amountFen) || 0)
  if (total < 1) {
    const err = new Error('支付金额至少 0.01 元')
    err.status = 400
    throw err
  }
  const outNo = String(outTradeNo || newOutTradeNo()).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32)
  if (!outNo) {
    const err = new Error('商户订单号无效')
    err.status = 400
    throw err
  }
  const body = {
    appid: appId(),
    mchid: makerMchId(),
    description: String(description || '乐多多收款').slice(0, 127),
    out_trade_no: outNo,
    notify_url: String(notifyUrl || PAY_NOTIFY_URL).slice(0, 255),
    amount: { total, currency: 'CNY' }
  }
  const att = String(attach || '').slice(0, 128)
  if (att) body.attach = att
  if (timeExpire) body.time_expire = String(timeExpire)
  if (openid) body.payer = { openid: String(openid) }
  return { body, outNo, total }
}

/**
 * Native 下单：定额 code_url。菜市场不定额场景请用 JSAPI + 固定小程序码。
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012791856
 */
async function createNativeOrder(opts = {}) {
  const { body, outNo, total } = buildOrderBody(opts)
  const result = await apiV3('POST', '/v3/pay/transactions/native', body)
  return {
    outTradeNo: outNo,
    codeUrl: String(result.code_url || ''),
    mchId: makerMchId(),
    appId: body.appid,
    amountFen: total,
    notifyUrl: body.notify_url,
    raw: result
  }
}

/**
 * 小程序 JSAPI 下单，返回调起支付参数。
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012791897
 */
async function createJsapiOrder(opts = {}) {
  const openid = String(opts.openid || '').trim()
  if (!openid) {
    const err = new Error('缺少用户 openid，请先登录小程序')
    err.status = 401
    throw err
  }
  const { body, outNo, total } = buildOrderBody({ ...opts, openid })
  const result = await apiV3('POST', '/v3/pay/transactions/jsapi', body)
  const prepayId = String(result.prepay_id || '')
  if (!prepayId) {
    const err = new Error('微信未返回 prepay_id，请确认已开通小程序支付')
    err.status = 400
    err.detail = result
    throw err
  }
  const pay = buildJsapiPayParams(prepayId)
  return {
    outTradeNo: outNo,
    prepayId,
    mchId: makerMchId(),
    appId: body.appid,
    amountFen: total,
    notifyUrl: body.notify_url,
    payment: pay,
    raw: result
  }
}

/** 小程序 wx.requestPayment 所需签名（APIv3 RSA） */
function buildJsapiPayParams(prepayId) {
  const pem = privateKeyPem()
  if (!pem) {
    const err = new Error('缺少商户 API 私钥，无法签名支付参数')
    err.status = 503
    throw err
  }
  const appid = appId()
  const timeStamp = String(Math.floor(Date.now() / 1000))
  const nonceStr = crypto.randomBytes(16).toString('hex')
  const pkg = `prepay_id=${prepayId}`
  const message = `${appid}\n${timeStamp}\n${nonceStr}\n${pkg}\n`
  const paySign = crypto.createSign('RSA-SHA256').update(message).sign(pem, 'base64')
  return {
    appId: appid,
    timeStamp,
    nonceStr,
    package: pkg,
    signType: 'RSA',
    paySign
  }
}

/** 支付结果通知：验签前先应答成功；业务侧可再查单。当前仅 ACK，避免微信重试。 */
function acknowledgePayNotify() {
  return { code: 'SUCCESS', message: '成功' }
}

module.exports = {
  MAKER_MCH_ID,
  PAY_NOTIFY_URL,
  status,
  signSendCouponParams,
  sendCouponMerchant,
  createCouponMerchant,
  extractCouponRedeems,
  apiV3,
  applyBankTransferRecharge,
  queryBankTransferRecharge,
  createNativeOrder,
  createJsapiOrder,
  buildJsapiPayParams,
  acknowledgePayNotify,
  newOutTradeNo,
  appId,
  yuanToFen,
  fenToYuan,
  env
}
