# 乐多多

微信小程序。首页是领券、签到和限时兑换，另外四个页面是备忘、祝福卡片、心情记录和个人中心。

用微信开发者工具打开本目录。AppID：`wx06a34299f6fe01e3`。

记录、乐豆、优惠券和兑换单都写在本机存储里，键名 `ldd_v1`。换手机或清除缓存后会丢失。兑换单状态固定为「待发货」，还没有仓库和物流。

微信云托管从仓库根目录的 `Dockerfile` 构建，服务名填 `ldd`，端口 `80`。数据库在云托管控制台新建 MySQL，库名 `leduo`。开通后会注入 `MYSQL_ADDRESS`、`MYSQL_USERNAME`、`MYSQL_PASSWORD`，再加一条 `MYSQL_DATABASE=leduo`。服务启动时会自己建表。

小程序对接：

1. `utils/config.js` 里 `service` 必须是 `ldd`（与云托管服务名一致）。
2. 已配置 `adminBase: https://ldd.linyio.com`：即使 `env` 为空，也会用 HTTPS 拉 `/api/catalog` 和用户接口。
3. 微信公众平台 → 小程序 → 开发管理 → 服务器域名，把 `ldd.linyio.com` 加到 **request 合法域名**（图片若走 `/api/media` 也只需这个域名）。
4. 开发者工具本地调试已关 `urlCheck`；真机必须配域名。
5. 填了云环境 ID 后优先 `callContainer`，失败会回落 HTTPS。

图片存在对象存储，前缀 `ldd/`。服务设置里再加：

```json
{
  "COS_MODE": "tencent",
  "COS_BUCKET": "你的桶名",
  "COS_REGION": "ap-shanghai",
  "COS_PUBLIC_BASE": "https://你的CDN或桶域名"
}
```

云托管开启开放接口后，可用临时密钥上传；也可再配 `COS_SECRET_ID`、`COS_SECRET_KEY`。没配 COS 时默认 `COS_MODE=local`，图片写在容器内 `uploads/ldd/`，只适合调试。
