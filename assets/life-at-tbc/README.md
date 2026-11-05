# Life at TBC — carousel photos

Photos for the carousel on `/who-we-are-preview` (trial page, not linked anywhere).

1. Drop photos in this folder: **JPEG** (`.jpg`/`.jpeg`), PNG or WebP. iPhone HEIC must be exported as JPEG first.
2. At least **1000px on the longest edge** — smaller ones are skipped (listed when you run step 3, and in the browser console).
3. Run from the repo root: `node scripts/build-carousel-manifest.mjs`
4. Commit the photos **and** the regenerated `manifest.json`.

- **Order** = filename order. Use plain neutral names — `01-carousel.jpg`, `02-carousel.jpg`, … —
  and **never put people's names in filenames**: the folder and `manifest.json` are public.
- **Alt text** is "Life at Thatcham Baptist Church" for every slide. To describe a specific photo,
  add `captions.json` (no names): `{ "02-carousel.jpg": "Children building with Duplo" }`
- Aim for ~2000px wide, under ~500KB each (export at ~80% JPEG quality) so the page stays fast.
