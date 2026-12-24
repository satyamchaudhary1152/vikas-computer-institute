# Deployment and release checklist

This guide describes configuration required before an institute-approved production release. The project has not been publicly deployed or configured with production credentials.

## Application topology

- Run the Node.js 22+ Express API as a persistent service with access to MongoDB over TLS.
- Host the production Vite client `client/dist` over HTTPS, or serve it through a trusted static host/CDN.
- Configure the client build-time `VITE_API_URL` to the HTTPS API base path (for example `https://api.example.org/api`), or route `/api` through the same web origin.
- Set exact allowed web origins in the server's comma-separated `CLIENT_ORIGIN`. Configure only known proxy hops/subnets in `TRUST_PROXY`.
- Keep API, static files, and private upload storage separate. The API does not expose uploaded learning files through static hosting.

For static SPA hosting, route client navigation paths to `index.html`; do not rewrite API paths to the SPA. Serve the service worker and manifest at the generated paths with correct JavaScript/JSON content types. Apply a revalidation-friendly policy to the service worker and manifest, and versioned long-lived caching only to fingerprinted static assets. The service worker intentionally excludes API responses, authenticated records, and protected page data.

## Required server configuration

Use the secret manager or protected environment injection of the hosting platform; do not copy production credentials into `.env.example`, source control, build arguments, logs, or support tickets.

- Set `NODE_ENV=production`, `COOKIE_SECURE=true`, and strong, separate access/refresh JWT secrets.
- Set `MONGODB_URI` to the production database with TLS, least-privilege credentials, and network allowlisting.
- Set `CLIENT_ORIGIN` to exact HTTPS origins. Configure `TRUST_PROXY` only when behind the specified trusted proxy.
- Configure a trusted HTTPS `PASSWORD_RESET_DELIVERY_URL` and its server-only token; verify the destination delivers reset instructions only to the account holder.
- Set a persistent, private `UPLOAD_DIR`, size limit, access controls, monitoring, and backup policy for uploaded files.
- Configure Cloudinary only if institute image uploads require it.
- Keep `NOTIFICATION_DELIVERY_ENABLED=false` until provider credentials, approved templates, phone verification, explicit consent, and owner release approval are complete. Follow [NOTIFICATION_INTEGRATION.md](NOTIFICATION_INTEGRATION.md) for individual providers.
- Configure the 32-byte push-token encryption key in the server secret manager. Back it up securely; rotating it requires a planned re-encryption or device re-registration procedure.

Create the initial Owner through the one-time seed command during a controlled setup. Remove or rotate bootstrap credentials immediately and verify the first-login password-change requirement.

## Database and operations

- Use managed MongoDB with TLS, private networking, least privilege, scheduled backups, and tested restore procedures.
- Review indexes/migrations and record counts before production changes; never point acceptance scripts at production.
- Monitor API health, error rates, authentication rate limits, disk usage, upload capacity, worker errors, and notification backlog.
- Keep application logs free of credentials, access/refresh/reset tokens, raw push tokens, message bodies, and personal data.
- Restrict and audit access to delivery status and operational dashboards. Provider status is not proof of handset delivery.
- Establish retention, privacy-request, incident-response, and credential-rotation procedures before accepting real user data.

## Client and Android build

Run the client production build with `npm run build --prefix client`. The build also bundles the service worker. Review the generated asset list, API endpoint, manifest, and update behavior before publishing it.

For Android setup, Firebase configuration, device testing, and SDK prerequisites, see [ANDROID_SETUP.md](ANDROID_SETUP.md). Do not build a release APK until the API origin, CORS/cookie behavior, signing, privacy disclosures, notification consent, and Play distribution requirements have been reviewed.

## Release gate

Before enabling public access, complete and record:

1. Production secret management, CORS/origin review, HTTPS/cookies, rate limits, and external security review.
2. Database backup/restore and private upload-storage restore exercises.
3. Owner, Admin, Teacher, and Student login plus authorization/scoping checks against the production-like deployment.
4. Password-reset delivery, account activation, mobile/browser workflows, PWA update/offline behavior, and Android-device tests.
5. Provider-specific sandbox delivery, opt-in/opt-out, template approval, retry/failure handling, and cost monitoring. Enable production notifications only after explicit institute approval.
6. Monitoring/alert ownership, incident contacts, rollback procedure, and documented data-retention policy.

No public deployment, real provider send, production database connection, or APK signing is part of the current implementation acceptance.
