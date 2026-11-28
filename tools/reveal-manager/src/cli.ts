import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { captureMintSnapshot, createViemChainReader } from "./chainSnapshot.ts";
import { canonicalJson } from "./canonicalJson.ts";
import { REVEAL_STAGES } from "./constants.ts";
import { importCollection } from "./importCollection.ts";
import { assertLocalOutputPath } from "./paths.ts";
import { buildPreviewHtml, PREVIEW_HOST, startPreviewServer } from "./preview.ts";
import { startAdminServer } from "./adminServer.ts";
import { applyArtworkCids, createRelease, recheckRelease, reloadRelease } from "./release.ts";

export const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));

type Flags = Record<string, string | boolean>;

function parseFlags(args: string[]): Flags {
  const flags: Flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (!arg.startsWith("--")) throw new Error(`Unexpected argument ${arg}`);
    const key = arg.slice(2);
    const next = args[i + 1];
    if (next === undefined || next.startsWith("--")) flags[key] = true;
    else {
      flags[key] = next;
      i += 1;
    }
  }
  return flags;
}

function text(flags: Flags, key: string): string | undefined {
  const value = flags[key];
  return typeof value === "string" ? value : undefined;
}

function required(flags: Flags, key: string): string {
  const value = text(flags, key);
  if (!value) throw new Error(`Missing --${key}`);
  return value;
}

function help(): string {
  return `Blackwater Rats staged reveal manager (local only)

Preparing a release writes files on this machine. It does not upload them,
call setBaseURI, or change the live collection.

Commands:
  validate [--images <dir>] [--metadata <dir>] [--csv <file>] [--out <report.json>]
  snapshot --block <number> --out <snapshot.json> [--from-block <number>]
  release --stage <milestone-600|milestone-1111|milestone-1550|milestone-2222|milestone-2550|milestone-3333|milestone-3550|milestone-4444>
          --snapshot <file> [--images <dir>] [--metadata <dir>] [--csv <file>] --out <dir>
          --released-at <ISO> --approve [--prior <manifest.json>]
          [--sealed-image-cid <cid>] [--revealed-art-cid <cid>] [--metadata-cid <cid>]
  apply-cids --release <dir> [--images <dir>] [--metadata <dir>] [--csv <file>]
          [--sealed-image-cid <cid>] [--revealed-art-cid <cid>] [--metadata-cid <cid>]
  check --release <dir> [--images <dir>] [--metadata <dir>] [--csv <file>]
  preview --release <dir> [--serve]
  admin [--port <number>]

Stages: ${REVEAL_STAGES.map((stage) => `${stage.id} (${stage.mintedAtLeast})`).join(", ")}
Preview and admin servers bind ${PREVIEW_HOST} only. The admin does not approve releases or upload files.
`;
}

export async function run(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help") {
    console.log(help());
    return 0;
  }
  const flags = parseFlags(rest);

  if (command === "validate") {
    const report = importCollection({
      imagesDir: text(flags, "images"),
      metadataDir: text(flags, "metadata"),
      csvPath: text(flags, "csv"),
    });
    const body = canonicalJson({
      status: report.status,
      imageExtension: report.imageExtension,
      imageMode: report.imageMode,
      issues: report.issues,
      audit: report.audit,
      overrides: report.overrides,
    });
    const out = text(flags, "out");
    if (out) {
      assertLocalOutputPath(REPO_ROOT, out);
      writeFileSync(out, body);
    }
    console.log(body);
    return report.status === "PASS" ? 0 : 1;
  }

  if (command === "snapshot") {
    const block = BigInt(required(flags, "block"));
    const out = required(flags, "out");
    assertLocalOutputPath(REPO_ROOT, out);
    const fromBlock = text(flags, "from-block");
    const rpcUrl = process.env.ETHEREUM_RPC_URL?.trim() || "https://ethereum.publicnode.com";
    const snapshot = await captureMintSnapshot(
      createViemChainReader(rpcUrl),
      block,
      fromBlock ? BigInt(fromBlock) : undefined,
    );
    writeFileSync(out, canonicalJson(snapshot));
    const crossing = snapshot.crossing
      ? ` Supply before this block: ${snapshot.crossing.supplyBeforeBlock}. Supply at this block: ${snapshot.crossing.supplyAtBlock}.`
      : "";
    console.log(`Wrote ${snapshot.mintedTokenIds.length} minted token ids at block ${snapshot.blockNumber} ${snapshot.blockHash}.${crossing}`);
    return 0;
  }

  if (command === "release") {
    const snapshot = JSON.parse(readFileSync(required(flags, "snapshot"), "utf8")) as unknown;
    const outcome = createRelease({
      repoRoot: REPO_ROOT,
      outDir: required(flags, "out"),
      stageId: required(flags, "stage"),
      snapshot,
      imagesDir: text(flags, "images"),
      metadataDir: text(flags, "metadata"),
      csvPath: text(flags, "csv"),
      priorManifestPath: text(flags, "prior"),
      approve: flags.approve === true || flags["approve-initial"] === true,
      sealedImageCid: text(flags, "sealed-image-cid"),
      revealedArtCid: text(flags, "revealed-art-cid"),
      metadataDirectoryCid: text(flags, "metadata-cid"),
      releasedAt: required(flags, "released-at"),
    });
    console.log(outcome.message);
    return outcome.productionReady ? 0 : 1;
  }

  if (command === "apply-cids") {
    const outcome = applyArtworkCids({
      repoRoot: REPO_ROOT,
      outDir: required(flags, "release"),
      imagesDir: text(flags, "images"),
      metadataDir: text(flags, "metadata"),
      csvPath: text(flags, "csv"),
      sealedImageCid: text(flags, "sealed-image-cid"),
      revealedArtCid: text(flags, "revealed-art-cid"),
      metadataDirectoryCid: text(flags, "metadata-cid"),
    });
    console.log(outcome.message);
    return outcome.productionReady ? 0 : 1;
  }

  if (command === "check") {
    const outcome = recheckRelease({
      repoRoot: REPO_ROOT,
      outDir: required(flags, "release"),
      imagesDir: text(flags, "images"),
      metadataDir: text(flags, "metadata"),
      csvPath: text(flags, "csv"),
    });
    console.log(outcome.message);
    if (outcome.manifest) {
      for (const item of outcome.manifest.safety.checks) {
        console.log(`${item.pass ? "PASS" : "FAIL"}  ${item.id}  ${item.detail}`);
      }
    }
    return outcome.productionReady ? 0 : 1;
  }

  if (command === "preview") {
    const outDir = required(flags, "release");
    const manifest = reloadRelease(outDir);
    const sealedId = manifest.sealedTokenIds[0];
    const revealedId = manifest.revealedTokenIds[0];
    const html = buildPreviewHtml(manifest, {
      sealed: sealedId ? readFileSync(join(outDir, "metadata", String(sealedId)), "utf8") : "",
      revealed: revealedId ? readFileSync(join(outDir, "metadata", String(revealedId)), "utf8") : "",
    });
    const previewPath = join(outDir, "preview.html");
    writeFileSync(previewPath, html);
    console.log(previewPath);
    if (flags.serve === true) {
      const server = await startPreviewServer(html);
      console.log(`Preview only on ${server.url}`);
      await new Promise<void>((resolve) => {
        process.once("SIGINT", () => {
          void server.close().then(() => resolve());
        });
      });
    }
    return 0;
  }

  if (command === "admin") {
    const portText = text(flags, "port");
    const port = portText === undefined ? 4180 : Number(portText);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--port must be an integer from 0 to 65535.");
    const server = await startAdminServer({ repoRoot: REPO_ROOT, port });
    console.log(`Reveal Admin ${server.url}`);
    console.log("Local only. This dashboard does not upload, approve, or send transactions.");
    await new Promise<void>((resolve) => {
      process.once("SIGINT", () => {
        void server.close().then(() => resolve());
      });
    });
    return 0;
  }

  console.log(help());
  return 1;
}

export async function main(): Promise<void> {
  const code = await run(process.argv.slice(2));
  process.exit(code);
}

const invoked = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invoked) {
  void main();
}
