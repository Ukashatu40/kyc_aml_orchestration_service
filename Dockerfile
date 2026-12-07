# syntax=docker/dockerfile:1

# ---- build: compile TypeScript with the full dev toolchain ----
FROM node:20-bookworm-slim AS build
WORKDIR /app
# Prisma's query engine links against OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
# mermaid-cli (docs tooling) would otherwise download a full Chromium.
ENV PUPPETEER_SKIP_DOWNLOAD=true
RUN npm ci

COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY prisma ./prisma
COPY src ./src
RUN npx prisma generate && npm run build

# ---- runtime: production dependencies + compiled output only ----
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
ENV PUPPETEER_SKIP_DOWNLOAD=true
# `prisma` (the CLI) is a production dependency on purpose: the container
# applies pending migrations at boot.
RUN npm ci --omit=dev && npm cache clean --force

COPY prisma ./prisma
RUN npx prisma generate

COPY --from=build /app/dist ./dist
# Workflow and vendor configuration are read from disk at runtime (YAML).
COPY config ./config

# Never run as root; the KMS keystore directory must be writable.
RUN mkdir -p secrets && chown -R node:node /app
USER node

EXPOSE 3000
# Migrations run at boot. Before commit e9109de, 20260719201826_enforce_audit_append_only
# named the database `kyc_orchestration`, so on any other database it failed, and it failed
# atomically (nothing was left behind). A database holding that failed record blocks every
# later deploy (P3009). Only if deploy fails, mark that one migration rolled back and retry
# once; `resolve` refuses unless the migration really is in a failed state, so any other
# failure still stops the container.
CMD ["sh", "-c", "npx prisma migrate deploy || { npx prisma migrate resolve --rolled-back 20260719201826_enforce_audit_append_only && npx prisma migrate deploy; } && node dist/main"]
