# Okay2Eat

Scan a food barcode with your phone's camera and see at a glance whether it's okay for **you** to eat.

You keep a personal block list (allergies, religious or dietary rules). Okay2Eat looks the product up in [Open Food Facts](https://world.openfoodfacts.org) and shows one of two results:

- **Red, "Don't eat this"**, naming the blocked ingredients it found.
- **Green, "Good to eat"**. Anything uncertain (a "may contain traces" warning, or an additive like E471 or "natural flavouring" that *can* come from something you avoid) shows as a small **Extra care** note inside the green result. There's no third colour.

If a product isn't in Open Food Facts, take a photo of the ingredients (read on the phone with Tesseract OCR) or type them in. The phone remembers them for that barcode next time.

There's a one-tap **BAPS / sattvic** preset (no onion, garlic, egg, gelatin, meat, fish, shellfish/oysters, alcohol; dairy allowed) plus presets for top allergens, EU 14, halal, kosher, no beef, vegetarian, vegan and Jain.

## No AI, no accounts

Everything runs in the browser with plain rules: synonym lists, E-numbers and "may contain" parsing in [`js/rules.js`](js/rules.js). No AI API is called. The block list and saved products live in the phone's `localStorage`. The only network calls are the Open Food Facts lookup (just the barcode number) and, the first time someone uses a label photo, downloading the Tesseract OCR engine from jsDelivr.

## How it's built

Plain HTML, CSS and ES modules, no build step.

| Path | What it is |
| --- | --- |
| `index.html`, `css/`, `js/app.js` | The app UI, camera scanner, Open Food Facts lookup, label photo/paste fallback |
| `js/rules.js` | Ingredient groups, synonyms, presets and the red/green matcher |
| `vendor/` | [barcode-detector](https://github.com/Sec-ant/barcode-detector) polyfill + ZXing WebAssembly (MIT), used where the browser has no native `BarcodeDetector` (iPhone Safari, desktop Firefox/Safari) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable PWA, works offline for saved products |
| `server.js` | Zero-dependency static server for Railway (listens on `$PORT`) |
| `tests/` | Matcher tests (`npm test`) |

## Run locally

```sh
npm test     # matcher tests
npm start    # http://localhost:8080
```

The camera needs HTTPS (or `localhost`). To test on a phone, use the deployed URL.

## Deploy

Railway: connect this repo; it runs `npm start` (`node server.js`). Any static host also works, since the app is just files.

## Changing the rules

Add synonyms to the right group in `js/rules.js`: `t` for definite matches (red), `m` for "might come from it" (Extra care), `x` for look-alikes that must not match (e.g. "coconut milk"). Add a test in `tests/rules.test.mjs`, run `npm test`, and bump `VERSION` in `sw.js` so installed phones pick up the change.
