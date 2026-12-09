FROM node:18-alpine

WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm config set registry https://mirrors.cloud.tencent.com/npm/ && npm ci --omit=dev
COPY server/ ./
COPY utils/catalog.js ./catalog.js

ENV PORT=80
ENV TZ=Asia/Shanghai
EXPOSE 80

CMD ["node", "index.js"]
