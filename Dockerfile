# Zeus 360: one image with the API and the built web client. Node 24 is required (node:sqlite).
# Build:  docker build -t zeus-360 .
# Run:    docker compose up -d   (see DEPLOY.md)

# 1. Build the React client
FROM node:24-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json* ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

# 2. Install server production dependencies
FROM node:24-slim AS server-deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# 3. Runtime
FROM node:24-slim
ENV NODE_ENV=production \
    PORT=4360 \
    DATA_DIR=/data/db \
    UPLOAD_DIR=/data/uploads
WORKDIR /app
COPY --from=server-deps /app/server/node_modules ./server/node_modules
COPY server/ ./server/
COPY --from=client /app/client/dist ./client/dist
COPY docker/entrypoint.sh /usr/local/bin/zeus-entrypoint
RUN sed -i "s/\r$//" /usr/local/bin/zeus-entrypoint && chmod +x /usr/local/bin/zeus-entrypoint \
 && mkdir -p /data/db /data/uploads && chown -R node:node /data
USER node
WORKDIR /app/server
VOLUME ["/data"]
EXPOSE 4360
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4360)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["zeus-entrypoint"]
CMD ["start"]
