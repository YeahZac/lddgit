FROM node:18-alpine

WORKDIR /app

# 收款海报中文店名/标签需要 CJK 字体，否则会渲成 □□□
RUN apk add --no-cache fontconfig font-noto-cjk \
  && fc-cache -f || true

COPY server/package.json server/package-lock.json ./
RUN npm config set registry https://mirrors.cloud.tencent.com/npm/ && npm ci --omit=dev
COPY server/ ./

ENV PORT=80
ENV TZ=Asia/Shanghai
EXPOSE 80

CMD ["node", "index.js"]
