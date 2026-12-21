# Okay2Eat

Scan a food barcode with your phone's camera and see at a glance whether it's okay for **you** to eat.

You keep a personal block list (allergies, religious or dietary rules). Okay2Eat looks the product up in [Open Food Facts](https://world.openfoodfacts.org) and shows one of two results:

- **Red, "Don't eat this"**, naming the blocked ingredients it found.
- **Green, "Good to eat"**. Anything uncertain (a "may contain traces" warning, or an additive like E471 or "natural flavouring" that *can* come from something you avoid) shows as a small **Extra care** note inside the green result. There's no third colour.

If a product isn't in Open Food Facts, take a photo of the ingredients (read on the phone with Tesseract OCR) or type them in. The phone remembers them for that barcode next time.

![Okay2Eat screens](docs/screens-light.png)

There's a **Saatvik** preset (no onion, garlic, egg, gelatin, meat, fish, shellfish/oysters, alcohol; dairy allowed) plus presets for top allergens, EU 14, kosher, no beef, vegetarian, vegan and Jain.

## No AI

Everything runs on plain rules: synonym lists, E-numbers and "may contain" parsing in [`js/rules.js`](js/rules.js). No AI API is called. The only outside calls are the Open Food Facts and USDA FoodData Central lookups (just the barcode number) and, the first time someone uses a label photo, downloading the Tesseract OCR engine from jsDelivr.

## Accounts (optional)

Without an account, the block list and saved products live in the phone's `localStorage`.

With `DATABASE_URL` set, signing in is required on first use (email only, no password; the first sign-in creates the account). The email has a 6-digit code to type into the app and a link for the browser; both work once and expire in 15 minutes. The code exists because an app added to the iPhone Home Screen doesn't share cookies with Safari, where email links open. The session cookie lasts a year and renews whenever the app is opened. The app also keeps a backup key for that session in its own storage; if a browser drops the cookie when it closes, the app trades the key for a new cookie (`POST /api/auth/resume`) instead of asking for a new code. Signing out deletes both. After sign-in, anyone with an empty list goes through a short setup: way of eating, allergies, other names labels use, anything else, then a summary (`js/setup.js`). It writes the same block list as before. Their block list and the ingredients they typed in for unknown barcodes are saved in Postgres and synced to every phone they sign in on, with a copy kept on the phone for offline use. Signing out removes their data from that phone. On first sign-in, whatever was already on the phone is merged into the account.

Security notes: tokens and session ids are stored only as SHA-256 hashes; the cookie is `HttpOnly`, `Secure`, `SameSite=Lax`; write requests must be JSON from the same origin; sign-in emails are limited to 5 per email and 20 per IP per hour; each code allows 5 wrong tries, and code checks are limited to 30 per IP per hour. The email link opens the app, which then POSTs the token, so email link scanners that only fetch the page don't use it up.

### USDA FoodData Central

When Open Food Facts doesn't have a barcode, or has it without an ingredient list, the app asks the server (`GET /api/usda/:barcode`), which searches [USDA FoodData Central](https://fdc.nal.usda.gov)'s branded foods by UPC and returns the newest matching entry that lists ingredients. Leading zeros don't matter (a scanned EAN-13 `0016000275287` matches UPC `016000275287`). The result says it came from the USDA and when the maker last updated it. Hits are cached on the server for a day and misses for six hours.

Set `FDC_API_KEY` to a free key from [api.data.gov](https://api.data.gov/signup/) (1,000 requests an hour). Without it the server uses `DEMO_KEY`, which only allows about 30 lookups an hour for the whole server. The key never reaches the phone. This works with or without accounts.

### Shared product database

When a barcode isn't in Open Food Facts (or has no ingredient list) and someone types or photographs the ingredients, they're saved to their own history **and** to a shared `shared_products` table. The next person to scan that barcode, signed in or not, gets a result from it, with a note saying it wasn't found in the barcode database and came from Okay2Eat's own database. Lookup order: your own saved entry, then Open Food Facts, then USDA FoodData Central, then the shared database, then "not found". Anyone can add a barcode that isn't there yet (rate-limited per IP). Changing an existing shared entry with Fix needs sign-in; the latest version wins and `edits` counts the changes. Entries added offline are shared the next time the app is online.

API: `GET /api/usda/:barcode` (public), `GET /api/shared/:barcode` (public), `POST /api/shared/:barcode` (add; update needs sign-in), `POST /api/auth/request {email}`, `POST /api/auth/code {email, code}`, `POST /api/auth/verify {token}`, `POST /api/auth/logout`, `GET /api/me`, `GET /api/data`, `PUT /api/list {items}`, `PUT /api/products/:barcode`, `DELETE /api/products`.

## How it's built

Plain HTML, CSS and ES modules, no build step.

| Path | What it is |
| --- | --- |
| `index.html`, `css/`, `js/app.js` | The app UI, camera scanner, Open Food Facts lookup, label photo/paste fallback |
| `js/setup.js` | Setup wizard: way of eating, allergies, other names, extras, summary |
| `js/rules.js` | Ingredient groups, synonyms, presets and the red/green matcher |
| `vendor/` | [barcode-detector](https://github.com/Sec-ant/barcode-detector) polyfill + ZXing WebAssembly (MIT), used where the browser has no native `BarcodeDetector` (iPhone Safari, desktop Firefox/Safari) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable PWA, works offline for saved products |
| `server/` | Node server for Railway: static files, accounts API (`api.js`), Postgres schema (`db.js`, created automatically on start), sign-in email (code + link) via Resend (`mailer.js`), USDA barcode lookup (`usda.js`) |
| `tests/` | Matcher tests (`npm test`) |

## Run locally

```sh
npm install
npm test     # matcher tests
npm start    # http://localhost:8080, accounts off

# with accounts, printing sign-in codes and links to the console instead of emailing:
DATABASE_URL=postgres://localhost/okay2eat MAIL_DEV_LOG=1 npm start
```

The camera needs HTTPS (or `localhost`). To test on a phone, use the deployed URL.

## Deploy

Railway: connect this repo; it runs `npm start`. Environment variables on the app service:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (reference to the Railway Postgres service) |
| `RESEND_API_KEY` | API key from resend.com |
| `MAIL_FROM` | e.g. `Okay2Eat <login@yourdomain.com>`, on a domain verified in Resend |
| `APP_URL` | `https://okay2eat-production.up.railway.app` (used to build the email link) |
| `NODE_ENV` | `production` |

Without `DATABASE_URL` the app still works, just without sign-in. Any static host also works for that mode.

## iOS app

`ios/` is a [Capacitor](https://capacitorjs.com) app that opens the live site (`server.url` in `capacitor.config.json`) inside a native iPhone shell. The block list, matching rules, accounts and lookups are the same code as the web app, so a Railway deploy updates the iPhone app too, with no App Store release. Only changes under `ios/`, the Capacitor packages or `capacitor.config.json` need a new build.

What the app adds over the website, all in [`js/native.js`](js/native.js) and only active inside the app:

- **Barcode scanning with Apple's own reader** (Vision, via `@capacitor/barcode-scanner`): full-screen viewfinder with a light button, much faster than the in-browser ZXing reader. In a normal browser the web scanner runs as before.
- **Taptic feedback** (`@capacitor/haptics`): a tap when a barcode is read, an error buzz on a red result.
- An offline screen (`native/www/offline.html`) when the site can't be reached.

Label photos still use the photo picker and on-device Tesseract OCR, as on the web. The app's user agent ends in `Okay2EatApp/1`, so server logs can tell it apart from Safari.

### Building

Capacitor 9 needs Node 24 or newer for these commands (the web server itself still runs on Node 18+).

```sh
npm install
npm run ios:sync   # after changing capacitor.config.json or the Capacitor packages
npm run ios:open   # opens Xcode (Mac only)
npm run android:sync
```

No Mac needed for TestFlight: **Actions › iOS app › Run workflow** builds and signs on a GitHub-hosted Mac and uploads to TestFlight. It needs four repository secrets, listed at the top of [`.github/workflows/ios.yml`](.github/workflows/ios.yml): your Apple Team ID and an App Store Connect API key (Admin role) with its key ID and issuer ID. Pull requests that touch `ios/` get a quick unsigned simulator build as a check.

Bundle ID: `com.dbhagat.okay2eat` (in `capacitor.config.json` and the Xcode project). It can't change once the app is in App Store Connect.

## Android app

`android/` is the same Capacitor app for Android, built from the same config and the same `js/native.js`. It opens the live site too, so a Railway deploy updates it without a Play Store release. Inside the Android app:

- **Barcode scanning with Google's ML Kit** (same `@capacitor/barcode-scanner` plugin, `scanningLibrary: 'mlkit'`).
- **Haptics** through the same plugin as iOS.
- **Back button / back gesture** (`@capacitor/app`): closes the open sheet, steps back through setup, returns to Scan, and only then sends the app to the background.
- The "open this in Chrome" banner for in-app browsers stays hidden, since the app's own WebView keeps its storage.

Icon and launch screen are vector drawables drawn from `icons/icon.svg` (`android/app/src/main/res/drawable`), portrait only, minimum Android 8.0.

No Android Studio needed: **Actions › Android app › Run workflow** builds a signed `.apk` (install straight onto a phone) and `.aab` (upload to Google Play) and attaches both to the run. It needs four repository secrets for the upload keystore, listed at the top of [`.github/workflows/android.yml`](.github/workflows/android.yml). Pull requests that touch `android/` get a debug APK build as a check. With Android Studio: `npx cap sync android && npx cap open android`.

Application ID: `com.dbhagat.okay2eat`, which can't change once the app is on Google Play.

## Changing the rules

Add synonyms to the right group in `js/rules.js`: `t` for definite matches (red), `m` for "might come from it" (Extra care), `x` for look-alikes that must not match (e.g. "coconut milk"). Add a test in `tests/rules.test.mjs`, run `npm test`, and bump `VERSION` in `sw.js` so installed phones pick up the change.
