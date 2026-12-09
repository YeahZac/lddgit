FROM node:18-alpine

WORKDIR /app
COPY server/index.js ./index.js

ENV PORT=80
EXPOSE 80

CMD ["node", "index.js"]
