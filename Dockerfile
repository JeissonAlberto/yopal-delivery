FROM node:24-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && node -e "require('better-sqlite3')(':memory:').close()"

FROM node:24-bookworm-slim
WORKDIR /app
ENV PORT=3000 NODE_ENV=production BIND_HOST=0.0.0.0 DB_FILE=/data/lupin.sqlite
RUN mkdir /data && chown node:node /data
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY public ./public
COPY lupin-vps/data ./lupin-vps/data
USER node
EXPOSE 3000
CMD ["node","src/server.js"]
