import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { blockChunks, captureMintSnapshot, logScanChunkSize, type ChainReader } from "../src/chainSnapshot.ts";
import { COLLECTION_CONTRACT } from "../src/constants.ts";
import { crossingFromMintBlocks, mintedIdsFromEvents, overshootStaysInMilestoneBlock, parseMintSnapshot, selectThresholdCrossing } from "../src/snapshot.ts";
import { contractTokenUri } from "../src/tokenUri.ts";

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "../fixtures/snapshot-nonsequential.json");

describe("minted token discovery", () => {
  it("reads a positive log chunk size from the environment", () => {
    const previous = process.env.ETHEREUM_LOG_CHUNK_SIZE;
    process.env.ETHEREUM_LOG_CHUNK_SIZE = "100";
    expect(logScanChunkSize()).toBe(100n);
    process.env.ETHEREUM_LOG_CHUNK_SIZE = "0";
    expect(() => logScanChunkSize()).toThrow(/positive integer/);
    if (previous === undefined) delete process.env.ETHEREUM_LOG_CHUNK_SIZE;
    else process.env.ETHEREUM_LOG_CHUNK_SIZE = previous;
  });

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
    expect(snapshot.crossing).toEqual({ supplyBeforeBlock: 2, supplyAtBlock: 2 });
  });

  it("fails a chain snapshot when the mint reader throws", async () => {
    const reader: ChainReader = {
      async getChainId() {
        return 1;
      },
      async getBlock(blockNumber) {
        return { number: blockNumber, hash: `0x${"22".repeat(32)}` };
      },
      async getMintTransfers() {
        throw new Error("log range unavailable");
      },
      async getConsecutiveMints() {
        return [];
      },
    };
    await expect(captureMintSnapshot(reader, 50n, 40n)).rejects.toThrow(/log range unavailable/);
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

  it("selects the block that reaches or crosses a mint threshold", () => {
    const below = selectThresholdCrossing([
      { blockNumber: 10, tokenIds: [1, 2, 3] },
      { blockNumber: 11, tokenIds: [4, 5] },
    ], 600);
    expect(below.reached).toBe(false);
    expect(below.blockNumber).toBeNull();
    expect(below.mintedTokenIds).toEqual([]);
    expect(below.supplyAtBlock).toBe(5);

    const exact = selectThresholdCrossing([
      { blockNumber: 3, tokenIds: [2, 1] },
      { blockNumber: 4, tokenIds: [3] },
    ], 3);
    expect(exact).toMatchObject({
      reached: true,
      blockNumber: 4,
      supplyBeforeBlock: 2,
      supplyAtBlock: 3,
      mintedTokenIds: [1, 2, 3],
    });

    const crossed = selectThresholdCrossing([
      { blockNumber: 20, tokenIds: [10, 11] },
      { blockNumber: 8, tokenIds: [1, 4000] },
      { blockNumber: 21, tokenIds: [12, 13, 14, 15, 90] },
    ], 6);
    expect(crossed.reached).toBe(true);
    expect(crossed.blockNumber).toBe(21);
    expect(crossed.supplyBeforeBlock).toBe(4);
    expect(crossed.supplyAtBlock).toBe(9);
    expect(crossed.mintedTokenIds).toEqual([1, 10, 11, 12, 13, 14, 15, 90, 4000]);
    expect(crossed.mintedTokenIds).not.toEqual([1, 2, 3, 4, 5, 6]);

    const before = Array.from({ length: 598 }, (_, index) => index + 1);
    const milestone = selectThresholdCrossing([
      { blockNumber: 100, tokenIds: before },
      { blockNumber: 101, tokenIds: [599, 600, 2500, 3000, 4000] },
    ], 600);
    expect(milestone).toMatchObject({
      reached: true,
      blockNumber: 101,
      supplyBeforeBlock: 598,
      supplyAtBlock: 603,
    });
    expect(milestone.mintedTokenIds).toEqual([...before, 599, 600, 2500, 3000, 4000].sort((left, right) => left - right));
    expect(milestone.mintedTokenIds).not.toContain(601);
    expect(milestone.mintedTokenIds).not.toEqual(Array.from({ length: 600 }, (_, index) => index + 1));
  });

  it("rejects a later supply and keeps a same-block overshoot", () => {
    const entries = [
      ...Array.from({ length: 598 }, (_, index) => ({ tokenId: index + 1, blockNumber: 100 })),
      { tokenId: 599, blockNumber: 101 },
      { tokenId: 600, blockNumber: 101 },
      { tokenId: 2500, blockNumber: 101 },
      { tokenId: 3000, blockNumber: 101 },
      { tokenId: 4000, blockNumber: 101 },
      { tokenId: 700, blockNumber: 140 },
      { tokenId: 701, blockNumber: 140 },
    ];
    expect(crossingFromMintBlocks(entries, 101)).toEqual({ supplyBeforeBlock: 598, supplyAtBlock: 603 });
    expect(overshootStaysInMilestoneBlock(600, 603, { supplyBeforeBlock: 598, supplyAtBlock: 603 })).toBe(true);
    expect(overshootStaysInMilestoneBlock(600, 605, crossingFromMintBlocks(entries, 140))).toBe(false);
    expect(overshootStaysInMilestoneBlock(600, 700, undefined)).toBe(false);
    expect(overshootStaysInMilestoneBlock(600, 600, undefined)).toBe(true);
  });

  it("matches SeaDrop tokenURI formatting", () => {
    const single = "ipfs://bafkreigi64aihhmvyb73sc7h3x3itl2ud47flvn2xcb5a76iytlt7kiofy";
    expect(contractTokenUri(single, 12)).toBe(single);
    const directory = "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/";
    expect(contractTokenUri(directory, 12)).toBe(`${directory}12`);
    expect(contractTokenUri(directory, 12).endsWith(".json")).toBe(false);
  });
});
