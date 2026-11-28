/**
 * Copy Vite build output from dist/ into ratzilla2/ for GitHub Pages deploy.
 * Default base path: / (custom domain blackwater-labs.com). See vite.config.ts.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(root, "dist");
const assetsDir = join(root, "assets");
const cnameSrc = join(root, "CNAME");
const DEFAULT_ARTWORK_DIR = "/Volumes/Simon's HD/CURSOR PORJECTS/Blackwater Artwork/Optimised";
const ARTWORK_COUNT = 4444;

if (!existsSync(distDir)) {
  console.error("Run `npm run build` first — dist/ is missing.");
  process.exit(1);
}

/* Drop previous hashed JS/CSS bundles from assets/. */
if (existsSync(assetsDir)) {
  for (const name of readdirSync(assetsDir)) {
    if (/^index(\.vite)?-[\w-]+\.(js|css)$/.test(name)) {
      unlinkSync(join(assetsDir, name));
    }
  }
}

cpSync(join(distDir, "index.html"), join(root, "index.html"));
cpSync(join(distDir, "404.html"), join(root, "404.html"));

const indexHtml = readFileSync(join(root, "index.html"), "utf8");
if (indexHtml.includes("main.tsx") || indexHtml.includes("/src/")) {
  console.error(
    "ERROR: index.html still references dev source (main.tsx). Build failed.",
  );
  process.exit(1);
}

if (indexHtml.includes("blackwaterinfection")) {
  console.error(
    "ERROR: index.html still references /blackwaterinfection — check vite base path.",
  );
  process.exit(1);
}

console.log("published: index.html, 404.html");

const distAssets = join(distDir, "assets");
if (existsSync(distAssets)) {
  cpSync(distAssets, assetsDir, { recursive: true });
  console.log("published: assets/ (built bundles + static media)");
}

if (existsSync(cnameSrc)) {
  console.log("published: CNAME (custom domain — already at repo root)");
}

const traitsDir = join(distDir, "flex-rats");
if (!existsSync(join(traitsDir, "traits.json"))) {
  console.error("dist/flex-rats/traits.json is missing. The trait file has to ship with the site.");
  process.exit(1);
}
cpSync(traitsDir, join(root, "flex-rats"), { recursive: true });
console.log("published: flex-rats/traits.json");

function artworkSource() {
  const fromEnv = process.env.RAT_ARTWORK_DIR?.trim();
  if (fromEnv) return fromEnv;
  for (const name of [".env.local", ".env"]) {
    const file = join(root, name);
    if (!existsSync(file)) continue;
    const line = readFileSync(file, "utf8")
      .split("\n")
      .find((entry) => entry.startsWith("RAT_ARTWORK_DIR="));
    if (!line) continue;
    const value = line.slice("RAT_ARTWORK_DIR=".length).trim().replace(/^["']|["']$/g, "");
    if (value) return value;
  }
  return DEFAULT_ARTWORK_DIR;
}

function webpCount(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter((name) => name.endsWith(".webp")).length;
}

const artworkDest = join(root, "artwork", "rats");
const artworkSrc = artworkSource();
mkdirSync(artworkDest, { recursive: true });
if (existsSync(artworkSrc)) {
  const copied = spawnSync(
    "rsync",
    ["-a", "--delete", "--include=*.webp", "--exclude=*", `${artworkSrc}/`, `${artworkDest}/`],
    { stdio: "inherit" },
  );
  if (copied.status !== 0) {
    console.error("The Rat pictures could not be copied onto the site.");
    process.exit(copied.status ?? 1);
  }
} else if (webpCount(artworkDest) < ARTWORK_COUNT) {
  console.error("The optimised Rat folder is not available, and the site does not already have the pictures.");
  process.exit(1);
} else {
  console.log("published: artwork source is unplugged, keeping the pictures already on the site");
}

const publishedArtwork = webpCount(artworkDest);
if (publishedArtwork < ARTWORK_COUNT) {
  console.error(`artwork/rats has ${publishedArtwork} pictures. The site needs ${ARTWORK_COUNT}.`);
  process.exit(1);
}
console.log(`published: artwork/rats/ (${publishedArtwork} pictures)`);

const jsMatch = indexHtml.match(/src="([^"]+\.js)"/);

console.log("\n✓ Ready for GitHub Pages. Commit/push these files to repo root:");
console.log("  index.html");
console.log("  404.html");
console.log("  CNAME");
console.log("  assets/   (entire folder)");
console.log("  artwork/rats/   (the Rat pictures)");
console.log("  flex-rats/traits.json");
if (jsMatch) console.log(`\n  Bundle: ${jsMatch[1]}`);
console.log("\n  Do NOT upload index.vite.html or src/ — dev only.");
console.log("  Live URL: https://blackwater-labs.com/\n");
