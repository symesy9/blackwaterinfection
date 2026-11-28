import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { SEALED_DESCRIPTION, SEALED_IMAGE_CID, SEALED_NAME } from "../src/constants.ts";
import { createRelease } from "../src/release.ts";
import { parseMintSnapshot } from "../src/snapshot.ts";
import { contractTokenUri, metadataBaseUri } from "../src/tokenUri.ts";
import { range, RELEASED_AT } from "./helpers.ts";

const repoRoot = join(import.meta.dirname, "../../..");
const csvPath = fileURLToPath(new URL("../imports/metadata.csv", import.meta.url));
const snapshotPath = fileURLToPath(new URL("../fixtures/milestone-527-snapshot.json", import.meta.url));
const snapshotFile = JSON.parse(readFileSync(snapshotPath, "utf8")) as unknown;

function readToken(outDir: string, id: number): Record<string, unknown> {
  return JSON.parse(readFileSync(join(outDir, "metadata", String(id)), "utf8")) as Record<string, unknown>;
}

describe("historical 527 evidence and the 600 milestone", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  function temp(): string {
    const dir = mkdtempSync(join(tmpdir(), "bw-527-"));
    dirs.push(dir);
    return dir;
  }

  it("keeps the historical mint snapshot at token ids 1 through 527", () => {
    const parsed = parseMintSnapshot(snapshotFile);
    expect(parsed.issues).toEqual([]);
    expect(parsed.snapshot?.source).toBe("chain");
    expect(parsed.snapshot?.blockNumber).toBe(26_139_436);
    expect(parsed.snapshot?.blockHash).toBe(
      "0xc6a0b64488d05ae21d88e57bd3877ab47dea176a298b6f3170dd60abdc2eef49",
    );
    expect(parsed.snapshot?.mintedTokenIds).toEqual(range(1, 527));
    expect(parsed.snapshot?.evidence).toMatchObject({
      firstMintBlock: 26_039_684,
      supplyBeforeFirstMintBlock: 0,
      supplyAtFirstMintBlock: 150,
      totalSupplyBeforeBlock: 523,
      totalSupplyAtBlock: 527,
      totalMintedAtBlock: 527,
    });
  });

  it("refuses to approve the historical 527 draft and prepares a 600-rat fixture", () => {
    const before = readFileSync(csvPath);
    const snapshotBefore = readFileSync(snapshotPath);
    const dir = temp();
    const rejected = createRelease({
      repoRoot,
      outDir: join(dir, "rejected"),
      stageId: "milestone-527",
      snapshot: snapshotFile,
      csvPath,
      approve: true,
      metadataDirectoryCid: "bafkreigi64aihhmvyb73sc7h3x3itl2ud47flvn2xcb5a76iytlt7kiofy",
      releasedAt: RELEASED_AT,
    });
    const tooEarly = createRelease({
      repoRoot,
      outDir: join(dir, "too-early"),
      stageId: "milestone-600",
      snapshot: snapshotFile,
      csvPath,
      releasedAt: RELEASED_AT,
    });
    const sixHundred = {
      version: 1,
      source: "fixture",
      contract: "0xB394A57c86317D7678B3f92154edc62648C750a0",
      chainId: 1,
      blockNumber: 26_200_000,
      blockHash: `0x${"ab".repeat(32)}`,
      mintedTokenIds: range(1, 600),
    };
    const first = createRelease({
      repoRoot,
      outDir: join(dir, "a"),
      stageId: "milestone-600",
      snapshot: sixHundred,
      csvPath,
      releasedAt: RELEASED_AT,
    });
    const second = createRelease({
      repoRoot,
      outDir: join(dir, "b"),
      stageId: "milestone-600",
      snapshot: sixHundred,
      csvPath,
      releasedAt: RELEASED_AT,
    });

    expect(readFileSync(csvPath).equals(before)).toBe(true);
    expect(readFileSync(snapshotPath).equals(snapshotBefore)).toBe(true);
    expect(rejected.productionReady).toBe(false);
    expect(rejected.manifest).toBeNull();
    expect(rejected.message).toContain("SUPERSEDED — HISTORICAL TEST ONLY");
    expect(tooEarly.manifest).toBeNull();
    expect(tooEarly.message).toMatch(/600/);
    expect(first.productionReady).toBe(false);
    expect(first.manifest?.releaseStatus).toBe("draft");
    expect(first.manifest?.ownerApproval).toBeNull();
    expect(first.manifest?.warnings.join("\n")).toContain("DRAFT / NOT PRODUCTION READY");
    expect(first.manifest?.warnings.join("\n")).not.toContain("no confirmed standard traits");
    expect(second.manifest?.contentHash).toBe(first.manifest?.contentHash);
    expect(first.manifest?.safety.checks.find((check) => check.id === "unresolved-token-307")?.pass).toBe(true);

    const names = readdirSync(join(dir, "a", "metadata")).sort((a, b) => Number(a) - Number(b));
    expect(names).toHaveLength(4444);
    expect(names[0]).toBe("1");
    expect(names[4443]).toBe("4444");
    expect(names.every((name) => !name.endsWith(".json"))).toBe(true);
    expect(first.manifest?.revealedTokenIds).toEqual(range(1, 600));
    expect(first.manifest?.sealedTokenIds).toHaveLength(3844);

    const report = JSON.parse(readFileSync(join(dir, "a", "validation-report.json"), "utf8")) as {
      releaseStatus: string;
      revealed: number;
      sealed: number;
      unresolved: number;
      unresolvedTokenIds: number[];
      blocked: number;
    };
    expect(report).toMatchObject({
      releaseStatus: "draft",
      revealed: 600,
      sealed: 3844,
      unresolved: 0,
      unresolvedTokenIds: [],
    });
    expect(report.blocked).toBeGreaterThan(0);

    expect(readToken(join(dir, "a"), 2)).toMatchObject({
      description: "",
      name: "Blackwater Rats  #2",
    });
    expect(readToken(join(dir, "a"), 2).attributes).toContainEqual({
      trait_type: "Clothing",
      value: "Graveyard Coat",
    });
    expect(readToken(join(dir, "a"), 11).attributes).toContainEqual({
      trait_type: "Backgrounds",
      value: "Mustard",
    });
    const rotjaw = readToken(join(dir, "a"), 307);
    expect(rotjaw).toMatchObject({
      name: "Rotjaw",
      description: "",
      attributes: [{ trait_type: "1/1", value: "Scavengers" }],
    });
    expect(rotjaw.attributes).toEqual([{ trait_type: "1/1", value: "Scavengers" }]);
    expect(String(rotjaw.image)).toMatch(/^ipfs:\/\/bafybei/);
    expect(String(rotjaw.image)).not.toBe(`ipfs://${SEALED_IMAGE_CID}`);
    const sealed = {
      description: SEALED_DESCRIPTION,
      image: `ipfs://${SEALED_IMAGE_CID}`,
      name: SEALED_NAME,
    };
    expect(readToken(join(dir, "a"), 601)).toEqual(sealed);
    const scrapjack = readToken(join(dir, "a"), 3266);
    expect(scrapjack).toEqual(sealed);
    expect(JSON.stringify(scrapjack)).not.toContain("Scrapjack");
    expect(first.manifest?.safety.checks.find((check) => check.id === "no-leaked-traits")?.pass).toBe(true);
    expect(first.manifest?.tokenUri.expectedBaseUriShape).toBe("ipfs://<metadata-directory-cid>/");
    const base = metadataBaseUri("bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi");
    expect(contractTokenUri(base, 12)).toBe(`${base}12`);
    expect(contractTokenUri(base, 12).endsWith(".json")).toBe(false);

    const laterIds = [...range(1, 1111).filter((id) => id !== 50), 4000];
    const later = createRelease({
      repoRoot,
      outDir: join(dir, "later"),
      stageId: "milestone-1111",
      snapshot: {
        version: 1,
        source: "fixture",
        contract: "0xB394A57c86317D7678B3f92154edc62648C750a0",
        chainId: 1,
        blockNumber: 26_200_000,
        blockHash: `0x${"cd".repeat(32)}`,
        mintedTokenIds: laterIds,
      },
      csvPath,
      priorManifestPath: join(dir, "a", "manifest.json"),
      releasedAt: RELEASED_AT,
    });
    expect(later.manifest?.safety.checks.find((check) => check.id === "prior-reveals-preserved")?.pass).toBe(
      true,
    );
    expect(later.manifest?.safety.checks.find((check) => check.id === "verified-snapshot")?.pass).toBe(false);
    expect(later.productionReady).toBe(false);
    expect(readToken(join(dir, "later"), 50).name).toBe("Blackwater Rats  #50");
    expect(readToken(join(dir, "later"), 4000).attributes).toBeDefined();
    expect(readToken(join(dir, "later"), 2222)).toEqual(sealed);
  }, 90_000);
});
