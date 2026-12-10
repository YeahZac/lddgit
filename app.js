const config = require('./utils/config')
const store = require('./utils/store')
const remote = require('./utils/lddRemote')

App({
  onLaunch() {
    if (config.env && wx.cloud) {
      wx.cloud.init({ env: config.env, traceUser: true })
    }
    store.ready().then(() => remote.pull())
  }
})
