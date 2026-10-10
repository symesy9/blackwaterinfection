import type { Address, PublicClient } from "viem";
import { parseAbiItem } from "viem";
import { BW_RATS_CONTRACT, LOG_SCAN_CHUNK_SIZE } from "../config";
import type { TransferEntry } from "../types";

const transferEvent = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
);

function toTransferEntry(log: {
  args: { from?: Address; to?: Address; tokenId?: bigint };
  blockNumber: bigint;
  logIndex: number;
}): TransferEntry | null {
  const { from, to, tokenId } = log.args;
  if (!from || !to || tokenId === undefined) return null;
  return {
    tokenId: Number(tokenId),
    from,
    to,
    blockNumber: Number(log.blockNumber),
    logIndex: log.logIndex,
  };
}

async function fetchDirectionLogs(
  client: PublicClient,
  owner: Address,
  fromBlock: bigint,
  toBlock: bigint,
  direction: "to" | "from",
): Promise<TransferEntry[]> {
  const entries: TransferEntry[] = [];
  let cursor = fromBlock;

  while (cursor <= toBlock) {
    const chunkEnd =
      cursor + LOG_SCAN_CHUNK_SIZE > toBlock ? toBlock : cursor + LOG_SCAN_CHUNK_SIZE;

    const logs = await client.getLogs({
      address: BW_RATS_CONTRACT,
      event: transferEvent,
      args: direction === "to" ? { to: owner } : { from: owner },
      fromBlock: cursor,
      toBlock: chunkEnd,
    });

    for (const log of logs) {
      const entry = toTransferEntry(log);
      if (entry) entries.push(entry);
    }

    cursor = chunkEnd + 1n;
  }

  return entries;
}

export async function fetchTransferEntriesFromLogs(
  client: PublicClient,
  owner: Address,
  fromBlock: bigint,
): Promise<TransferEntry[]> {
  const latest = await client.getBlockNumber();
  const [incoming, outgoing] = await Promise.all([
    fetchDirectionLogs(client, owner, fromBlock, latest, "to"),
    fetchDirectionLogs(client, owner, fromBlock, latest, "from"),
  ]);

  const merged = [...incoming, ...outgoing];
  const dedup = new Map<string, TransferEntry>();
  for (const entry of merged) {
    const key = `${entry.blockNumber}:${entry.logIndex}:${entry.tokenId}`;
    dedup.set(key, entry);
  }
  return [...dedup.values()];
}
