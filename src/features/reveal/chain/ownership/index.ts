import type { Address, PublicClient } from "viem";
import { getAddress, isAddress } from "viem";
import { BW_RATS_CONTRACT, readChainEnv } from "../config";
import type { OwnedTokenDiscoveryResult } from "../types";
import { fetchOwnedTokenIdsFromAlchemy } from "./alchemy";
import { applyTransferEntries } from "./applyTransfers";
import { fetchTransferEntriesFromEtherscan } from "./etherscan";
import { fetchTransferEntriesFromLogs } from "./transferLogs";

export { applyTransferEntries } from "./applyTransfers";

export async function discoverOwnedTokenIds(
  owner: string,
  client: PublicClient | null,
): Promise<OwnedTokenDiscoveryResult> {
  if (!isAddress(owner)) {
    return {
      tokenIds: [],
      method: "none",
      warning: "Invalid wallet address.",
    };
  }

  const checksumOwner = getAddress(owner);
  const env = readChainEnv();

  if (env.alchemyApiKey) {
    try {
      const tokenIds = await fetchOwnedTokenIdsFromAlchemy(
        checksumOwner,
        BW_RATS_CONTRACT,
        env.alchemyApiKey,
      );
      return { tokenIds, method: "alchemy" };
    } catch {
      /* fall through */
    }
  }

  if (env.etherscanApiKey) {
    try {
      const entries = await fetchTransferEntriesFromEtherscan(
        checksumOwner,
        BW_RATS_CONTRACT,
        env.etherscanApiKey,
      );
      return {
        tokenIds: applyTransferEntries(checksumOwner, entries),
        method: "etherscan",
      };
    } catch {
      /* fall through */
    }
  }

  if (client) {
    try {
      const entries = await fetchTransferEntriesFromLogs(
        client,
        checksumOwner as Address,
        env.logFromBlock,
      );
      return {
        tokenIds: applyTransferEntries(checksumOwner, entries),
        method: "transfer_logs",
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Transfer log scan failed.";
      return {
        tokenIds: [],
        method: "none",
        warning: `${message} Configure VITE_ETHERSCAN_API_KEY or VITE_ALCHEMY_API_KEY, or an archive-capable VITE_ETHEREUM_RPC_URL with VITE_BW_RATS_LOG_FROM_BLOCK.`,
      };
    }
  }

  return {
    tokenIds: [],
    method: "none",
    warning:
      "Ownership indexing unavailable. Add VITE_ETHERSCAN_API_KEY or VITE_ALCHEMY_API_KEY to .env.local.",
  };
}

/** Optional spot-check — drops IDs that no longer resolve to the wallet. */
export async function verifyOwnedTokenIds(
  client: PublicClient,
  owner: Address,
  tokenIds: readonly number[],
): Promise<number[]> {
  const verified: number[] = [];
  for (const tokenId of tokenIds) {
    try {
      const currentOwner = await client.readContract({
        address: BW_RATS_CONTRACT,
        abi: [
          {
            type: "function",
            name: "ownerOf",
            stateMutability: "view",
            inputs: [{ type: "uint256" }],
            outputs: [{ type: "address" }],
          },
        ],
        functionName: "ownerOf",
        args: [BigInt(tokenId)],
      });
      if (currentOwner.toLowerCase() === owner.toLowerCase()) {
        verified.push(tokenId);
      }
    } catch {
      /* burned or invalid id */
    }
  }
  return verified;
}
