import type { TransferEntry } from "../types";

function normaliseAddr(addr: string): string {
  return addr.toLowerCase();
}

/** Replay ERC-721 Transfer history to compute current holdings for one wallet. */
export function applyTransferEntries(
  owner: string,
  entries: readonly TransferEntry[],
): number[] {
  const target = normaliseAddr(owner);
  const sorted = [...entries].sort((a, b) => {
    if (a.blockNumber !== b.blockNumber) return a.blockNumber - b.blockNumber;
    return a.logIndex - b.logIndex;
  });

  const owned = new Set<number>();
  for (const entry of sorted) {
    const from = normaliseAddr(entry.from);
    const to = normaliseAddr(entry.to);
    if (to === target) owned.add(entry.tokenId);
    if (from === target) owned.delete(entry.tokenId);
  }

  return [...owned].sort((a, b) => a - b);
}
