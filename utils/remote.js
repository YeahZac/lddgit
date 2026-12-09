const config = require('./config')

function enabled() {
  return !!(config.env && config.service)
}

function request(path, method, data) {
  return new Promise((resolve, reject) => {
    wx.cloud.callContainer({
      config: { env: config.env },
      path,
      method: method || 'GET',
      data: data || {},
      header: {
        'X-WX-SERVICE': config.service,
        'content-type': 'application/json'
      },
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 500) {
          reject(new Error(body.message || '服务暂时不可用'))
          return
        }
        resolve(body)
      },
      fail(err) {
        reject(err)
      }
    })
  })
}

module.exports = { enabled, request }
