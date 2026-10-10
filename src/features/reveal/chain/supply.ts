import type { PublicClient } from "viem";
import {
  BW_RATS_CONTRACT,
  BW_RATS_MAX_SUPPLY,
  BW_RATS_REVEAL_MILESTONE,
} from "./config";
import { erc721ReadAbi } from "./abi";
import type { LiveSupplySnapshot } from "./types";

export function buildSupplySnapshot(minted: number | null, error?: string): LiveSupplySnapshot {
  const progressPct =
    minted === null
      ? null
      : Math.min(100, Math.round((minted / BW_RATS_MAX_SUPPLY) * 1000) / 10);

  return {
    minted,
    milestone: BW_RATS_REVEAL_MILESTONE,
    maxSupply: BW_RATS_MAX_SUPPLY,
    progressPct,
    error,
  };
}

/**
 * Reads on-chain totalSupply() as the reported minted count.
 * SeaDrop / ERC721A collections typically expose mint progress here; burns may
 * reduce this value depending on implementation — treat as chain-reported minted.
 */
export async function fetchLiveMintedSupply(
  client: PublicClient,
): Promise<LiveSupplySnapshot> {
  try {
    const raw = await client.readContract({
      address: BW_RATS_CONTRACT,
      abi: erc721ReadAbi,
      functionName: "totalSupply",
    });
    const minted = Number(raw);
    if (!Number.isFinite(minted) || minted < 0) {
      return buildSupplySnapshot(null, "Unexpected totalSupply response.");
    }
    return buildSupplySnapshot(minted);
  } catch (err) {
    const message = err instanceof Error ? err.message : "RPC read failed.";
    return buildSupplySnapshot(null, message);
  }
}

export function isRevealMilestoneReached(snapshot: LiveSupplySnapshot): boolean {
  return snapshot.minted !== null && snapshot.minted >= snapshot.milestone;
}
