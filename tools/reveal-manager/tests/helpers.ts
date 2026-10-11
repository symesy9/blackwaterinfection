import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MAX_SUPPLY } from "../src/constants.ts";
import type { MintSnapshot } from "../src/snapshot.ts";
import { COLLECTION_CONTRACT } from "../src/constants.ts";

export const RELEASED_AT = "2026-10-10T00:00:00.000Z";
export const SEALED_CID = "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG";
export const ART_CID = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
export const METADATA_CID = "bafkreigi64aihhmvyb73sc7h3x3itl2ud47flvn2xcb5a76iytlt7kiofy";

export function range(start: number, end: number): number[] {
  const ids: number[] = [];
  for (let id = start; id <= end; id += 1) ids.push(id);
  return ids;
}

export function fixtureSnapshot(ids: number[], overrides: Partial<MintSnapshot> = {}): MintSnapshot {
  return {
    version: 1,
    source: "fixture",
    contract: COLLECTION_CONTRACT,
    chainId: 1,
    blockNumber: 21_000_000,
    blockHash: `0x${"ab".repeat(32)}`,
    mintedTokenIds: [...ids].sort((a, b) => a - b),
    ...overrides,
  };
}

export function writeCollection(dir: string, mutate?: (tokenId: number, meta: Record<string, unknown>) => void): {
  imagesDir: string;
  metadataDir: string;
} {
  const imagesDir = join(dir, "images");
  const metadataDir = join(dir, "metadata");
  mkdirSync(imagesDir, { recursive: true });
  mkdirSync(metadataDir, { recursive: true });
  for (let id = 1; id <= MAX_SUPPLY; id += 1) {
    writeFileSync(join(imagesDir, `${id}.png`), "fixture");
    const meta: Record<string, unknown> = {
      name: `Blackwater Rats #${id}`,
      description: `Subject file ${id} for local validation only.`,
      image: `${id}.png`,
      attributes: [
        { trait_type: "Sector", value: `sector-${id}` },
        { trait_type: "Strain", value: `strain-${id}` },
      ],
    };
    mutate?.(id, meta);
    writeFileSync(join(metadataDir, `${id}.json`), `${JSON.stringify(meta)}\n`);
  }
  return { imagesDir, metadataDir };
}
