import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createRelease, recheckRelease } from "../src/release.ts";
import { REVEAL_STAGES, SEALED_DESCRIPTION, SEALED_IMAGE_CID, SEALED_NAME } from "../src/constants.ts";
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
  const at600 = mintedCount(600);

  it("uses the eight confirmed supply thresholds and requires approval for each", () => {
    expect(REVEAL_STAGES.map((stage) => stage.mintedAtLeast)).toEqual([
      600, 1111, 1550, 2222, 2550, 3333, 3550, 4444,
    ]);
    expect(REVEAL_STAGES.every((stage) => stage.requiresApproval)).toBe(true);
    expect(at600).toHaveLength(600);
    expect(at600).toContain(4000);
    expect(at600).not.toContain(600);
  });

  it("reveals non-sequential minted ids and keeps later mints sealed", () => {
    const dir = temp();
    const collection = writeCollection(join(dir, "collection"));
    const out = join(dir, "initial");
    const outcome = createRelease({
      repoRoot,
      outDir: out,
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...collection,
      approve: true,
      sealedImageCid: SEALED_CID,
      revealedArtCid: ART_CID,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    });
    expect(outcome.productionReady).toBe(true);
    expect(outcome.manifest?.revealedTokenIds).toContain(4000);
    expect(outcome.manifest?.revealedTokenIds).not.toContain(600);
    expect(outcome.manifest?.sealedTokenIds).toHaveLength(4444 - 600);
    expect(readToken(out, 4000).attributes).toEqual([
      { trait_type: "Sector", value: "sector-4000" },
      { trait_type: "Strain", value: "strain-4000" },
    ]);
    expect(readToken(out, 4000).image).toBe(`ipfs://${ART_CID}/4000.png`);
    const sealed = readToken(out, 600);
    expect(sealed.name).toBe(SEALED_NAME);
    expect(sealed.attributes).toBeUndefined();
    expect(JSON.stringify(sealed)).not.toContain("sector-600");
    expect(existsSync(join(out, "metadata", "1.json"))).toBe(false);
    expect(outcome.manifest?.snapshot.blockHash).toBe(`0x${"ab".repeat(32)}`);
    expect(outcome.manifest?.safety.checks.find((item) => item.id === "no-unexpected-files")?.pass).toBe(true);

    writeFileSync(join(out, "metadata", "1.json"), "{}\n");
    writeFileSync(join(out, "metadata", "2"), "not-json");
    const dirty = recheckRelease({
      repoRoot,
      outDir: out,
      imagesDir: collection.imagesDir,
      metadataDir: collection.metadataDir,
    });
    expect(dirty.productionReady).toBe(false);
    expect(dirty.manifest?.safety.checks.find((item) => item.id === "no-unexpected-files")?.pass).toBe(false);
    expect(dirty.manifest?.safety.checks.find((item) => item.id === "no-invalid-json")?.pass).toBe(false);
  }, 30_000);

  it("requires explicit approval before the 600 release is ready", () => {
    const dir = temp();
    const collection = writeCollection(join(dir, "collection"));
    const outcome = createRelease({
      repoRoot,
      outDir: join(dir, "initial"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...collection,
      sealedImageCid: SEALED_CID,
      revealedArtCid: ART_CID,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    });
    expect(outcome.productionReady).toBe(false);
    expect(outcome.manifest?.safety.checks.find((check) => check.id === "owner-approval")?.pass).toBe(false);
  }, 30_000);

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
      outDir: join(dir, "milestone-600-a"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...ready,
    });
    const second = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-600-b"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600, { blockNumber: 21_000_000 }),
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
      priorManifestPath: join(dir, "milestone-600-a", "manifest.json"),
      ...collection,
      sealedImageCid: SEALED_CID,
      revealedArtCid: ART_CID,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    });
    expect(unapproved.productionReady).toBe(false);
    expect(unapproved.manifest?.safety.checks.find((check) => check.id === "owner-approval")?.pass).toBe(false);

    const thresholds = [1111, 1550, 2222, 2550, 3333, 3550, 4444];
    let priorPath = join(dir, "milestone-600-a", "manifest.json");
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
      priorManifestPath: join(dir, "milestone-600-a", "manifest.json"),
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
      stageId: "milestone-600",
      snapshot: fixtureSnapshot([2, 5, 9]),
      ...collection,
      approve: true,
      releasedAt: RELEASED_AT,
    });
    expect(low.manifest).toBeNull();
    expect(existsSync(join(dir, "low", "metadata"))).toBe(false);

    const superseded = createRelease({
      repoRoot,
      outDir: join(dir, "historical"),
      stageId: "milestone-527",
      snapshot: fixtureSnapshot(at600),
      ...collection,
      approve: true,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    });
    expect(superseded.productionReady).toBe(false);
    expect(superseded.manifest).toBeNull();
    expect(superseded.message).toContain("SUPERSEDED — HISTORICAL TEST ONLY");
    expect(existsSync(join(dir, "historical", "metadata"))).toBe(false);

    const wrongChain = createRelease({
      repoRoot,
      outDir: join(dir, "chain"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600, { chainId: 11155111 }),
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
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...collection,
      approve: true,
      releasedAt: RELEASED_AT,
    });
    expect(missing.manifest).toBeNull();
    expect(readFileSync(join(dir, "missing", "rejected.json"), "utf8")).toContain("missing-metadata");
    expect(readFileSync(join(collection.metadataDir, "1.json"), "utf8")).toContain("Blackwater Rats #1");
  });

  it("reveals Bueno CSV rows from their own image CIDs and keeps the live sealed file", () => {
    const dir = temp();
    const csvPath = join(dir, "metadata.csv");
    const header = "id,name,description,image,Backgrounds,Clothing,Eyes,Factions,Fur,Head,Mouth,Hoodies,Masks,The Inner Eight,1/1";
    const rows = [header];
    const imageFor = (id: number) => {
      const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
      let n = id;
      let suffix = "";
      for (let i = 0; i < 24; i += 1) {
        suffix += alphabet[n % 32]!;
        n = Math.floor(n / 32);
      }
      return `ipfs://bafybei${suffix}`;
    };
    for (let id = 1; id <= 4444; id += 1) {
      const image = imageFor(id);
      const name = id === 4000 ? "Briarclaw" : `Blackwater Rats  #${id}`;
      if (id === 7) {
        rows.push(`${id},"${name}","",${image},Cyan,,,"Labs ",Toxic,,Toxic Whistle,Undertow,First Exposure,,`);
      } else if (id === 178) {
        rows.push(`${id},"Commander Rook","",${image},Blacksite,,,"Alpha-7 ",Ash,,Blackline Bite,Dutybound,Black order,Commander Rook,`);
      } else if (id === 4000) {
        rows.push(`${id},${name},"",${image},,,,,,,,,,,Rangers`);
      } else {
        rows.push(`${id},"${name}","",${image},Steel,Box Shirt,Blue Frequency,Scavengers,Crystallizes,Trucker,Payday,,,,`);
      }
    }
    writeFileSync(csvPath, rows.join("\n"));
    const ready = {
      csvPath,
      approve: true,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    };
    const first = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-600-a"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...ready,
    });
    const second = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-600-b"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...ready,
    });
    expect(first.productionReady).toBe(true);
    expect(first.manifest?.contentHash).toBe(second.manifest?.contentHash);
    expect(first.manifest?.artwork.revealedArtCid).toBeNull();
    expect(first.manifest?.artwork.sealedImageCid).toBe(SEALED_IMAGE_CID);

    const names = readdirSync(join(dir, "milestone-600-a", "metadata"));
    expect(names).toHaveLength(4444);
    expect(names.every((name) => !name.endsWith(".json"))).toBe(true);
    expect(names).toContain("7");
    expect(names).not.toContain("7.json");

    const hoodie = readToken(join(dir, "milestone-600-a"), 7);
    expect(hoodie.name).toBe("Blackwater Rats  #7");
    expect(hoodie.description).toBe("");
    expect(hoodie.image).toBe(imageFor(7));
    expect(hoodie.attributes).toEqual([
      { trait_type: "Backgrounds", value: "Cyan" },
      { trait_type: "Factions", value: "Labs" },
      { trait_type: "Fur", value: "Toxic" },
      { trait_type: "Mouth", value: "Toxic Whistle" },
      { trait_type: "Hoodies", value: "Undertow" },
      { trait_type: "Masks", value: "First Exposure" },
    ]);

    const oneOfOne = readToken(join(dir, "milestone-600-a"), 4000);
    expect(oneOfOne.name).toBe("Briarclaw");
    expect(oneOfOne.attributes).toEqual([{ trait_type: "1/1", value: "Rangers" }]);
    expect(oneOfOne.image).toBe(imageFor(4000));

    const sealed = readToken(join(dir, "milestone-600-a"), 600);
    expect(sealed).toEqual({
      description: SEALED_DESCRIPTION,
      image: `ipfs://${SEALED_IMAGE_CID}`,
      name: SEALED_NAME,
    });
    expect(sealed.attributes).toBeUndefined();

    const later = createRelease({
      repoRoot,
      outDir: join(dir, "milestone-1111"),
      stageId: "milestone-1111",
      snapshot: fixtureSnapshot(mintedCount(1111), {
        blockNumber: 21_000_100,
        blockHash: `0x${"11".repeat(32)}`,
      }),
      priorManifestPath: join(dir, "milestone-600-a", "manifest.json"),
      ...ready,
    });
    expect(later.productionReady).toBe(true);
    expect(readToken(join(dir, "milestone-1111"), 7).image).toBe(imageFor(7));
    expect(readToken(join(dir, "milestone-1111"), 7).attributes).toEqual(hoodie.attributes);
    expect(readToken(join(dir, "milestone-1111"), 4000).name).toBe("Briarclaw");
    expect(readToken(join(dir, "milestone-1111"), 527).name).toBe("Blackwater Rats  #527");
    expect(readToken(join(dir, "milestone-1111"), 1500)).toEqual(sealed);
  }, 60_000);

  it("keeps the official CSV unchanged, names token 307 Rotjaw, and generates deterministically", () => {
    const csvPath = fileURLToPath(new URL("../imports/metadata.csv", import.meta.url));
    const before = readFileSync(csvPath);
    const dir = temp();
    const ready = {
      csvPath,
      approve: true,
      metadataDirectoryCid: METADATA_CID,
      releasedAt: RELEASED_AT,
    };
    const first = createRelease({
      repoRoot,
      outDir: join(dir, "a"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...ready,
    });
    const second = createRelease({
      repoRoot,
      outDir: join(dir, "b"),
      stageId: "milestone-600",
      snapshot: fixtureSnapshot(at600),
      ...ready,
    });
    expect(readFileSync(csvPath).equals(before)).toBe(true);
    expect(first.productionReady).toBe(true);
    expect(second.manifest?.contentHash).toBe(first.manifest?.contentHash);
    expect(first.manifest?.safety.checks.find((check) => check.id === "unresolved-token-307")?.pass).toBe(true);
    expect(first.manifest?.safety.checks.find((check) => check.id === "no-leaked-traits")?.pass).toBe(true);
    expect(readToken(join(dir, "a"), 307)).toMatchObject({
      name: "Rotjaw",
      description: "",
      attributes: [{ trait_type: "1/1", value: "Scavengers" }],
    });
    expect(readToken(join(dir, "a"), 2).description).toBe("");
    expect(readToken(join(dir, "a"), 2).attributes).toContainEqual({ trait_type: "Clothing", value: "Graveyard Coat" });
    const sealed = readToken(join(dir, "a"), 3266);
    expect(sealed).toEqual({
      description: SEALED_DESCRIPTION,
      image: `ipfs://${SEALED_IMAGE_CID}`,
      name: SEALED_NAME,
    });
    expect(JSON.stringify(sealed)).not.toContain("Scrapjack");
    expect(readdirSync(join(dir, "a", "metadata")).every((name) => !name.endsWith(".json"))).toBe(true);
  }, 60_000);
});
