# SiteProof Inspector for Android

The inspector phone app as an installable Android app (package `ng.siteproof.inspector`). It is separate from the web app: it has its own folder, its own build and its own release, and nothing here changes what Vercel deploys.

## How it works

The app is a [Capacitor](https://capacitorjs.com) shell that opens the inspector app from the SiteProof server (`server.url` in `capacitor.config.json`, today `https://siteproof-pi.vercel.app/inspector/signin`). The pages, the sign-in and every rule come from the same Next.js app and backend, so the Android app and the phone web app can't drift apart:

| Rule | Where it is enforced | What the Android app adds |
|---|---|---|
| Sign in every time | Server session | Clears cookies on every fresh launch, and turns off Android backup so no session is restored. |
| Signed out after 60 seconds without activity | Server and `InspectorFrame` | Nothing extra needed. |
| Blocked until location is on | `InspectorFrame` | Asks for location permission at launch. If the phone's location is off it shows a "Turn on location" dialog that opens the location settings, and reloads the app once location is back. |
| Photos checked against the site GPS (300 m) | Server | Camera and precise location permissions, so `capture` file inputs and the camera open as on the web. |
| Push notifications | `/api/notifications`, polled every 15 s while open | Android's WebView has no web `Notification` API, so `siteproof-shim.js` provides one that posts real Android notifications (channel "Inspection alerts") through `NativeBridge`. The web app needs no change. |

Links to other sites open in the phone's browser. If the phone is offline, the app shows a "No connection" dialog with Try again.

Native code: `android/app/src/main/java/ng/siteproof/inspector/` (`MainActivity`, `NativeBridge`, `Notifier`) and `android/app/src/main/assets/siteproof-shim.js`.

## Build

Needs Node 24, JDK 21 and the Android SDK (platform 37).

```bash
cd android-inspector
npm ci
npm run apk:debug        # android/app/build/outputs/apk/debug/app-debug.apk
```

To point the app at another server (a Vercel preview, or `http://10.0.2.2:3000` on the emulator with `"cleartext": true`), change `server.url` in `capacitor.config.json` and run `npx cap sync android`.

### CI

`.github/workflows/android-inspector.yml` builds on every push that touches this folder. It uploads the APK as a workflow artifact and keeps the latest test build on a GitHub pre-release named `inspector-android-<branch>`.

### Release signing (Play Store)

Release builds are signed only when an upload key is supplied, either in `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`; never committed) or as the repository secrets `SP_KEYSTORE_B64` (the `.jks` file, base64), `SP_KEYSTORE_PASSWORD`, `SP_KEY_ALIAS` and `SP_KEY_PASSWORD`. With those secrets set, CI also builds `SiteProof-Inspector.aab` for Play.

Create a key once with:

```bash
keytool -genkeypair -v -keystore siteproof-upload.jks -alias siteproof -keyalg RSA -keysize 2048 -validity 10000
```

## Not done yet

- Background push (alerts while the app is closed) needs Firebase Cloud Messaging and a server change to send to it. Today alerts arrive while the app is open, as in the web app; with the 60-second sign-out that is the same window.
- Publishing to the Play Store needs a Play developer account, the upload key above, and Kolawole's approval.
