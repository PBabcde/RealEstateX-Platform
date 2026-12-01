# Installation and configuration

## 1. Prepare the host

Install Node.js 24, pnpm, Git, and a process supervisor such as systemd or PM2.
Create a dedicated non-root service user and a writable
application-data directory outside the release checkout.

## 2. Install the release

```bash
git clone <repository-url> realestatex
cd realestatex
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm --filter @workspace/realestatex run build
pnpm --filter @workspace/api-server run build
```

## 3. Configure environment

For a production PostgreSQL-backed runtime, configure:

```text
PORT=3000
NODE_ENV=production
CORS_ORIGINS=https://your-web-domain.example
JSON_BODY_LIMIT=1mb
LOG_LEVEL=info
DATABASE_URL=postgresql://...
ADMIN_PIN=<4-6 digits>
SESSION_SECRET=<random secret of at least 32 characters>
```

`ADMIN_PIN` must contain four to six digits. Store both values in the host's
secret manager; do not commit them. PostgreSQL uses the standard `pg` TCP
driver through `DATABASE_URL`.

Apply the checked-in Drizzle schema before starting the server:

```bash
pnpm run db:push
pnpm --filter @workspace/scripts run realestatex:migrate
```

`db:push` runs Drizzle's normal schema-diff flow, not `--force`. If it reports
a destructive change or asks to drop existing data, stop and review the
proposal instead of forcing it. Schema changes are not applied automatically
at server startup.

The importer reads `<working-directory>/storage/realestateX` by default. Set
`REALESTATEX_STORAGE_PATH` when the source files are stored elsewhere. The
import is idempotent and can be repeated after a failed run.

For local development without PostgreSQL, omit `DATABASE_URL`. The API then
uses the JSON directory as an explicit single-process fallback. Never use that
mode for multiple API instances or an ephemeral production filesystem.

## 4. Build and start the combined production server

The root build compiles the API and the React frontend. Express serves both the
API routes and `artifacts/realestatex/dist/public` on the same port:

```bash
pnpm run build
NODE_ENV=production PORT=3000 npm run start
```

`PORT` defaults to `3000` when omitted. In Coolify, use `npm run start` as the
start command after `pnpm install --frozen-lockfile` and `pnpm run build`.

## 5. Verify

```bash
curl -fsS https://your-domain.example/api/healthz
curl -fsS https://your-domain.example/api/suite/overview
```

Do not declare the host production-ready until authentication, authorization,
persistent storage, backup/restore, and the end-to-end test suite have been
completed.