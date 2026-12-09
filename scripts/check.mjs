/** Sanity-check the generated build index. Run: node scripts/check.mjs */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(await readFile(path.join(root, "data", "builds.json"), "utf8"));
const problems = [];
const seen = new Set();

if (!Array.isArray(data.versions) || !data.versions.length) problems.push("no versions");
for (const v of data.versions) {
  if (seen.has(v.version)) problems.push(`duplicate version ${v.version}`);
  seen.add(v.version);
  if (!/^\d+(\.\d+){1,3}$/.test(v.version)) problems.push(`bad version ${v.version}`);
  if (v.date && !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) problems.push(`bad date ${v.date}`);
  if (!v.downloads || !Object.keys(v.downloads).length) problems.push(`${v.version}: no downloads`);
  for (const [edition, d] of Object.entries(v.downloads || {})) {
    const expected = `${data.cdn}/${v.version}/ableton_live_${edition}_${v.version}_64.zip`;
    if (d.url !== expected) problems.push(`${v.version}/${edition}: unexpected URL`);
    if (!d.bytes || d.bytes < 10_000_000) problems.push(`${v.version}/${edition}: suspicious size`);
  }
}

const majors = [...new Set(data.versions.map((v) => v.major))].sort((a, b) => b - a);
const links = data.versions.reduce((n, v) => n + Object.keys(v.downloads).length, 0);
const js = await readFile(path.join(root, "data", "builds.js"), "utf8");
const match = /^window\.ABLETON_BUILDS=(.*);\s*$/.exec(js);
if (!match) {
  problems.push("builds.js missing global");
} else {
  const compact = JSON.parse(match[1]);
  if (compact.c !== data.cdn || compact.v.length !== data.versions.length) {
    problems.push("compact data out of sync with builds.json");
  }
  data.versions.forEach((v, i) => {
    const expected = JSON.stringify([v.date, ...data.editions.map((e) => v.downloads[e]?.bytes || 0)]);
    const got = JSON.stringify(compact.v[i]?.slice(1));
    if (compact.v[i]?.[0] !== v.version || got !== expected) {
      problems.push(`compact data mismatch at ${v.version}`);
    }
  });
}

console.log(`versions: ${data.versions.length}`);
console.log(`links:    ${links}`);
console.log(`majors:   ${majors.join(", ")}`);
console.log(`indexed:  ${data.generatedAt}`);
console.log(`site data: ${Buffer.byteLength(js)} bytes`);
if (problems.length) {
  console.error(`\nFAILED (${problems.length}):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("\nAll checks passed.");
