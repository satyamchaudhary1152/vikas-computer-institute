# Android setup

The Android project is a Capacitor 7 wrapper around the production-built client. Its application ID is `in.vikascomputerinstitute.app`, minimum Android API is 23, and compile/target API is 35. This is a source scaffold, not a signed release APK.

## Prerequisites

- Node.js 22+ and npm; install the client dependencies with `npm install --prefix client`.
- Android Studio with JDK support and Android SDK Platform 35, build tools, and platform tools.
- A configured HTTPS API origin reachable from the test device.
- Firebase Android app configuration only if validating native push.

The local acceptance environment did not have Android Studio/SDK, `adb`, or system Gradle; an APK/device build has not been verified.

## Configure and sync

1. Set the client build-time API endpoint in `client/.env`:

   ```text
   VITE_API_URL=https://api.example.org/api
   ```

   Replace the example with the deployed HTTPS API origin. The default `/api` is suitable for the web app's same-origin/reverse-proxy setup, but not a separately hosted native app.

2. From the project root, build and sync:

   ```powershell
   npm run build --prefix client
   npm run cap:sync:android --prefix client
   ```

3. Open `client/android` in Android Studio, allow Gradle sync, select a device/emulator, and run the `app` configuration. Alternatively, in `client/android` build a debug APK with `.\gradlew.bat assembleDebug`.

The app loads the bundled `client/dist` assets; do not set a development server URL for a release build. Rebuild and sync after changing the web client, its API URL, or Capacitor plugins.

## Native push configuration

1. Register an Android application with Firebase using exactly `in.vikascomputerinstitute.app`.
2. Download its `google-services.json` to `client/android/app/google-services.json`. The file is ignored by Git and must stay local/secret-managed.
3. Set the server-only FCM service account JSON and token-encryption key as described in [NOTIFICATION_INTEGRATION.md](NOTIFICATION_INTEGRATION.md).
4. Rebuild/sync, install on an Android device, grant notification permission, sign in, enable Push in preferences, and verify device registration, token refresh, revocation, and notification-tap navigation.

The native project applies Google's Gradle plugin only when a nonempty `google-services.json` is available. The file and Firebase application are not configured here.

## API, origin, and release checks

The app uses the normal authenticated API and HTTP-only refresh cookie. Set the server's `CLIENT_ORIGIN` to the exact web and native WebView origins observed for the built app; do not use a wildcard. For cross-site cookies, use HTTPS and configure `COOKIE_SAME_SITE=none` together with secure cookies only after verifying the actual origins and browser behavior. Test login, refresh, logout, SSE reconnect, file downloads, notification permission denial/grant, and offline navigation on a real device.

Before distribution, additionally review app signing, versioning, privacy disclosures/consent, Play policy, Firebase production configuration, API reachability, and release build output. No signing key, APK, or Play deployment is included.
