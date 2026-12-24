# System architecture

## Runtime shape

```text
Browser/PWA (React/Vite) ── HTTPS / JSON + SSE ── Express API ── MongoDB
           │                           │                  │
           │                           │                  └── Notification worker
           │                           │                         ├── FCM (optional)
           │                           │                         ├── SMS gateway (optional)
           │                           │                         └── WhatsApp Graph API (optional)
           │                           └── Cloudinary signed-upload parameters (optional)
           └── scoped HTTP-only refresh cookie; in-memory access token

Capacitor Android WebView ── HTTPS API origin; native push token registration ──┘
```

The Vite development server proxies `/api` to Express. Production deployments should serve the client separately or behind the same trusted origin and set `CLIENT_ORIGIN` to the exact allowed browser origin(s).

## Server layers

- `server/models/`: Mongoose schemas, references, indexes, and unique constraints.
- `server/routes/`: `auth.js`, management/Phase 2 modules, and `notifications.js`.
- `server/controllers/`: authentication and session handlers.
- `server/middleware/`: authentication, role gates, body validation helper, and centralized error handling.
- `server/services/`: audit logging, audience selection, notification event/deduplication, SSE, encrypted push-token handling, provider adapters, and fee-reminder scheduling.
- `server/config/`: database connection and optional Cloudinary credentials.
- `server/scripts/seed-owner.js`: explicit one-time Owner creation.

API endpoints are mounted under `/api`; endpoint groups and role requirements are described in [API_DOCUMENTATION.md](API_DOCUMENTATION.md).

## Authentication

1. Login checks a normalized login ID, active status, and bcrypt password hash.
2. The API returns a short-lived access JWT bound to the session ID and sets a long-lived refresh JWT as an HTTP-only cookie scoped to `/api/auth`.
3. MongoDB stores only the refresh JWT SHA-256 hash in the session record. Refresh verifies the JWT, validates the session and hash, then atomically rotates the stored hash.
4. The client keeps access tokens in JavaScript memory only. On page load it calls refresh; a `401` on an API request triggers one refresh attempt and retries once.
5. Logout, password changes/resets, and account deactivation revoke sessions. Every authenticated API request re-reads account activation and session-revocation state.
6. Public Owner registration is not implemented. `npm run seed:owner --prefix server` refuses to create a second Owner.

## Error, validation, and operational handling

Responses use `{ success, data, meta? }`; failures use `{ success: false, error, details? }`. Zod input errors and Mongoose validation failures return `400`; authorization returns `401`/`403`; duplicate/reference conflicts return `409`; unexpected server failures return a generic `500` while being logged server-side. API responses omit password and token hashes.

## Client

`client/src/config/institute.js` is the canonical UI-facing institute profile. `AuthContext` manages the in-memory identity/access token. `ProtectedRoute` restricts login and role paths, and `AppShell` applies role-specific navigation. `NotificationCenter` combines the current user's inbox, authenticated SSE, polling fallback, channel preferences, and device registration.

The production build bundles a root-scoped service worker and web push handler. It caches only the static shell/assets and an offline page; `/api` responses and protected route data are never cached. Updates are offered to the signed-in user and activated on request. The Capacitor Android project uses the same built client, HTTPS API configuration, and the native push-notifications plugin.

Notification events are idempotent and persisted per recipient/channel. In-app records publish to that user's SSE listeners. External jobs are claimed atomically by the worker, recheck active-account state and current preferences/consent immediately before delivery, and retry transient failures with bounded backoff. Push tokens are encrypted with AES-256-GCM and erased when a device is revoked. Provider delivery is disabled unless production and the explicit delivery flag are both enabled; tests use injected adapters and do not call providers.

## Production requirements

Use HTTPS, strong unique signing keys, a restricted MongoDB identity/network, exact CORS origins, secure cookies, a verified password-reset delivery integration, and configured Cloudinary credentials only when image storage is needed. Keep notification-provider credentials in a secret manager, set a base64-encoded 32-byte `PUSH_TOKEN_ENCRYPTION_KEY`, and leave `NOTIFICATION_DELIVERY_ENABLED=false` until provider configuration, approved templates, consent, and institute release approval are complete. Android additionally requires a configured Firebase Android app and a local, ignored `google-services.json`.
