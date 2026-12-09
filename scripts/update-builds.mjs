/**
 * Refresh data/builds.json from Ableton's public release notes.
 *
 * This is a DEVELOPMENT-TIME script only. The published site is 100% static:
 * no server, no API, no runtime requests to Ableton.
 *
 * Usage:  node scripts/update-builds.mjs
 *
 * What it does:
 *  1. Downloads the release-notes pages for Live 12, 11, 10, 9 and 8.
 *  2. Extracts every version number and its release date.
 *  3. Builds the canonical CDN URL for each edition (Windows 64-bit ZIP).
 *  4. HEAD-checks each URL so the manifest only contains builds that exist.
 */

import { writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "builds.json");
const OUT_JS = path.join(ROOT, "data", "builds.js");

const PAGES = [
  { major: 12, url: "https://www.ableton.com/en/release-notes/" },
  { major: 11, url: "https://www.ableton.com/en/release-notes/live-11/" },
  { major: 10, url: "https://www.ableton.com/en/release-notes/live-10/" },
  { major: 9, url: "https://www.ableton.com/en/release-notes/live-9/" },
  { major: 8, url: "https://www.ableton.com/en/release-notes/live-8/" },
];

const EDITIONS = ["suite", "standard", "intro", "lite"];
const CDN = "https://cdn-downloads.ableton.com/channels";
const UA = "Mozilla/5.0 (compatible; ableton-dl-build-index/1.0)";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchText(url, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "text/html" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      if (i === attempts - 1) throw err;
      await sleep(1000 * (i + 1));
    }
  }
}

const MONTHS = {
  January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
  July: 6, August: 7, September: 8, October: 9, November: 10, December: 11,
};

/** "October 30, 2026" -> "2026-10-30" (parsed in UTC, no TZ drift). */
function parseDate(text) {
  const m = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec((text || "").trim());
  if (!m || MONTHS[m[1]] === undefined) return null;
  return new Date(Date.UTC(Number(m[3]), MONTHS[m[1]], Number(m[2]))).toISOString().slice(0, 10);
}

/** Parse the release-notes HTML into [{ version, date }], newest first. */
function parseVersions(html) {
  const versions = [];
  const blockRe = /<div class="release-notes" id="live-[\d]+">([\s\S]*?)(?=<div class="release-notes" id=|$)/g;
  let block;
  while ((block = blockRe.exec(html)) !== null) {
    const vm = /<h2 class="">\s*([\d.]+)\s*Release Notes/.exec(block[1]);
    if (!vm) continue;
    const di = block[1].indexOf('<div class="release_note_text">');
    const head = di === -1 ? "" : block[1].slice(di, di + 600);
    const dm = /\b([A-Z][a-z]+\s+\d{1,2},\s*\d{4})\b/.exec(head);
    versions.push({ version: vm[1].trim(), date: parseDate(dm?.[1]) });
  }
  // Keep the highest occurrence of each version (pages sometimes repeat).
  const byVersion = new Map();
  for (const v of versions) if (!byVersion.has(v.version)) byVersion.set(v.version, v);
  return [...byVersion.values()].sort((a, b) =>
    b.version.localeCompare(a.version, undefined, { numeric: true })
  );
}

function buildUrl(version, edition) {
  return `${CDN}/${version}/ableton_live_${edition}_${version}_64.zip`;
}

/** HEAD-check a URL. Returns { ok, size } — never throws. */
async function probe(url, attempts = 2) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        method: "HEAD",
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(20_000),
      });
      const size = Number(res.headers.get("content-length")) || null;
      if (res.ok) return { ok: true, size };
      return { ok: false, size: null };
    } catch (err) {
      if (i === attempts - 1) return { ok: false, size: null, error: String(err) };
      await sleep(400 * (i + 1));
    }
  }
  return { ok: false, size: null };
}

/** Tiny concurrency-limited map. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++;
        results[i] = await fn(items[i], i);
      }
    })
  );
  return results;
}

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

async function main() {
  const pages = await Promise.all(PAGES.map(async (p) => ({ ...p, html: await fetchText(p.url) })));

  const seen = new Set();
  const all = [];
  for (const page of pages) {
    for (const v of parseVersions(page.html)) {
      if (seen.has(v.version)) continue;
      seen.add(v.version);
      all.push({ ...v, major: Number(v.version.split(".")[0]) });
    }
  }
  all.sort((a, b) => compareVersions(b.version, a.version));
  console.log(`Found ${all.length} versions in release notes.`);

  // Build the full check list: every version × every edition.
  const jobs = [];
  for (const v of all) for (const e of EDITIONS) jobs.push({ version: v.version, edition: e });

  let done = 0;
  const checks = await mapLimit(jobs, 8, async (job) => {
    const url = buildUrl(job.version, job.edition);
    const result = await probe(url);
    done++;
    if (done % 40 === 0) console.log(`  checked ${done}/${jobs.length}`);
    return { ...job, url, ...result };
  });

  const byVersion = new Map(all.map((v) => [v.version, { ...v, downloads: {} }]));
  for (const c of checks) {
    if (!c.ok) continue;
    byVersion.get(c.version).downloads[c.edition] = {
      url: c.url,
      bytes: c.size,
    };
  }

  // Drop versions with no public installer at all.
  const versions = [...byVersion.values()].filter((v) => Object.keys(v.downloads).length > 0);
  const payload = {
    generatedAt: new Date().toISOString(),
    source: "https://www.ableton.com/en/release-notes/",
    cdn: CDN,
    downloadsNote: "Public Windows 64-bit ZIP installers. Other platforms require an Ableton account.",
    editions: EDITIONS,
    versions,
  };

  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(payload) + "\n", "utf8");

  // The site uses a compact twin: URLs are derived from version + edition,
  // so only dates and file sizes need storing. Loaded as a script, no fetch().
  const compact = {
    c: payload.cdn,
    e: editions,
    g: payload.generatedAt,
    v: versions.map((v) => [v.version, v.date, ...editions.map((e) => v.downloads[e]?.bytes || 0)]),
  };
  await writeFile(OUT_JS, `window.ABLETON_BUILDS=${JSON.stringify(compact)};\n`, "utf8");

  const links = versions.reduce((n, v) => n + Object.keys(v.downloads).length, 0);
  console.log(`Wrote ${versions.length} versions, ${links} verified links.`);
  console.log(`  ${OUT}\n  ${OUT_JS}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
