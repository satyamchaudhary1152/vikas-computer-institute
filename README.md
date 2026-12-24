# Vikas Computer Institute Management Portal

Phase 1 and Phase 2 institute management plus the approved Phase 3 notifications, PWA, and Android preparation for Vikas Computer Institute. The web client and API are separate applications. The public institute site is the source for the locally stored logo and leadership photos; institute details live in one client configuration file.

## Requirements

- Node.js 22 or newer and npm
- MongoDB 7 or newer (local or hosted)
- Android Studio/JDK and Android SDK only when building the optional Android project
- Optional Cloudinary account for signed image uploads
- Optional trusted password-reset delivery endpoint for production password recovery
- Private local file storage for learning materials and assignment attachments (configurable directory)

## Local setup

1. Install dependencies:

   ```powershell
   npm install --prefix client
   npm install --prefix server
   ```

2. Copy `server/.env.example` to `server/.env`, fill in a MongoDB URI, and replace both JWT secrets with different random values of at least 32 characters. Do not commit `server/.env`.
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
npm run test:phase3 --prefix server
npm run cap:sync:android --prefix client
```

The Phase 2 acceptance suite requires local MongoDB and an explicitly named, fresh `vci_phase2_acceptance_<unique>` database in `MONGODB_URI`. For example:

```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/vci_phase2_acceptance_my_run"
npm run test:phase2 --prefix server
```

It never uses the default `test` database and intentionally retains its fixture records; use a new unique database name for each run. See [Phase 2 completion report](docs/PHASE_2_COMPLETION_REPORT.md) for verified scope and remaining configuration.

The Phase 3 acceptance suite also requires a fresh, empty local database named `vci_phase3_acceptance_<unique>`. It cleans up only the test records it creates and injects test-only provider adapters; it never sends SMS, WhatsApp, or FCM messages. Configure `PUSH_TOKEN_ENCRYPTION_KEY` only when testing push registration.

## Notifications, PWA, and Android

The portal includes an in-app notification center with live SSE updates and polling fallback, per-channel preferences, and explicit SMS/WhatsApp consent. External delivery remains disabled unless production is explicitly configured. See [notification integration](docs/NOTIFICATION_INTEGRATION.md).

The web build includes an installable PWA shell, static-only asset caching, an offline page, and update prompts. API responses and authenticated records are never cached. The Capacitor Android scaffold uses app ID `in.vikascomputerinstitute.app`; configure the API URL and Firebase Android project before device testing. An Android SDK is required to produce an APK. See [Android setup](docs/ANDROID_SETUP.md) and [deployment guide](docs/DEPLOYMENT_GUIDE.md).

See [Project requirements](docs/PROJECT_REQUIREMENTS.md), [System architecture](docs/SYSTEM_ARCHITECTURE.md), [Database schema](docs/DATABASE_SCHEMA.md), [Role permissions](docs/ROLE_PERMISSIONS.md), [API documentation](docs/API_DOCUMENTATION.md), and the [Phase 3 completion report](docs/PHASE_3_COMPLETION_REPORT.md).

## Scope

Phase 1 and Phase 2 are complete; the approved Phase 3 implementation and local acceptance are complete. Production provider delivery and Android APK/device acceptance remain pending configuration and platform prerequisites. No later phase, public deployment, real provider send, commit, or push is included. See [PROJECT_STATUS.md](PROJECT_STATUS.md) and the [Phase 3 completion report](docs/PHASE_3_COMPLETION_REPORT.md) for acceptance results and pending configuration.
