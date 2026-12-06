# Deployment Guide

## What is verified, and what is not

| Item | Status |
|---|---|
| `Dockerfile` builds and the container boots, applies migrations and serves `/api/v1/health` | Verified locally |
| `docker-compose.yml` (Postgres + Redis for local development) | Verified locally |
| `.github/workflows/ci.yml` | YAML validated, every step's command run locally; **not yet run on GitHub** |
| `render.yaml` Blueprint | Image, seed-on-boot and keystore restore verified locally; **not yet run on a live Render account** |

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

## Hosted demo (free): Render + Neon + Vercel

| Piece | Host (free plan) | Why |
|---|---|---|
| API (this repo) | Render web service, Docker, via `render.yaml` | Runs the same image as `docker run` above |
| Redis | Render Key Value (in the Blueprint) | Webhook dedup only; losing it on restart is harmless |
| Postgres | Neon | Render's free Postgres is deleted 30 days after creation; Neon's free plan does not expire |
| Compliance console | Vercel (Hobby) | Native Next.js host; does not sleep |

1. **Secrets.** Generate three values locally and keep them out of git:
   ```bash
   openssl rand -base64 48          # JWT_SECRET (also the console's DEMO_JWT_SECRET)
   openssl rand -base64 32          # the console's SESSION_SECRET
   npm run demo -- keystore         # KMS_KEYSTORE_JSON (one line of JSON)
   ```
2. **Database.** Create a Neon project and copy its *direct* connection string (the host without `-pooler`); it includes `sslmode=require`.
3. **API.** In Render choose **New → Blueprint**, pick this repository and paste `DATABASE_URL`, `JWT_SECRET` and `KMS_KEYSTORE_JSON` when asked. The first boot applies migrations and, because `DEMO_SEED_ON_BOOT=true`, seeds the three demo customers. Check `https://<service>.onrender.com/api/v1/health` and `/docs`.
4. **Console.** Deploy `kyc_aml_frontend` to Vercel with `BACKEND_URL=https://<service>.onrender.com`, `DEMO_MODE=true`, `DEMO_JWT_SECRET` (= `JWT_SECRET`) and `SESSION_SECRET`.

`KMS_KEYSTORE_JSON` matters on a free instance: it has no persistent disk and starts from a fresh image after idling. Without the secret each start would generate new keys, and every customer identity and document sealed earlier would become unreadable. With it, the same keys are restored on every start. To mint a token for Swagger UI or Postman, run `npm run demo -- token compliance_officer` locally with the same `JWT_SECRET`.

### Limitations of the free-tier demo

- **The KMS is a simulation.** `LocalFileKms` keeps its key encryption keys in a file, restored from `KMS_KEYSTORE_JSON` on hosts without a disk. Key material in an environment variable is acceptable for a demo and unacceptable anywhere real. Production use means implementing `KmsPort` against a managed KMS (AWS KMS, GCP KMS or Vault), which is the swap ADR-003 designed for.
- Free instances sleep when idle, so the first request after a pause is slow.
- Neon's free compute scales to zero; the first query after a pause is slower. Do not store anything you need.
- Vendor calls fail at the placeholder transport boundary by design (README, Known Limitations).
