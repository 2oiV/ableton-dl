# ableton-dl

A tiny, **zero-backend** page that turns an Ableton Live version into a direct download link:

```
https://cdn-downloads.ableton.com/channels/12.4.16/ableton_live_suite_12.4.16_64.zip
```

The page is an animated wordmark plus one elevated card. Every indexed version is a small button — pick one, choose an edition, and copy or open the link. No text prompt, no header, no browsing UI, no framework, no build step, no server-side code.

The whole site is **~25 KB uncompressed / ~8 KB gzipped** across four files, with no external fonts, images, scripts, or runtime requests.

## Material Design 3

The UI uses the Material 3 design language: tonal color roles as design tokens, the Roboto type scale (system fallback, no network request), filled select and URL fields with floating labels and active indicators, small toggle buttons for versions, filled and tonal buttons, an elevated card, and a Snackbar. Interaction details include ink ripples, hover/press state layers, 3px focus rings, M3 shape scale, elevation levels and tokenized motion (100 / 250 / 400 ms).

## Using it

Open `index.html` directly, or serve the folder with any static host:

```bash
python -m http.server 8080
```

Pick a version button (newest is selected by default), choose an edition (Suite / Standard / Intro / Lite), then copy the link or open the download.

## Files

- `index.html` — wordmark + link-builder card
- `assets/styles.css`, `assets/app.js` — M3 tokens, components, motion and logic (pure CSS/JS, no images or libraries)
- `data/builds.js` — a 2.5 KB compact index (URLs are derived from version + edition at runtime); loaded as a script, so the page makes **no runtime requests**
- `data/builds.json` — the same index in verbose form, used by the refresh/check tooling

## Refreshing the index (optional)

```bash
npm run refresh   # scrapes Ableton release notes, HEAD-checks URLs, rewrites data/
npm run check     # sanity-checks the generated data
```

Requires Node 18+. The index only contains Windows 64-bit ZIPs that return HTTP 200 — Ableton doesn't expose macOS DMGs this way without an account, and its CDN sends no CORS headers, so availability can't be checked in the browser at runtime.

Independent tool, not affiliated with Ableton AG. Installers remain subject to Ableton's license terms.
