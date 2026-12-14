module.exports = {
  // 云托管环境 ID。填了走 callContainer；不填则走 adminBase HTTPS
  env: '',
  // 必须与云托管服务名一致（当前是 ldd，不是 ledou）
  service: 'ldd',
  adminBase: 'https://ldd.linyio.com',
  /**
   * 临时：隐私指引审核中无法 getPhoneNumber 时，允许 wx.login 快捷登录跑通流程。
   * 隐私通过并上线手机号登录后，请改回 false，并在云托管设 ALLOW_DEV_LOGIN=0。
   */
  devLoginBypass: true
}
