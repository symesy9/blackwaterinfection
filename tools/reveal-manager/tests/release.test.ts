import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRelease } from "../src/release.ts";
import { REVEAL_STAGES, SEALED_NAME } from "../src/constants.ts";
import {
  ART_CID,
  fixtureSnapshot,
  METADATA_CID,
  range,
  RELEASED_AT,
  SEALED_CID,
  writeCollection,
} from "./helpers.ts";

const repoRoot = join(import.meta.dirname, "../../..");

function readToken(outDir: string, id: number): Record<string, unknown> {
  return JSON.parse(readFileSync(join(outDir, "metadata", String(id)), "utf8")) as Record<string, unknown>;
}

describe("staged releases", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  function temp(): string {
    const dir = mkdtempSync(join(tmpdir(), "bw-release-"));
    dirs.push(dir);
    return dir;
  }

  const mintedCount = (threshold: number): number[] => {
    const ids = new Set<number>([4000]);
    let next = 1;
    while (ids.size < threshold) {
      ids.add(next);
      next += 1;
    }
    return [...ids].sort((a, b) => a - b);
  };
  const at527 = mintedCount(527);

  it("uses the eight confirmed supply thresholds and requires approval for each", () => {
    expect(REVEAL_STAGES.map((stage) => stage.mintedAtLeast)).toEqual([
      527, 1111, 1550, 2222, 2550, 3333, 3550, 4444,
    ]);
    expect(REVEAL_STAGES.every((stage) => stage.requiresApproval)).toBe(true);
    expect(at527).toHaveLength(527);
    expect(at527).toContain(4000);
    expect(at527).not.toContain(527);
  });

  it("reveals non-sequential minted ids and keeps later mints sealed", () => {
    const dir = temp();
    const collection = writeCollection(join(dir, "collection"));
    const out = join(dir, "initial");
    const outcome = createRelease({
      repoRoot,
      outDir: out,
      stageId: "milestone-527",
      snapshot: fixtureSnapshot(at527),
      ...collection,
      approve: true,
      sealedImageCid: SEALED_CID,
      revealedArtCid: ART_CID,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    });
    expect(outcome.productionReady).toBe(true);
    expect(outcome.manifest?.revealedTokenIds).toContain(4000);
    expect(outcome.manifest?.revealedTokenIds).not.toContain(527);
    expect(outcome.manifest?.sealedTokenIds).toHaveLength(4444 - 527);
    expect(readToken(out, 4000).attributes).toEqual([
      { trait_type: "Sector", value: "sector-4000" },
      { trait_type: "Strain", value: "strain-4000" },
    ]);
    expect(readToken(out, 4000).image).toBe(`ipfs://${ART_CID}/4000.png`);
    const sealed = readToken(out, 527);
    expect(sealed.name).toBe(SEALED_NAME);
    expect(sealed.attributes).toBeUndefined();
    expect(JSON.stringify(sealed)).not.toContain("sector-527");
    expect(existsSync(join(out, "metadata", "1.json"))).toBe(false);
    expect(outcome.manifest?.snapshot.blockHash).toBe(`0x${"ab".repeat(32)}`);
  });

  it("requires explicit approval before the 527 release is ready", () => {
    const dir = temp();
    const collection = writeCollection(join(dir, "collection"));
    const outcome = createRelease({
      repoRoot,
      outDir: join(dir, "initial"),
      stageId: "milestone-527",
      snapshot: fixtureSnapshot(at527),
      ...collection,
      sealedImageCid: SEALED_CID,
      revealedArtCid: ART_CID,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    });
    expect(outcome.productionReady).toBe(false);
    expect(outcome.manifest?.safety.checks.find((check) => check.id === "owner-approval")?.pass).toBe(false);
  });

  it(
    "is deterministic and preserves earlier reveals at later milestones",
    () => {
    const dir = temp();
    const collection = writeCollection(join(dir, "collection"));
    const ready = {
      ...collection,
      approve: true,
      sealedImageCid: SEALED_CID,
      revealedArtCid: ART_CID,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    };
    const first = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-527-a"),
      stageId: "milestone-527",
      snapshot: fixtureSnapshot(at527),
      ...ready,
    });
    const second = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-527-b"),
      stageId: "milestone-527",
      snapshot: fixtureSnapshot(at527, { blockNumber: 21_000_000 }),
      ...ready,
    });
    expect(first.manifest?.contentHash).toBe(second.manifest?.contentHash);

    const unapproved = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-1111-unapproved"),
      stageId: "milestone-1111",
      snapshot: fixtureSnapshot(mintedCount(1111), {
        blockNumber: 21_000_050,
        blockHash: `0x${"aa".repeat(32)}`,
      }),
      priorManifestPath: join(dir, "milestone-527-a", "manifest.json"),
      ...collection,
      sealedImageCid: SEALED_CID,
      revealedArtCid: ART_CID,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    });
    expect(unapproved.productionReady).toBe(false);
    expect(unapproved.manifest?.safety.checks.find((check) => check.id === "owner-approval")?.pass).toBe(false);

    const thresholds = [1111, 1550, 2222, 2550, 3333, 3550, 4444];
    let priorPath = join(dir, "milestone-527-a", "manifest.json");
    for (const [index, threshold] of thresholds.entries()) {
      const out = join(dir, `milestone-${threshold}`);
      const outcome = createRelease({
        repoRoot,
        outDir: out,
        stageId: `milestone-${threshold}`,
        snapshot: fixtureSnapshot(mintedCount(threshold), {
          blockNumber: 21_000_100 + index,
          blockHash: `0x${(index + 1).toString(16).padStart(2, "0").repeat(32)}`,
        }),
        priorManifestPath: priorPath,
        ...ready,
      });
      expect(outcome.productionReady, `milestone ${threshold}`).toBe(true);
      expect(outcome.manifest?.eligibleTokenIds).toHaveLength(threshold);
      priorPath = join(out, "manifest.json");
    }

    expect(readToken(join(dir, "milestone-1111"), 4000).name).toBe("Blackwater Rats #4000");
    expect(readToken(join(dir, "milestone-1111"), 527).attributes).toBeDefined();
    expect(readToken(join(dir, "milestone-1111"), 1500).attributes).toBeUndefined();
    expect(readToken(join(dir, "milestone-1550"), 1500).name).toBe("Blackwater Rats #1500");

    const dropped = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-1111-dropped"),
      stageId: "milestone-1111",
      snapshot: fixtureSnapshot(range(1, 1111), {
        blockNumber: 21_000_100,
        blockHash: `0x${"cd".repeat(32)}`,
      }),
      priorManifestPath: join(dir, "milestone-527-a", "manifest.json"),
      ...ready,
    });
    expect(dropped.productionReady).toBe(false);
    expect(readToken(join(dir, "milestone-1111-dropped"), 4000).attributes).toBeDefined();
    expect(dropped.manifest?.safety.checks.find((check) => check.id === "verified-snapshot")?.pass).toBe(false);
    expect(dropped.manifest?.safety.checks.find((check) => check.id === "prior-reveals-preserved")?.pass).toBe(true);

    const finalDir = join(dir, "milestone-4444");
    expect(readToken(finalDir, 4000).attributes).toBeDefined();
    const finalManifest = JSON.parse(readFileSync(join(finalDir, "manifest.json"), "utf8")) as {
      sealedTokenIds: number[];
      revealedTokenIds: number[];
    };
    expect(finalManifest.sealedTokenIds).toEqual([]);
    expect(finalManifest.revealedTokenIds).toHaveLength(4444);
  }, 120_000);

  it("rejects ineligible, wrong-chain, and incomplete collections before writing metadata", () => {
    const dir = temp();
    const collection = writeCollection(join(dir, "collection"));
    const low = createRelease({
      repoRoot,
      outDir: join(dir, "low"),
      stageId: "milestone-527",
      snapshot: fixtureSnapshot([2, 5, 9]),
      ...collection,
      approve: true,
      releasedAt: RELEASED_AT,
    });
    expect(low.manifest).toBeNull();
    expect(existsSync(join(dir, "low", "metadata"))).toBe(false);

    const wrongChain = createRelease({
      repoRoot,
      outDir: join(dir, "chain"),
      stageId: "milestone-527",
      snapshot: fixtureSnapshot(at527, { chainId: 11155111 }),
      ...collection,
      approve: true,
      releasedAt: RELEASED_AT,
    });
    expect(wrongChain.manifest).toBeNull();
    expect(wrongChain.message).toMatch(/mainnet/);

    rmSync(join(collection.metadataDir, "3.json"));
    const missing = createRelease({
      repoRoot,
      outDir: join(dir, "missing"),
      stageId: "milestone-527",
      snapshot: fixtureSnapshot(at527),
      ...collection,
      approve: true,
      releasedAt: RELEASED_AT,
    });
    expect(missing.manifest).toBeNull();
    expect(readFileSync(join(dir, "missing", "rejected.json"), "utf8")).toContain("missing-metadata");
    expect(readFileSync(join(collection.metadataDir, "1.json"), "utf8")).toContain("Blackwater Rats #1");
  });
});
