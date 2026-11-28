import { readdirSync, readFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { SEALED_DESCRIPTION, SEALED_IMAGE_CID, SEALED_NAME } from "../src/constants.ts";
import { createRelease } from "../src/release.ts";
import { unexpectedMetadataNames } from "../src/safety.ts";
import { contractTokenUri } from "../src/tokenUri.ts";
import { fixtureSnapshot, range, RELEASED_AT } from "./helpers.ts";

const repoRoot = join(import.meta.dirname, "../../..");
const probeDir = fileURLToPath(new URL("../fixtures/ipfs-directory-probe", import.meta.url));

describe("local reveal rehearsal", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  it("rejects a later supply instead of revealing every token minted so far", () => {
    const dir = mkdtempSync(join(tmpdir(), "bw-rehearsal-"));
    dirs.push(dir);
    const ids = range(1, 700);
    const outcome = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-600"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(ids, {
        crossing: { supplyBeforeBlock: 698, supplyAtBlock: 700 },
      }),
      approve: true,
      releasedAt: RELEASED_AT,
    });
    expect(outcome.productionReady).toBe(false);
    expect(outcome.manifest).toBeNull();
    expect(outcome.message).toMatch(/after the first block/);
    expect(outcome.message).toMatch(/latest supply/);
  });

  it("rejects 599 mints before any metadata is written", () => {
    const dir = mkdtempSync(join(tmpdir(), "bw-rehearsal-"));
    dirs.push(dir);
    const outcome = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-600"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(range(1, 599)),
      approve: true,
      releasedAt: RELEASED_AT,
    });
    expect(outcome.productionReady).toBe(false);
    expect(outcome.manifest).toBeNull();
    expect(outcome.message).toMatch(/599/);
    expect(outcome.message).toMatch(/600/);
  });

  it("rejects extra, nested, and wrongly named metadata entries", () => {
    expect(unexpectedMetadataNames([
      { name: "1", isFile: true },
      { name: "4444", isFile: true },
    ])).toEqual([]);
    expect(unexpectedMetadataNames([
      { name: "1", isFile: true },
      { name: "1.json", isFile: true },
      { name: "metadata", isFile: false },
      { name: "0", isFile: true },
      { name: "4445", isFile: true },
    ])).toEqual(["1.json", "metadata", "0", "4445"]);
  });

  it("keeps the two-file IPFS probe fictional and extensionless", () => {
    const names = readdirSync(probeDir).filter((name) => name !== "README.txt");
    expect(names.sort()).toEqual(["1", "2"]);
    for (const name of names) {
      expect(name.endsWith(".json")).toBe(false);
      const text = readFileSync(join(probeDir, name), "utf8");
      const parsed = JSON.parse(text) as { name?: string; description?: string; image?: string; attributes?: unknown };
      expect(parsed.name).toMatch(/IPFS directory probe/);
      expect(parsed.description).toMatch(/Not Blackwater/);
      expect(parsed.image).toBeUndefined();
      expect(parsed.attributes).toBeUndefined();
      expect(text).not.toContain("Rotjaw");
      expect(text).not.toContain("Scrapjack");
      expect(text).not.toContain(SEALED_NAME);
      expect(text).not.toContain(SEALED_DESCRIPTION);
      expect(text).not.toContain(SEALED_IMAGE_CID);
    }
  });

  it("requires the directory slash before a token id is appended", () => {
    const directory = "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/";
    const file = directory.slice(0, -1);
    expect(contractTokenUri(file, 307)).toBe(file);
    expect(contractTokenUri(directory, 307)).toBe(`${directory}307`);
    expect(contractTokenUri(directory, 4444).endsWith(".json")).toBe(false);
  });
});
