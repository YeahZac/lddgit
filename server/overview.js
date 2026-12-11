/**
 * 后台概览：只返回库里真实可统计的数字，不做估算。
 */
const db = require('./db')

async function q(sql, params = []) {
  return db.withConnection(async (conn) => {
    const [rows] = await conn.query(sql, params)
    return rows
  })
}

function dayStartMs() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date())
  const map = {}
  parts.forEach((p) => {
    map[p.type] = p.value
  })
  return new Date(`${map.year}-${map.month}-${map.day}T00:00:00+08:00`).getTime()
}

async function overview(admin) {
  const isOps = !!(admin && (admin.isSuper || admin.isOpsOrg))
  const orgId = isOps ? 0 : Number(admin.organizationId) || 0
  const start = dayStartMs()
  const userWhere = orgId ? 'organization_id=?' : '1=1'
  const userParams = orgId ? [orgId] : []
  const claimWhere = orgId ? 'organization_id=?' : '1=1'
  const claimParams = orgId ? [orgId] : []
  const couponWhere = orgId ? 'organization_id=?' : '1=1'
  const couponParams = orgId ? [orgId] : []

  const [
    usersTotal,
    usersToday,
    usersActive7,
    couponsOn,
    claimsTotal,
    claimsToday,
    drawsTotal,
    drawsToday,
    ordersPending,
    orgsTotal
  ] = await Promise.all([
    q(`SELECT COUNT(1) AS n FROM users WHERE ${userWhere}`, userParams),
    q(`SELECT COUNT(1) AS n FROM users WHERE ${userWhere} AND created_at>=?`, userParams.concat([start])),
    q(
      `SELECT COUNT(1) AS n FROM users WHERE ${userWhere} AND COALESCE(NULLIF(last_active_at,0), created_at)>=?`,
      userParams.concat([Date.now() - 7 * 86400000])
    ),
    q(`SELECT COUNT(1) AS n FROM bend_coupon WHERE ${couponWhere} AND status='on'`, couponParams),
    q(`SELECT COUNT(1) AS n FROM bend_coupon_claim WHERE ${claimWhere}`, claimParams),
    q(`SELECT COUNT(1) AS n FROM bend_coupon_claim WHERE ${claimWhere} AND claimed_at>=?`, claimParams.concat([start])),
    isOps ? q(`SELECT COUNT(1) AS n FROM ldd_lottery_draw`) : Promise.resolve([{ n: 0 }]),
    isOps
      ? q(`SELECT COUNT(1) AS n FROM ldd_lottery_draw WHERE created_at>=?`, [new Date(start).toISOString()])
      : Promise.resolve([{ n: 0 }]),
    isOps
      ? q(`SELECT COUNT(1) AS n FROM orders WHERE status=?`, ['待发货'])
      : Promise.resolve([{ n: 0 }]),
    isOps ? q(`SELECT COUNT(1) AS n FROM cms_organization WHERE is_ops=0 AND status='active'`) : Promise.resolve([{ n: 0 }])
  ])

  const n = (rows) => Number(rows[0] && rows[0].n) || 0

  return {
    scope: isOps ? 'ops' : 'company',
    organizationName: (admin && admin.organizationName) || '',
    metrics: [
      { key: 'usersTotal', label: '小程序用户', value: n(usersTotal) },
      { key: 'usersToday', label: '今日新增用户', value: n(usersToday) },
      { key: 'usersActive7', label: '近7日活跃', value: n(usersActive7) },
      { key: 'couponsOn', label: '在架渠道券', value: n(couponsOn) },
      { key: 'claimsTotal', label: '累计领券', value: n(claimsTotal) },
      { key: 'claimsToday', label: '今日领券', value: n(claimsToday) },
      ...(isOps
        ? [
            { key: 'drawsToday', label: '今日抽奖', value: n(drawsToday) },
            { key: 'drawsTotal', label: '累计抽奖', value: n(drawsTotal) },
            { key: 'ordersPending', label: '待发货订单', value: n(ordersPending) },
            { key: 'orgsTotal', label: 'B端公司', value: n(orgsTotal) }
          ]
        : [])
    ],
    todos: isOps
      ? [
          { key: 'ordersPending', label: '待发货订单', value: n(ordersPending), view: 'goods' },
          { key: 'claimsToday', label: '今日门店领券', value: n(claimsToday), view: 'bendCoupons' }
        ]
      : [
          { key: 'couponsOn', label: '在架门店券', value: n(couponsOn), view: 'bendCoupons' },
          { key: 'claimsToday', label: '今日门店领券', value: n(claimsToday), view: 'bendCoupons' }
        ],
    shortcuts: isOps
      ? [
          { view: 'wxBoard', label: '发券统计' },
          { view: 'wxActs', label: '微信发券' },
          { view: 'bendMerchants', label: '市场经营商户' },
          { view: 'bendCoupons', label: '门店发券' },
          { view: 'wxWallet', label: '钱包与充值' },
          { view: 'walletApprove', label: '充值审批' },
          { view: 'bendUsers', label: 'B端公司维护' },
          { view: 'users', label: '小程序用户' }
        ]
      : [
          { view: 'wxWallet', label: '钱包余额' },
          { view: 'wxActs', label: '微信发券' },
          { view: 'bendMerchants', label: '市场经营商户' },
          { view: 'bendCoupons', label: '门店发券' }
        ]
  }
}

module.exports = { overview }
