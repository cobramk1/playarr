# Stage 1: Build Frontend
FROM node:24-alpine AS web-builder
WORKDIR /src/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 2: Build Backend
FROM node:24-alpine AS server-builder
WORKDIR /src/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

# Stage 3: Minimal Production Runtime
FROM node:24-alpine AS runtime
LABEL org.opencontainers.image.source="https://github.com/cobramk1/playarr" \
      org.opencontainers.image.description="Self-hosted Dockerized game library manager inspired by Sonarr and Radarr" \
      org.opencontainers.image.licenses="MIT"
RUN apk add --no-cache ca-certificates tzdata su-exec 7zip zstd curl

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787 \
    PLAYARR_CONFIG_DIR=/config \
    PLAYARR_DATA_DIR=/data \
    PLAYARR_WEB_DIR=/app/web/dist

COPY server/package*.json ./server/
RUN cd /app/server && npm ci --omit=dev && npm cache clean --force

COPY --from=server-builder /src/server/dist ./server/dist
COPY --from=web-builder /src/web/dist ./web/dist
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8787
VOLUME ["/config", "/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://localhost:8787/api/v1/health || exit 1

ENTRYPOINT ["/entrypoint.sh"]
