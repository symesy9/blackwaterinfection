import { readdir, mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ARTWORK = "/Volumes/Simon's HD/CURSOR PORJECTS/Blackwater Artwork";
const SRC = path.join(ARTWORK, "Originals");
const OUT = path.join(ARTWORK, "Optimised");
const TRIAL = path.join(OUT, "_trial");

const SAMPLE_IDS = [1, 111, 222, 307, 444, 600, 777, 888, 1000, 1234, 1500, 1776, 2000, 2222, 2500, 3000, 3333, 3700, 4000, 4444];
const SIZES = [512, 768, 1024];
const QUALITIES = [75, 85, 90];
const SUPPLY = 4444;
const BYTE_BUDGET = 400_000_000;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.isFile() && entry.name !== ".DS_Store") files.push(full);
  }
  return files;
}

export async function indexSources() {
  const files = await walk(SRC);
  const byId = new Map();
  const ignored = [];
  for (const file of files) {
    const base = path.basename(file);
    const ext = path.extname(base).toLowerCase();
    const stem = base.slice(0, -ext.length);
    if (!/^\d+$/.test(stem)) {
      ignored.push(path.relative(SRC, file));
      continue;
    }
    const tokenId = Number(stem);
    if (tokenId < 1 || tokenId > SUPPLY) {
      ignored.push(path.relative(SRC, file));
      continue;
    }
    const size = (await stat(file)).size;
    const current = byId.get(tokenId);
    if (!current || size > current.bytes) {
      byId.set(tokenId, { tokenId, file, bytes: size, ext });
    }
  }
  const missing = [];
  for (let id = 1; id <= SUPPLY; id += 1) {
    if (!byId.has(id)) missing.push(id);
  }
  if (missing.length) {
    throw new Error(`Missing ${missing.length} token ids, first ${missing.slice(0, 12).join(",")}`);
  }
  const sources = [...byId.values()].sort((a, b) => a.tokenId - b.tokenId);
  return { sources, ignored };
}

async function encode(input, output, size, quality) {
  await mkdir(path.dirname(output), { recursive: true });
  await sharp(input)
    .rotate()
    .resize(size, size, { fit: "inside", withoutEnlargement: true })
    .webp({
      quality,
      alphaQuality: quality,
      effort: 6,
      smartSubsample: true,
    })
    .toFile(output);
  return (await stat(output)).size;
}

async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index], index);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export async function runSample() {
  const { sources } = await indexSources();
  const byId = new Map(sources.map((source) => [source.tokenId, source]));
  const chosen = SAMPLE_IDS.map((id) => {
    const source = byId.get(id);
    if (!source) throw new Error(`Sample token ${id} is missing`);
    return source;
  });
  const variants = [];
  for (const size of SIZES) {
    for (const quality of QUALITIES) variants.push({ size, quality });
  }
  variants.push({ size: 1024, quality: 70 }, { size: 1024, quality: 72 });

  const rows = [];
  for (const source of chosen) {
    const meta = await sharp(source.file).metadata();
    const row = {
      tokenId: source.tokenId,
      originalBytes: source.bytes,
      ext: source.ext,
      width: meta.width,
      height: meta.height,
      hasAlpha: Boolean(meta.hasAlpha),
      format: meta.format,
      variants: {},
    };
    for (const variant of variants) {
      const output = path.join(TRIAL, `${variant.size}-q${variant.quality}`, `${source.tokenId}.webp`);
      row.variants[`${variant.size}-q${variant.quality}`] = await encode(source.file, output, variant.size, variant.quality);
    }
    rows.push(row);
    console.log(`sample ${source.tokenId} ${source.ext} ${meta.width}x${meta.height} ${source.bytes}`);
  }

  const summary = [];
  for (const key of Object.keys(rows[0].variants)) {
    const sizes = rows.map((row) => row.variants[key]).sort((a, b) => a - b);
    const avg = average(sizes);
    const projected = Math.round(avg * SUPPLY);
    summary.push({
      key,
      average: Math.round(avg),
      min: sizes[0],
      median: sizes[Math.floor(sizes.length / 2)],
      max: sizes.at(-1),
      projectedBytes: projected,
      projectedMb: Number((projected / 1_000_000).toFixed(1)),
      underBudget: projected < BYTE_BUDGET,
    });
  }
  const originalAvg = average(rows.map((row) => row.originalBytes));
  const report = {
    sampleCount: rows.length,
    originalAverage: Math.round(originalAvg),
    originalProjectedBytes: Math.round(originalAvg * SUPPLY),
    byteBudget: BYTE_BUDGET,
    variants: summary,
    rows,
  };
  await mkdir(TRIAL, { recursive: true });
  await writeFile(path.join(TRIAL, "sample-report.json"), JSON.stringify(report, null, 2));
  for (const item of summary) {
    console.log(
      `${item.key} avg ${item.average} proj ${item.projectedMb} MB ${item.underBudget ? "UNDER" : "OVER"}`,
    );
  }
  await writeDetailSheets(chosen);
  return report;
}

async function writeDetailSheets(chosen) {
  const wanted = [1, 3000].filter((id) => chosen.some((source) => source.tokenId === id));
  for (const tokenId of wanted) {
    const source = chosen.find((item) => item.tokenId === tokenId);
    const panels = [
      { label: "original", file: source.file },
      { label: "1024 q70", file: path.join(TRIAL, "1024-q70", `${tokenId}.webp`) },
      { label: "1024 q72", file: path.join(TRIAL, "1024-q72", `${tokenId}.webp`) },
      { label: "1024 q75", file: path.join(TRIAL, "1024-q75", `${tokenId}.webp`) },
      { label: "768 q85", file: path.join(TRIAL, "768-q85", `${tokenId}.webp`) },
      { label: "512 q85", file: path.join(TRIAL, "512-q85", `${tokenId}.webp`) },
    ];
    const tiles = [];
    for (const panel of panels) {
      const meta = await sharp(panel.file).metadata();
      const width = Math.round(meta.width * 0.62);
      const height = Math.round(meta.height * 0.3);
      const left = Math.round((meta.width - width) / 2);
      const top = Math.round(meta.height * 0.18);
      tiles.push(
        await sharp(panel.file)
          .extract({ left, top, width, height })
          .resize(340, 150, { fit: "cover" })
          .png()
          .toBuffer(),
      );
    }
    const sheet = sharp({
      create: { width: 340 * tiles.length, height: 150, channels: 3, background: "#000000" },
    });
    await sheet
      .composite(tiles.map((input, index) => ({ input, left: index * 340, top: 0 })))
      .png()
      .toFile(path.join(TRIAL, `${tokenId}-detail.png`));
  }
}

export async function convertAll(size, quality) {
  const { sources, ignored } = await indexSources();
  const before = new Map();
  for (const source of sources) {
    const info = await stat(source.file);
    before.set(source.file, `${info.size}:${info.mtimeMs}`);
  }
  let done = 0;
  const outputs = await mapPool(sources, 4, async (source) => {
    const output = path.join(OUT, `${source.tokenId}.webp`);
    const bytes = await encode(source.file, output, size, quality);
    done += 1;
    if (done % 200 === 0 || done === sources.length) console.log(`converted ${done}/${sources.length}`);
    return { tokenId: source.tokenId, originalBytes: source.bytes, outputBytes: bytes, ext: source.ext };
  });
  for (const source of sources) {
    const info = await stat(source.file);
    if (`${info.size}:${info.mtimeMs}` !== before.get(source.file)) {
      throw new Error(`Original changed during convert: ${source.file}`);
    }
  }
  const originalBytes = outputs.reduce((sum, row) => sum + row.originalBytes, 0);
  const outputBytes = outputs.reduce((sum, row) => sum + row.outputBytes, 0);
  const report = {
    size,
    quality,
    effort: 6,
    count: outputs.length,
    originalBytes,
    outputBytes,
    reductionPercent: Number((100 * (1 - outputBytes / originalBytes)).toFixed(2)),
    ignoredDuplicates: ignored,
  };
  await writeFile(path.join(OUT, "conversion-report.json"), JSON.stringify(report, null, 2));
  console.log(
    `done count ${report.count} original ${report.originalBytes} output ${report.outputBytes} reduction ${report.reductionPercent}%`,
  );
  return report;
}

export async function verifyAll(size) {
  const files = (await readdir(OUT)).filter((name) => /^\d+\.webp$/.test(name));
  const ids = files.map((name) => Number(name.replace(/\.webp$/, "")));
  const missing = [];
  const idSet = new Set(ids);
  for (let id = 1; id <= SUPPLY; id += 1) {
    if (!idSet.has(id)) missing.push(id);
  }
  const extra = ids.filter((id) => id < 1 || id > SUPPLY);
  if (missing.length || extra.length || files.length !== SUPPLY) {
    throw new Error(`Count check failed files=${files.length} missing=${missing.length} extra=${extra.length}`);
  }
  let unreadable = 0;
  let wrongSize = 0;
  await mapPool(files, 6, async (name) => {
    const file = path.join(OUT, name);
    try {
      const { info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
      if (info.width < 1 || info.height < 1 || info.width > size || info.height > size) wrongSize += 1;
      if (info.width !== info.height) wrongSize += 1;
    } catch {
      unreadable += 1;
    }
  });
  if (unreadable || wrongSize) {
    throw new Error(`Read check failed unreadable=${unreadable} wrongSize=${wrongSize}`);
  }
  const outputBytes = (await Promise.all(files.map(async (name) => (await stat(path.join(OUT, name))).size))).reduce(
    (sum, sizeBytes) => sum + sizeBytes,
    0,
  );
  console.log(`verified ${files.length} readable square webp <= ${size}px total ${outputBytes} bytes`);
  return { count: files.length, outputBytes, unreadable, wrongSize };
}

const command = process.argv[2];
if (command === "sample") {
  await runSample();
} else if (command === "convert") {
  const size = Number(process.argv[3]);
  const quality = Number(process.argv[4]);
  if (![512, 768, 1024].includes(size) || quality < 1 || quality > 100) {
    throw new Error("Usage: convert <512|768|1024> <quality>");
  }
  await convertAll(size, quality);
} else if (command === "verify") {
  await verifyAll(Number(process.argv[3] || 1024));
} else if (command) {
  throw new Error(`Unknown command ${command}`);
}
