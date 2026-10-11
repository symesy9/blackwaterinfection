import { getAddress, isAddress } from "viem";
import {
  CHAIN_ID,
  COLLECTION_CONTRACT,
  TOKEN_ID_END,
  TOKEN_ID_START,
  ZERO_ADDRESS,
} from "./constants.ts";

export type SnapshotSource = "chain" | "fixture";

export type MintSnapshot = {
  version: 1;
  source: SnapshotSource;
  contract: string;
  chainId: number;
  blockNumber: number;
  blockHash: string;
  mintedTokenIds: number[];
};

export type SnapshotIssue = {
  code: string;
  message: string;
};

const BLOCK_HASH = /^0x[0-9a-fA-F]{64}$/;

export function isZeroAddress(address: string): boolean {
  return address.toLowerCase() === ZERO_ADDRESS;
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
  return {
    snapshot: {
      version: 1,
      source: record.source as SnapshotSource,
      contract: getAddress(record.contract),
      chainId: CHAIN_ID,
      blockNumber: record.blockNumber as number,
      blockHash: (record.blockHash as string).toLowerCase(),
      mintedTokenIds: ids,
    },
    issues: [],
  };
}
