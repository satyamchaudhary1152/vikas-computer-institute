# Notification integrations

## What is implemented

- Persisted, user-scoped in-app inbox with read state, SSE updates, and a 30-second polling fallback.
- Role- and batch-targeted announcements. A batch notice resolves only active student enrollments and active teacher assignments.
- Event notifications for admissions, successful fee payments, published assignments/tests, announcements, and fee reminders.
- Per-user channel switches, muted categories, and independent SMS/WhatsApp consent flags.
- Web/Android push device registration; raw FCM tokens are AES-256-GCM encrypted at rest and never returned by the API. Revocation erases the encrypted token and hash.
- FCM, HTTPS SMS gateway, and official WhatsApp Graph API adapters with bounded retries for transient failures.

The notification API and request bodies are listed in [API_DOCUMENTATION.md](API_DOCUMENTATION.md). Owner-only delivery review and manual reminder enqueueing are under `/api/notifications`.

## Delivery safety gates

No external provider is contacted unless both conditions are true:

```text
NODE_ENV=production
NOTIFICATION_DELIVERY_ENABLED=true
```

`NODE_ENV=test` always skips external delivery. Keep the delivery flag false until production credentials, approved templates, verified recipient data, legal consent, and institute approval are ready. Tests inject local adapters and never send real messages.

New users default to in-app only. Push, SMS, and WhatsApp are disabled unless the user enables them. SMS and WhatsApp require both the channel switch and its explicit opt-in flag; current preferences, category mutes, and account activation are checked again immediately before provider delivery. SMS may incur provider charges. Ask the account holder to verify their phone number and consent before enabling either channel.

Push notification titles/bodies are generic, and the payload contains only an internal route. It does not expose announcement text, fee amounts, names, or other account data on a locked screen.

## Server configuration

Copy `server/.env.example` to a private `server/.env` for local work, or use a production secret manager. Never commit actual values.

| Variable | Purpose |
|---|---|
| `PUSH_TOKEN_ENCRYPTION_KEY` | Base64-encoded random 32-byte AES key. Generate with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` and store only in the server secret manager. Rotating it requires a planned migration because existing device tokens use the current key. |
| `NOTIFICATION_DELIVERY_ENABLED` | Explicit second gate; leave `false` until provider setup and approval are complete. |
| `FCM_SERVICE_ACCOUNT_JSON` | Server-only JSON service-account credential for Firebase Admin. Store the complete JSON as a protected secret; never commit a service-account file. |
| `SMS_GATEWAY_URL` | Trusted HTTPS endpoint. It receives JSON `{ to, senderId, text }` and a bearer token. Redirects, URL credentials, and URL query strings are rejected. |
| `SMS_GATEWAY_TOKEN`, `SMS_SENDER_ID` | Gateway bearer credential and approved sender ID. |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_GRAPH_API_VERSION` | Official Meta Graph API phone-number identifier, server token, and version (for example `vNN.N`). |
| `WHATSAPP_TEMPLATE_*` | Approved, parameter-free templates for admission, payment, fee reminder, and announcement/academic update. The current events do not populate template variables. |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Approved template language, default `en_US`. |
| `FEE_REMINDER_DAYS_BEFORE` | Reminder lead time, integer from 1 to 30; default 3. |
| `FEE_REMINDER_HOUR_UTC` | Daily enqueue hour in UTC, 0–23; default 3. |

Use an HTTPS provider endpoint controlled by the institute. Do not configure a URL that forwards recipient details to an untrusted party. Provider response bodies and credentials are not logged. The queue retains only bounded provider status/error codes and message IDs.

## Web push setup

1. Create a Firebase project and register a Web application.
2. Enable Firebase Cloud Messaging and create a Web Push certificate/VAPID key.
3. Configure the `VITE_FIREBASE_*` public build-time values in `client/.env` (copy from `client/.env.example`). These Firebase web configuration values are public application identifiers, not server credentials.
4. Configure the server's `FCM_SERVICE_ACCOUNT_JSON` and `PUSH_TOKEN_ENCRYPTION_KEY` separately.
5. Build and serve the client over HTTPS. Users enable push in Notification preferences and grant browser permission on each device.

If web push settings are absent, inbox and SSE still work; the UI reports that push registration is not configured. Do not include an admin/service-account key in any `VITE_*` variable.

## Android push setup

Register the Android app in the same Firebase project using `in.vikascomputerinstitute.app`. Place the downloaded `google-services.json` at `client/android/app/google-services.json` for local builds; it is ignored by Git. The Android Gradle project conditionally applies the Google Services plugin when that file exists. Run `npm run build --prefix client` and `npm run cap:sync:android --prefix client`, then install/run on an Android device to validate permission prompts, token registration/refresh, and notification-tap navigation.

No Firebase Android application or credential is configured in this repository. The native project has not been built or run on a device in this environment.

## Queue and operational behavior

- One unique record per recipient/event/channel prevents duplicate notifications.
- The worker runs in the API process after MongoDB connects. External queue claims are atomic; transient errors retry with exponential delay capped at 30 minutes and five total attempts.
- Jobs left `processing` for more than ten minutes are returned to retry.
- The daily reminder job uses UTC and active enrollments; event keys are idempotent across worker restarts/instances.
- Owner delivery status shows the most recent 100 external-channel rows. Do not treat a queued/skipped record as proof a provider delivered a message.
- Provider delivery, phone ownership, WhatsApp template approval, SMS charges, and real-device push were not tested here.
