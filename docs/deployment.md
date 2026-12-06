# Deployment Guide

## What is verified, and what is not

| Item | Status |
|---|---|
| `Dockerfile` builds and the container boots, applies migrations and serves `/api/v1/health` | Verified locally |
| `docker-compose.yml` (Postgres + Redis for local development) | Verified locally |
| `.github/workflows/ci.yml` | YAML validated, every step's command run locally; **not yet run on GitHub** |
| `render.yaml` Blueprint | **Not verified** against a live Render account |

## Configuration

All configuration is environment variables (see `.env.example`). The service validates required variables at boot and refuses to start if one is missing.

| Variable | Notes |
|---|---|
| `DATABASE_URL` | PostgreSQL. The container runs `prisma migrate deploy` before starting. |
| `REDIS_HOST`, `REDIS_PORT` | Webhook idempotency (72-hour dedup window) lives in Redis. |
| `JWT_SECRET` | Verifies inbound tokens. Generate a long random value per environment. |
| `KMS_MASTER_KEY_PATH` | File path for the local KMS simulation's keystore. See the warning below. |
| Vendor credentials | Required to be present while a vendor is `enabled` in `config/vendors/vendors.yml`. Today they are inert: vendor transport clients are placeholders. |

## Local container run

```bash
docker build -t kyc-orchestration .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL="postgresql://kyc_admin:kyc_dev_password@host.docker.internal:5432/kyc_orchestration?schema=public" \
  -e REDIS_HOST=host.docker.internal -e REDIS_PORT=6379 \
  -e JWT_SECRET=local-only-secret -e KMS_MASTER_KEY_PATH=./secrets/local-kek.key \
  -e DIGILOCKER_CLIENT_ID=x -e DIGILOCKER_CLIENT_SECRET=x \
  -e CKYC_CLIENT_CERT_PATH=./x -e CKYC_CLIENT_KEY_PATH=./x \
  -e SIGNIVISION_API_KEY=x -e SIGNIVISION_WEBHOOK_HMAC_SECRET=x \
  -e GLOBALWATCH_API_KEY=x -e GLOBALWATCH_HMAC_SECRET=x \
  kyc-orchestration
```

## Hosted demo (Render)

1. Push the repository to GitHub, then in Render choose **New → Blueprint** and select it; `render.yaml` provisions the web service, a Postgres database and a Redis-compatible key-value store.
2. After the first deploy, open `https://<your-service>.onrender.com/docs` for Swagger UI.
3. The API has no login endpoint (authentication belongs to the lending platform in front of it). To call protected endpoints, mint a token and seed demo customers from a shell with the service's environment:
   ```bash
   npm run demo -- seed
   npm run demo -- token compliance_officer
   ```
   then use it as a Bearer token in Swagger UI or the Postman collection (`docs/postman/`).

### Limitations of the free-tier demo

- **The KMS keystore is not persistent.** `LocalFileKms` is a simulation that keeps its key encryption keys in a file inside the container. On a platform without a persistent disk, a redeploy or restart generates new keys and **documents encrypted earlier become permanently undecryptable**. That is acceptable for a throwaway demo and unacceptable anywhere real. Production use means implementing `KmsPort` against a managed KMS (AWS KMS, GCP KMS or Vault), which is the swap ADR-003 designed for.
- Free instances sleep when idle, so the first request after a pause is slow.
- Free-tier databases can expire; do not store anything you need.
- Vendor calls fail at the placeholder transport boundary by design (README, Known Limitations).
