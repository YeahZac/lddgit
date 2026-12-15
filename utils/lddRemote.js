const catalog = require('./catalog')
const remote = require('./remote')

let lastPull = {
  ok: false,
  at: 0,
  via: '',
  message: ''
}

function status() {
  return Object.assign({}, lastPull)
}

async function pull() {
  if (!remote.enabled()) {
    lastPull = { ok: false, at: Date.now(), via: '', message: '未配置 adminBase / 云环境' }
    return null
  }
  try {
    const res = await remote.invoke('/api/catalog', 'GET')
    if (!res.ok || !res.data) {
      lastPull = {
        ok: false,
        at: Date.now(),
        via: res.via || '',
        message: res.message || '目录接口失败'
      }
      return null
    }
    catalog.applyRemote(res.data)
    lastPull = {
      ok: true,
      at: Date.now(),
      via: res.via || '',
      message: '已同步后台配置'
    }
    return res.data
  } catch (err) {
    lastPull = {
      ok: false,
      at: Date.now(),
      via: '',
      message: (err && err.message) || '拉配置失败'
    }
    return null
  }
}

async function draw(clientId, actionId) {
  try {
    const openid = remote.getOpenid ? remote.getOpenid() : ''
    const res = await remote.invoke('/api/lottery/draw', 'POST', {
      clientId,
      actionId,
      openid: openid || undefined
    })
    if (res && res.ok === false) {
      return { ok: false, msg: res.message || res.msg || '抽奖失败' }
    }
    if (!res || res.ok === false) {
      return { ok: false, msg: (res && (res.message || res.msg)) || '抽奖失败' }
    }
    // invoke 成功时 res.ok 为 true，业务体在 res.data；失败接口也可能 HTTP 400
    if (res.data && res.data.ok === false) {
      return { ok: false, msg: res.data.msg || '抽奖失败' }
    }
    return res.data || res
  } catch (err) {
    return { ok: false, msg: (err && err.message) || '抽奖失败' }
  }
}

async function lotteryRules(clientId) {
  try {
    const q = clientId ? `?clientId=${encodeURIComponent(clientId)}` : ''
    const res = await remote.invoke(`/api/lottery/rules${q}`, 'GET')
    if (!res.ok) return null
    return res.data || res
  } catch (_) {
    return null
  }
}

module.exports = { pull, draw, lotteryRules, status }
