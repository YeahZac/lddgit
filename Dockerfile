FROM node:18-alpine

WORKDIR /app

# 用轻量 CJK 字体（wqy），避免 font-noto-cjk 上百 MB 导致云托管构建长时间卡在 create_build_image
RUN apk add --no-cache fontconfig font-wqy-zenhei \
  && fc-cache -f || true

COPY server/package.json server/package-lock.json ./
RUN npm config set registry https://mirrors.cloud.tencent.com/npm/ \
  && npm ci --omit=dev --no-audit --no-fund

COPY server/ ./

ENV PORT=80
ENV TZ=Asia/Shanghai
EXPOSE 80

CMD ["node", "index.js"]
