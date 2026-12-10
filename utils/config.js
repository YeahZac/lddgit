module.exports = {
  // 云托管环境 ID。填了走 callContainer；不填则走 adminBase HTTPS
  env: '',
  // 必须与云托管服务名一致（当前是 ldd，不是 ledou）
  service: 'ldd',
  adminBase: 'https://ldd.linyio.com'
}
