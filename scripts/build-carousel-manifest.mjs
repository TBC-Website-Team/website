#!/usr/bin/env node
/* Builds assets/life-at-tbc/manifest.json for the photo carousel on
   who-we-are-preview.html.

   Static hosting can't list a folder from the browser, so this script scans
   the folder, reads each image's real pixel size from its file header (no
   dependencies), drops anything too small to show large, and writes the list
   the carousel loads.

   Usage:  node scripts/build-carousel-manifest.mjs
*/
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FOLDER = "assets/life-at-tbc";
const DIR = join(ROOT, FOLDER);
const MIN_LONG_EDGE = 1000; // px — anything smaller looks blurry at carousel size
const CAPTIONS_FILE = "captions.json"; // optional { "file.jpg": "Alt text" }

const SUPPORTED = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const UNSUPPORTED_HINT = {
  ".heic": "HEIC isn't shown by most browsers — export as JPEG",
  ".heif": "HEIF isn't shown by most browsers — export as JPEG",
  ".avif": "AVIF not supported by this carousel — export as JPEG",
  ".gif": "GIF not supported — use JPEG",
  ".bmp": "BMP not supported — use JPEG",
  ".tif": "TIFF not supported — use JPEG",
  ".tiff": "TIFF not supported — use JPEG",
};

/* ---------- Image header parsing ---------- */
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xff) { i++; continue; }            // fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const isSOF = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isSOF) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
function pngSize(buf) {
  if (buf.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function webpSize(buf) {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === "VP8L") {
    const b = buf.readUInt32LE(21);
    return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  return null;
}
function imageSize(buf) {
  return jpegSize(buf) || pngSize(buf) || webpSize(buf);
}

/* ---------- Alt text ----------
   Filenames are NOT used for alt text: they often contain people's names,
   and the manifest is public. Every slide gets the generic alt below unless
   captions.json gives a specific one. */
const DEFAULT_ALT = "Life at Thatcham Baptist Church";

/* ---------- Main ---------- */
function main() {
  if (!existsSync(DIR)) {
    console.log(`[carousel] ${FOLDER}/ does not exist — nothing to do.`);
    return;
  }

  let captions = {};
  const captionsPath = join(DIR, CAPTIONS_FILE);
  if (existsSync(captionsPath)) {
    try { captions = JSON.parse(readFileSync(captionsPath, "utf8")); }
    catch (e) { console.warn(`[carousel] Couldn't read ${CAPTIONS_FILE} (${e.message}) — using filenames for alt text.`); }
  }

  const files = readdirSync(DIR, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => d.name)
    .filter((f) => !f.startsWith(".") && f !== "manifest.json" && f !== CAPTIONS_FILE && f.toLowerCase() !== "readme.md")
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }));

  const photos = [];
  const skipped = [];

  for (const file of files) {
    const ext = extname(file).toLowerCase();
    if (!SUPPORTED.has(ext)) {
      skipped.push({ file, reason: UNSUPPORTED_HINT[ext] || `unsupported file type "${ext || "none"}"` });
      continue;
    }
    let size = null;
    try { size = imageSize(readFileSync(join(DIR, file))); } catch { /* fall through */ }
    if (!size || !size.width || !size.height) {
      skipped.push({ file, reason: "couldn't read image dimensions (corrupt or mislabelled file?)" });
      continue;
    }
    const longEdge = Math.max(size.width, size.height);
    if (longEdge < MIN_LONG_EDGE) {
      skipped.push({ file, width: size.width, height: size.height, reason: `too small — longest edge ${longEdge}px, minimum ${MIN_LONG_EDGE}px` });
      continue;
    }
    photos.push({
      src: `${FOLDER}/${encodeURIComponent(file)}`,
      width: size.width,
      height: size.height,
      alt: (typeof captions[file] === "string" && captions[file].trim()) || DEFAULT_ALT,
    });
  }

  const manifest = { minLongEdge: MIN_LONG_EDGE, photos, skipped };
  writeFileSync(join(DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  console.log(`[carousel] ${photos.length} photo(s) included, ${skipped.length} skipped → ${FOLDER}/manifest.json`);
  for (const p of photos) console.log(`  ✓ ${decodeURIComponent(p.src.split("/").pop())}  ${p.width}×${p.height}${p.alt !== DEFAULT_ALT ? `  alt: "${p.alt}"` : ""}`);
  for (const s of skipped) console.log(`  ✗ ${s.file}  ${s.width ? `${s.width}×${s.height}  ` : ""}${s.reason}`);
}

try { main(); }
catch (e) { console.error("[carousel] Manifest build failed:", e); process.exitCode = 1; }
