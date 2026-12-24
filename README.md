# Vikas Computer Institute Management Portal

Phase 1 foundation and Phase 2 learning-management modules for Vikas Computer Institute. The web client and API are separate applications. The public institute site is the source for the locally stored logo and leadership photos; institute details live in one client configuration file.

## Requirements

- Node.js 20 or newer and npm
- MongoDB 7 or newer (local or hosted)
- Optional Cloudinary account for signed image uploads
- Optional trusted password-reset delivery endpoint for production password recovery
- Private local file storage for learning materials and assignment attachments (configurable directory)

## Local setup

1. Install dependencies:

   ```powershell
   npm install --prefix client
   npm install --prefix server
   ```

2. Copy `.env.example` to `server/.env`, fill in a MongoDB URI, and replace both JWT secrets with different random values of at least 32 characters. Do not commit `server/.env`.
3. Configure `OWNER_NAME`, `OWNER_LOGIN_ID`, and a strong `OWNER_INITIAL_PASSWORD` (at least 12 characters; bcrypt accepts at most 72 UTF-8 bytes).
4. Initialize the first Owner once:

   ```powershell
   npm run seed:owner --prefix server
   ```

   The command refuses to create another Owner. The initial account must change its password on first sign-in. There is no public Owner registration route.

5. In separate terminals, start MongoDB and run:

   ```powershell
   npm run dev:server
   npm run dev:client
   ```

   Open `http://localhost:5173`. Vite proxies `/api` to the server on port 4000.

## Production and security configuration

- Set `NODE_ENV=production`, `COOKIE_SECURE=true`, and `CLIENT_ORIGIN` to the exact web origin(s), comma-separated if necessary. Serve the app over HTTPS.
- If the API sits behind a reverse proxy, set `TRUST_PROXY` only to the exact trusted proxy hops/subnets accepted by Express; leave it unset for direct local access.
- Keep access and refresh signing secrets different, random, and outside source control.
- Production forgot-password requests require `PASSWORD_RESET_DELIVERY_URL`. It must be a trusted HTTPS delivery service that accepts `{ loginId, token, expiresInMinutes }`; the server sends a bearer token when `PASSWORD_RESET_DELIVERY_TOKEN` is configured. The service must deliver the reset token only to the verified account holder. Development requests return a one-time token in the response to support local testing.
- Set Cloudinary credentials to enable `POST /api/media/sign-upload`. The API never returns Cloudinary secrets.
- Learning uploads use private local storage by default. Configure `UPLOAD_DIR` on a persistent private volume and `MAX_UPLOAD_BYTES` (default 10 MiB, maximum 20 MiB). Only PDF, JPEG, PNG, and WebP files are accepted and content signatures are verified. No upload directory is publicly served.
- Use a managed MongoDB deployment with network restrictions, least-privilege credentials, backups, and TLS for production.
- The backend rate-limits API traffic and authentication requests, uses Helmet, validates request bodies, hashes passwords and stored refresh/reset tokens, and sets the refresh credential only in a scoped HTTP-only cookie.

## Useful commands

```powershell
npm run build
npm test
npm run dev:client
npm run dev:server
npm run test:phase2 --prefix server
```

The Phase 2 acceptance suite requires local MongoDB and an explicitly named, fresh `vci_phase2_acceptance_<unique>` database in `MONGODB_URI`. For example:

```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/vci_phase2_acceptance_my_run"
npm run test:phase2 --prefix server
```

It never uses the default `test` database and intentionally retains its fixture records; use a new unique database name for each run. See [Phase 2 completion report](docs/PHASE_2_COMPLETION_REPORT.md) for verified scope and remaining configuration.

See [Project requirements](docs/PROJECT_REQUIREMENTS.md), [System architecture](docs/SYSTEM_ARCHITECTURE.md), [Database schema](docs/DATABASE_SCHEMA.md), [Role permissions](docs/ROLE_PERMISSIONS.md), and [API documentation](docs/API_DOCUMENTATION.md).

## Scope

This repository implements Phase 1 and Phase 2. Messaging, notifications, and all later-phase scope remain out of scope. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for acceptance results and remaining environment configuration.
