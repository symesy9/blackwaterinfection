import { getAddress, isAddress } from "viem";
import {
  CHAIN_ID,
  COLLECTION_CONTRACT,
  TOKEN_ID_END,
  TOKEN_ID_START,
  ZERO_ADDRESS,
} from "./constants.ts";

export type SnapshotSource = "chain" | "fixture";

export type MilestoneSnapshotEvidence = {
  scanRpc: string;
  crossCheckRpc: string;
  firstMintBlock: number;
  supplyBeforeFirstMintBlock: number;
  supplyAtFirstMintBlock: number;
  logFromBlock: number;
  logToBlock: number;
  previousBlockNumber: number;
  previousBlockHash: string;
  totalSupplyBeforeBlock: number;
  totalSupplyAtBlock: number;
  totalMintedAtBlock: number;
  note: string;
};

export type MintSnapshot = {
  version: 1;
  source: SnapshotSource;
  contract: string;
  chainId: number;
  blockNumber: number;
  blockHash: string;
  mintedTokenIds: number[];
  /** Counts from the mint log. Present on chain snapshots. */
  crossing?: SnapshotCrossing;
  evidence?: MilestoneSnapshotEvidence;
};

export type SnapshotIssue = {
  code: string;
  message: string;
};

const BLOCK_HASH = /^0x[0-9a-fA-F]{64}$/;

export function isZeroAddress(address: string): boolean {
  return address.toLowerCase() === ZERO_ADDRESS;
}

export type BlockMints = {
  blockNumber: number;
  tokenIds: readonly number[];
};

export type ThresholdCrossing = {
  reached: boolean;
  blockNumber: number | null;
  supplyBeforeBlock: number;
  supplyAtBlock: number;
  mintedTokenIds: number[];
};

export type SnapshotCrossing = {
  supplyBeforeBlock: number;
  supplyAtBlock: number;
};

/**
 * First block whose cumulative minted count reaches or passes `threshold`.
 * Tokens minted in that block are included even if the count passes the
 * threshold. The returned ids are not a production snapshot unless `reached`
 * is true. Ids are taken from the events, not from 1..threshold.
 */
export function selectThresholdCrossing(blocks: readonly BlockMints[], threshold: number): ThresholdCrossing {
  const ordered = [...blocks].sort((left, right) => left.blockNumber - right.blockNumber);
  const minted = new Set<number>();
  for (const block of ordered) {
    const before = minted.size;
    for (const id of block.tokenIds) minted.add(id);
    if (minted.size >= threshold) {
      return {
        reached: true,
        blockNumber: block.blockNumber,
        supplyBeforeBlock: before,
        supplyAtBlock: minted.size,
        mintedTokenIds: [...minted].sort((left, right) => left - right),
      };
    }
  }
  return {
    reached: false,
    blockNumber: null,
    supplyBeforeBlock: minted.size,
    supplyAtBlock: minted.size,
    mintedTokenIds: [],
  };
}

/** How many mint ids were already minted before `snapshotBlock`, and how many exist at that block. */
export function crossingFromMintBlocks(
  entries: readonly { tokenId: number; blockNumber: number }[],
  snapshotBlock: number,
): SnapshotCrossing {
  const before = new Set<number>();
  const all = new Set<number>();
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.tokenId) || !Number.isSafeInteger(entry.blockNumber)) continue;
    if (entry.blockNumber > snapshotBlock) continue;
    all.add(entry.tokenId);
    if (entry.blockNumber < snapshotBlock) before.add(entry.tokenId);
  }
  return { supplyBeforeBlock: before.size, supplyAtBlock: all.size };
}

/**
 * A snapshot may contain more than the milestone only when those extra ids
 * were minted inside the snapshot block. A later block's supply is rejected.
 * An exact milestone count is unchanged.
 */
export function overshootStaysInMilestoneBlock(
  mintedAtLeast: number,
  mintedCount: number,
  crossing: SnapshotCrossing | undefined,
): boolean {
  if (mintedCount < mintedAtLeast) return false;
  if (mintedCount === mintedAtLeast) return true;
  if (!crossing) return false;
  return (
    crossing.supplyAtBlock === mintedCount &&
    crossing.supplyBeforeBlock < mintedAtLeast &&
    crossing.supplyAtBlock >= mintedAtLeast
  );
}

export function mintedIdsFromEvents(events: {
  transfers: readonly { from: string; tokenId: number }[];
  consecutive: readonly { from: string; fromTokenId: number; toTokenId: number }[];
}): number[] {
  const minted = new Set<number>();
  for (const transfer of events.transfers) {
    if (!isZeroAddress(transfer.from)) continue;
    if (!Number.isSafeInteger(transfer.tokenId)) continue;
    minted.add(transfer.tokenId);
  }
  for (const batch of events.consecutive) {
    if (!isZeroAddress(batch.from)) continue;
    if (batch.toTokenId < batch.fromTokenId) continue;
    for (let id = batch.fromTokenId; id <= batch.toTokenId; id += 1) {
      minted.add(id);
    }
  }
  return [...minted].sort((a, b) => a - b);
}

export function parseMintSnapshot(value: unknown): { snapshot: MintSnapshot | null; issues: SnapshotIssue[] } {
  const issues: SnapshotIssue[] = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { snapshot: null, issues: [{ code: "snapshot-shape", message: "Snapshot must be a JSON object." }] };
  }
  const record = value as Record<string, unknown>;
  if (record.version !== 1) issues.push({ code: "snapshot-version", message: "Snapshot version must be 1." });
  if (record.source !== "chain" && record.source !== "fixture") {
    issues.push({ code: "snapshot-source", message: "Snapshot source must be chain or fixture." });
  }
  if (typeof record.contract !== "string" || !isAddress(record.contract)) {
    issues.push({ code: "snapshot-contract", message: "Snapshot contract is not an address." });
  } else if (getAddress(record.contract) !== getAddress(COLLECTION_CONTRACT)) {
    issues.push({
      code: "snapshot-contract",
      message: `Snapshot contract ${record.contract} is not ${COLLECTION_CONTRACT}.`,
    });
  }
  if (record.chainId !== CHAIN_ID) {
    issues.push({
      code: "snapshot-chain",
      message: `Snapshot chain id ${String(record.chainId)} is not Ethereum mainnet (${CHAIN_ID}).`,
    });
  }
  if (typeof record.blockNumber !== "number" || !Number.isInteger(record.blockNumber) || record.blockNumber <= 0) {
    issues.push({ code: "snapshot-block", message: "Snapshot block number must be a positive integer." });
  }
  if (typeof record.blockHash !== "string" || !BLOCK_HASH.test(record.blockHash)) {
    issues.push({ code: "snapshot-block-hash", message: "Snapshot block hash must be a 32-byte hex hash." });
  }
  if (!Array.isArray(record.mintedTokenIds)) {
    issues.push({ code: "snapshot-ids", message: "Snapshot mintedTokenIds must be an array." });
  }

  const ids: number[] = [];
  if (Array.isArray(record.mintedTokenIds)) {
    const seen = new Set<number>();
    for (const id of record.mintedTokenIds) {
      if (typeof id !== "number" || !Number.isInteger(id)) {
        issues.push({ code: "snapshot-id", message: `Minted token id ${String(id)} is not an integer.` });
        continue;
      }
      if (id < TOKEN_ID_START || id > TOKEN_ID_END) {
        issues.push({
          code: "snapshot-id-range",
          message: `Minted token id ${id} is outside ${TOKEN_ID_START}–${TOKEN_ID_END}.`,
        });
        continue;
      }
      if (seen.has(id)) {
        issues.push({ code: "snapshot-duplicate-id", message: `Minted token id ${id} is duplicated.` });
        continue;
      }
      seen.add(id);
      ids.push(id);
    }
  }

  if (issues.length > 0 || typeof record.contract !== "string") {
    return { snapshot: null, issues };
  }

  ids.sort((a, b) => a - b);
  const crossing = parseCrossing(record.crossing, ids.length, issues);
  const evidence = parseEvidence(record.evidence, issues);
  if (issues.length > 0 || typeof record.contract !== "string") {
    return { snapshot: null, issues };
  }

  return {
    snapshot: {
      version: 1,
      source: record.source as SnapshotSource,
      contract: getAddress(record.contract),
      chainId: CHAIN_ID,
      blockNumber: record.blockNumber as number,
      blockHash: (record.blockHash as string).toLowerCase(),
      mintedTokenIds: ids,
      ...(crossing ? { crossing } : {}),
      ...(evidence ? { evidence } : {}),
    },
    issues: [],
  };
}

function parseCrossing(value: unknown, mintedCount: number, issues: SnapshotIssue[]): SnapshotCrossing | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    issues.push({ code: "snapshot-crossing", message: "Snapshot crossing must be an object." });
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const supplyBeforeBlock = record.supplyBeforeBlock;
  const supplyAtBlock = record.supplyAtBlock;
  if (typeof supplyBeforeBlock !== "number" || !Number.isInteger(supplyBeforeBlock) || supplyBeforeBlock < 0) {
    issues.push({ code: "snapshot-crossing", message: "Snapshot crossing supplyBeforeBlock must be a non-negative integer." });
    return undefined;
  }
  if (typeof supplyAtBlock !== "number" || !Number.isInteger(supplyAtBlock) || supplyAtBlock !== mintedCount) {
    issues.push({
      code: "snapshot-crossing",
      message: "Snapshot crossing supplyAtBlock must equal the minted token count.",
    });
    return undefined;
  }
  return { supplyBeforeBlock, supplyAtBlock };
}

function parseEvidence(value: unknown, issues: SnapshotIssue[]): MilestoneSnapshotEvidence | null {
  if (value === undefined) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    issues.push({ code: "snapshot-evidence", message: "Snapshot evidence must be an object." });
    return null;
  }
  const record = value as Record<string, unknown>;
  const numbers = [
    "firstMintBlock",
    "supplyBeforeFirstMintBlock",
    "supplyAtFirstMintBlock",
    "logFromBlock",
    "logToBlock",
    "previousBlockNumber",
    "totalSupplyBeforeBlock",
    "totalSupplyAtBlock",
    "totalMintedAtBlock",
  ] as const;
  const parsed: Partial<MilestoneSnapshotEvidence> = {};
  for (const key of numbers) {
    const item = record[key];
    if (typeof item !== "number" || !Number.isInteger(item) || item < 0) {
      issues.push({ code: "snapshot-evidence", message: `Snapshot evidence ${key} must be a non-negative integer.` });
      continue;
    }
    parsed[key] = item;
  }
  if (typeof record.scanRpc !== "string" || record.scanRpc.trim() === "") {
    issues.push({ code: "snapshot-evidence", message: "Snapshot evidence scanRpc is missing." });
  }
  if (typeof record.crossCheckRpc !== "string" || record.crossCheckRpc.trim() === "") {
    issues.push({ code: "snapshot-evidence", message: "Snapshot evidence crossCheckRpc is missing." });
  }
  if (typeof record.previousBlockHash !== "string" || !BLOCK_HASH.test(record.previousBlockHash)) {
    issues.push({ code: "snapshot-evidence", message: "Snapshot evidence previousBlockHash must be a 32-byte hex hash." });
  }
  if (typeof record.note !== "string" || record.note.trim() === "") {
    issues.push({ code: "snapshot-evidence", message: "Snapshot evidence note is missing." });
  }
  if (issues.some((issue) => issue.code === "snapshot-evidence")) return null;
  return {
    scanRpc: record.scanRpc as string,
    crossCheckRpc: record.crossCheckRpc as string,
    previousBlockHash: (record.previousBlockHash as string).toLowerCase(),
    note: record.note as string,
    firstMintBlock: parsed.firstMintBlock ?? 0,
    supplyBeforeFirstMintBlock: parsed.supplyBeforeFirstMintBlock ?? 0,
    supplyAtFirstMintBlock: parsed.supplyAtFirstMintBlock ?? 0,
    logFromBlock: parsed.logFromBlock ?? 0,
    logToBlock: parsed.logToBlock ?? 0,
    previousBlockNumber: parsed.previousBlockNumber ?? 0,
    totalSupplyBeforeBlock: parsed.totalSupplyBeforeBlock ?? 0,
    totalSupplyAtBlock: parsed.totalSupplyAtBlock ?? 0,
    totalMintedAtBlock: parsed.totalMintedAtBlock ?? 0,
  };
}
