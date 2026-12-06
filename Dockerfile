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
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main"]
