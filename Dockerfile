# syntax=docker/dockerfile:1
# Multi-stage production image: standalone Next.js + versioned Drizzle migrations.
# No runtime secrets (DATABASE_URL, JWT_SECRET, FILE_ENCRYPTION_KEY, SUPABASE_*) are needed during build.
FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    STORAGE_DIR=/app/storage
RUN groupadd -g 10001 appuser \
 && useradd -u 10001 -g appuser -M -s /usr/sbin/nologin appuser \
 && mkdir -p /app/storage \
 && chown -R appuser:appuser /app/storage \
 && chmod 700 /app/storage
WORKDIR /app
# Runtime deps only (pg + dotenv are needed by deploy/migrate.mjs; no devDependencies).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build --chown=appuser:appuser /app/.next/standalone ./
COPY --from=build --chown=appuser:appuser /app/.next/static ./.next/static
COPY --from=build --chown=appuser:appuser /app/drizzle ./drizzle
COPY --from=build --chown=appuser:appuser /app/deploy/migrate.mjs ./deploy/migrate.mjs
COPY --from=build --chown=appuser:appuser /app/deploy/entrypoint.sh ./deploy/entrypoint.sh
RUN chmod +x /app/deploy/entrypoint.sh
USER appuser
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["sh", "/app/deploy/entrypoint.sh"]
