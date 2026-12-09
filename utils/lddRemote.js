const config = require('./config')
const catalog = require('./catalog')

function request(path, method, data) {
  return new Promise((resolve) => {
    wx.request({
      url: `${config.adminBase}${path}`,
      method: method || 'GET',
      data: data || {},
      timeout: 8000,
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) resolve(body.data)
        else resolve(null)
      },
      fail() {
        resolve(null)
      }
    })
  })
}

async function pull() {
  const data = await request('/api/catalog', 'GET')
  if (data) catalog.applyRemote(data)
  return data
}

async function draw(clientId, actionId) {
  const data = await request('/api/lottery/draw', 'POST', { clientId, actionId })
  return data
}

module.exports = { pull, draw }
