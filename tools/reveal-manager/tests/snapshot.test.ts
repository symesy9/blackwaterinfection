import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { blockChunks, captureMintSnapshot, type ChainReader } from "../src/chainSnapshot.ts";
import { COLLECTION_CONTRACT } from "../src/constants.ts";
import { mintedIdsFromEvents, parseMintSnapshot } from "../src/snapshot.ts";
import { contractTokenUri } from "../src/tokenUri.ts";

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/snapshot-nonsequential.json");

describe("minted token discovery", () => {
  it("keeps non-sequential mint ids and ignores later wallet transfers", () => {
    const ids = mintedIdsFromEvents({
      transfers: [
        { from: "0x0000000000000000000000000000000000000000", tokenId: 5 },
        { from: "0x0000000000000000000000000000000000000000", tokenId: 2 },
        { from: "0xabcabcabcabcabcabcabcabcabcabcabcabcabca", tokenId: 2 },
        { from: "0xabcabcabcabcabcabcabcabcabcabcabcabcabca", tokenId: 9 },
      ],
      consecutive: [{ from: "0x0000000000000000000000000000000000000000", fromTokenId: 40, toTokenId: 42 }],
    });
    expect(ids).toEqual([2, 5, 40, 41, 42]);
  });

  it("loads an offline fixture without an RPC client", () => {
    const parsed = parseMintSnapshot(JSON.parse(readFileSync(fixturePath, "utf8")));
    expect(parsed.issues).toEqual([]);
    expect(parsed.snapshot?.mintedTokenIds).toEqual([2, 5, 9, 4000]);
    expect(parsed.snapshot?.source).toBe("fixture");
  });

  it("rejects the wrong contract, chain, or block hash", () => {
    const base = JSON.parse(readFileSync(fixturePath, "utf8")) as Record<string, unknown>;
    expect(parseMintSnapshot({ ...base, contract: "0x0000000000000000000000000000000000000001" }).snapshot).toBeNull();
    expect(parseMintSnapshot({ ...base, chainId: 11155111 }).snapshot).toBeNull();
    expect(parseMintSnapshot({ ...base, blockHash: "0x1234" }).snapshot).toBeNull();
  });

  it("chunks log scans and captures ids from a fake chain reader", async () => {
    expect(blockChunks(10n, 25n, 9n)).toEqual([
      [10n, 18n],
      [19n, 25n],
    ]);
    const reader: ChainReader = {
      async getChainId() {
        return 1;
      },
      async getBlock(blockNumber) {
        return { number: blockNumber, hash: `0x${"11".repeat(32)}` };
      },
      async getMintTransfers() {
        return [
          { from: "0x0000000000000000000000000000000000000000", tokenId: 8, blockNumber: 20, logIndex: 1 },
          { from: "0x0000000000000000000000000000000000000000", tokenId: 3, blockNumber: 20, logIndex: 0 },
        ];
      },
      async getConsecutiveMints() {
        return [];
      },
    };
    const snapshot = await captureMintSnapshot(reader, 123n, 100n);
    expect(snapshot.contract).toBe(COLLECTION_CONTRACT);
    expect(snapshot.blockNumber).toBe(123);
    expect(snapshot.blockHash).toBe(`0x${"11".repeat(32)}`);
    expect(snapshot.mintedTokenIds).toEqual([3, 8]);
    expect(snapshot.source).toBe("chain");
  });

  it("refuses a chain reader on the wrong network", async () => {
    const reader: ChainReader = {
      async getChainId() {
        return 10;
      },
      async getBlock() {
        throw new Error("should not read a block");
      },
      async getMintTransfers() {
        return [];
      },
      async getConsecutiveMints() {
        return [];
      },
    };
    await expect(captureMintSnapshot(reader, 1n)).rejects.toThrow(/mainnet/);
  });

  it("matches SeaDrop tokenURI formatting", () => {
    const single = "ipfs://bafkreigi64aihhmvyb73sc7h3x3itl2ud47flvn2xcb5a76iytlt7kiofy";
    expect(contractTokenUri(single, 12)).toBe(single);
    const directory = "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/";
    expect(contractTokenUri(directory, 12)).toBe(`${directory}12`);
    expect(contractTokenUri(directory, 12).endsWith(".json")).toBe(false);
  });
});
