# Vikas Computer Institute Management Portal

Phase 1 foundation and institute management portal for Vikas Computer Institute. The web client and API are separate applications. The public institute site is the source for the locally stored logo and leadership photos; institute details live in one client configuration file.

## Requirements

- Node.js 20 or newer and npm
- MongoDB 7 or newer (local or hosted)
- Optional Cloudinary account for signed image uploads
- Optional trusted password-reset delivery endpoint for production password recovery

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
- Use a managed MongoDB deployment with network restrictions, least-privilege credentials, backups, and TLS for production.
- The backend rate-limits API traffic and authentication requests, uses Helmet, validates request bodies, hashes passwords and stored refresh/reset tokens, and sets the refresh credential only in a scoped HTTP-only cookie.

## Useful commands

```powershell
npm run build
npm test
npm run dev:client
npm run dev:server
```

See [Project requirements](docs/PROJECT_REQUIREMENTS.md), [System architecture](docs/SYSTEM_ARCHITECTURE.md), [Database schema](docs/DATABASE_SCHEMA.md), [Role permissions](docs/ROLE_PERMISSIONS.md), and [API documentation](docs/API_DOCUMENTATION.md).

## Scope

This repository implements Phase 1 only. Attendance, fees, assignments, tests, learning materials, messaging, and notifications are intentionally out of scope. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for what is implemented and what still needs an environment-backed acceptance run.
