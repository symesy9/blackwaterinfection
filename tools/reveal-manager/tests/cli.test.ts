import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run } from "../src/cli.ts";
import { assertLocalOutputPath } from "../src/paths.ts";
import { PREVIEW_HOST, startPreviewServer } from "../src/preview.ts";
import { buildPreviewHtml } from "../src/preview.ts";
import type { ReleaseManifest } from "../src/release.ts";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const toolRoot = join(repoRoot, "tools", "reveal-manager", "src");

describe("local reveal manager boundaries", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  it("does not write into the public website and does not send transactions", () => {
    expect(() => assertLocalOutputPath(repoRoot, join(repoRoot, "public", "reveal"))).toThrow(/public/);
    expect(() => assertLocalOutputPath(repoRoot, join(repoRoot, "assets", "meta"))).toThrow(/assets/);
    const source = readdirSync(toolRoot)
      .filter((name) => name.endsWith(".ts"))
      .map((name) => readFileSync(join(toolRoot, name), "utf8"))
      .join("\n");
    expect(source).not.toContain("writeContract");
    expect(source).not.toContain("setBaseURI(");
    expect(source).not.toContain("supabase");
    expect(source).not.toContain("PRIVATE_KEY");
    const app = readFileSync(join(repoRoot, "src", "App.tsx"), "utf8");
    const nav = readFileSync(join(repoRoot, "src", "lib", "navigation.ts"), "utf8");
    expect(app).not.toContain("reveal-manager");
    expect(nav).not.toContain("/reveal");
    expect(readFileSync(join(repoRoot, ".gitignore"), "utf8")).toContain("tools/reveal-manager/output/");
  });

  it("serves the preview only on localhost", async () => {
    const manifest = {
      milestone: { label: "Initial reveal" },
      productionReady: false,
      collectionContract: "0xB394A57c86317D7678B3f92154edc62648C750a0",
      chainId: 1,
      snapshot: { blockNumber: 1, blockHash: "0xabc" },
      revealedTokenIds: [2],
      sealedTokenIds: [1],
      eligibleTokenIds: [2],
      safety: { status: "FAIL", checks: [{ id: "artwork-cids", pass: false, detail: "missing" }] },
    } as ReleaseManifest;
    const html = buildPreviewHtml(manifest, { sealed: "{}", revealed: "{}" });
    const server = await startPreviewServer(html);
    expect(server.url.startsWith(`http://${PREVIEW_HOST}:`)).toBe(true);
    const response = await fetch(server.url);
    const body = await response.text();
    expect(body).toContain("not the public website");
    expect(body).toContain("FAIL");
    await server.close();
  });

  it("validate exits non-zero when the collection is incomplete", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bw-cli-"));
    dirs.push(dir);
    writeFileSync(join(dir, "1.png"), "x");
    const code = await run(["validate", "--images", dir, "--metadata", dir]);
    expect(code).toBe(1);
    expect(await run(["help"])).toBe(0);
  });
});
