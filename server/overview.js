/**
 * 后台概览：只返回库里真实可统计的数字，不做估算。
 */
const db = require('./db')
const rbac = require('./rbac')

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

function yuanLabel(cent) {
  return `¥ ${((Number(cent) || 0) / 100).toFixed(2)}`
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

  const scope = rbac.resolveDataScope(admin)
  const rechargeWhere = []
  const rechargeParams = []
  if (!scope.all) {
    rechargeWhere.push('organization_id=?')
    rechargeParams.push(scope.organizationId)
    if (scope.createdBy) {
      rechargeWhere.push('created_by=?')
      rechargeParams.push(scope.createdBy)
    }
  }
  const rechargeClause = rechargeWhere.length ? rechargeWhere.join(' AND ') : '1=1'

  const walletWhere = []
  const walletParams = []
  if (!scope.all) {
    walletWhere.push('organization_id=?')
    walletParams.push(scope.organizationId)
  }
  const walletClause = walletWhere.length ? walletWhere.join(' AND ') : '1=1'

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
    orgsTotal,
    rechargeCreditedCnt,
    rechargePendingCnt,
    rechargePendingAmount,
    walletBalance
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
    isOps ? q(`SELECT COUNT(1) AS n FROM cms_organization WHERE is_ops=0 AND status='active'`) : Promise.resolve([{ n: 0 }]),
    q(
      `SELECT COUNT(1) AS n FROM cms_org_recharge WHERE ${rechargeClause} AND status='credited'`,
      rechargeParams
    ),
    q(
      `SELECT COUNT(1) AS n FROM cms_org_recharge WHERE ${rechargeClause} AND status='pending'`,
      rechargeParams
    ),
    q(
      `SELECT COALESCE(SUM(amount_cent),0) AS n FROM cms_org_recharge WHERE ${rechargeClause} AND status='pending'`,
      rechargeParams
    ),
    q(
      `SELECT COALESCE(SUM(available_cent),0) AS n FROM cms_org_wallet WHERE ${walletClause}`,
      walletParams
    )
  ])

  const n = (rows) => Number(rows[0] && rows[0].n) || 0
  const canWallet =
    isOps ||
    (admin &&
      (rbac.hasModule(admin, 'wxWallet') ||
        rbac.hasModule(admin, 'walletApprove') ||
        rbac.hasModule(admin, 'overview')))

  const walletMetrics = canWallet
    ? [
        { key: 'rechargeCount', label: '预算补充次数', value: n(rechargeCreditedCnt), view: isOps ? 'walletApprove' : 'wxWallet' },
        { key: 'walletBalance', label: '可发起预算', value: yuanLabel(n(walletBalance)), view: 'wxWallet' },
        {
          key: 'rechargePending',
          label: '预算待确认',
          value: n(rechargePendingCnt),
          view: isOps ? 'walletApprove' : 'wxWallet'
        },
        {
          key: 'rechargePendingAmount',
          label: '待确认金额',
          value: yuanLabel(n(rechargePendingAmount)),
          view: isOps ? 'walletApprove' : 'wxWallet'
        }
      ]
    : []

  return {
    scope: isOps ? 'ops' : 'company',
    organizationName: (admin && admin.organizationName) || '',
    metrics: [
      ...walletMetrics,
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
    todos: [
      ...(canWallet && n(rechargePendingCnt) > 0
        ? [
            {
              key: 'rechargePending',
              label: '预算待确认',
              value: `${n(rechargePendingCnt)} 笔 / ${yuanLabel(n(rechargePendingAmount))}`,
              view: isOps ? 'walletApprove' : 'wxWallet'
            }
          ]
        : []),
      ...(isOps
        ? [
            { key: 'ordersPending', label: '待发货订单', value: n(ordersPending), view: 'goods' },
            { key: 'claimsToday', label: '今日门店领券', value: n(claimsToday), view: 'bendCoupons' }
          ]
        : [
            { key: 'couponsOn', label: '在架门店券', value: n(couponsOn), view: 'bendCoupons' },
            { key: 'claimsToday', label: '今日门店领券', value: n(claimsToday), view: 'bendCoupons' }
          ])
    ],
    shortcuts: isOps
      ? [
          { view: 'wxBoard', label: '优惠券数据' },
          { view: 'wxActs', label: '微信优惠券' },
          { view: 'bendMerchants', label: '核销商户' },
          { view: 'bendCoupons', label: '门店乐豆券' },
          { view: 'wxWallet', label: '发券预算' },
          { view: 'walletApprove', label: '预算到账审核' },
          { view: 'bendUsers', label: 'B端公司维护' },
          { view: 'users', label: '小程序用户' }
        ]
      : [
          { view: 'wxWallet', label: '发券预算' },
          { view: 'wxActs', label: '微信优惠券' },
          { view: 'bendMerchants', label: '核销商户' },
          { view: 'bendCoupons', label: '门店乐豆券' }
        ]
  }
}

module.exports = { overview }
