import { REVEAL_COLLECTION } from "../config/constants";

/** Ethereum mainnet — read-only holder terminal. */
export const BW_RATS_CHAIN_ID = 1 as const;

export const BW_RATS_CONTRACT = REVEAL_COLLECTION.contractAddress as `0x${string}`;

export const BW_RATS_COLLECTION_NAME = REVEAL_COLLECTION.name;

export const BW_RATS_MAX_SUPPLY = REVEAL_COLLECTION.totalSupply;

export const BW_RATS_REVEAL_MILESTONE = REVEAL_COLLECTION.revealMilestone;

/** Default public RPC (override with VITE_ETHEREUM_RPC_URL for archive/indexing). */
export const DEFAULT_ETHEREUM_RPC_URL = "https://ethereum.publicnode.com";

/** Block span per eth_getLogs request (provider limits vary). */
export const LOG_SCAN_CHUNK_SIZE = 9_000n;

/**
 * First block to scan Transfer logs when no indexer API is configured.
 * Override via VITE_BW_RATS_LOG_FROM_BLOCK after contract deployment is known.
 */
export const DEFAULT_LOG_FROM_BLOCK = 23_800_000n;

export function readChainEnv() {
  const rpcUrl =
    import.meta.env.VITE_ETHEREUM_RPC_URL?.trim() || DEFAULT_ETHEREUM_RPC_URL;
  const etherscanApiKey = import.meta.env.VITE_ETHERSCAN_API_KEY?.trim() || "";
  const alchemyApiKey = import.meta.env.VITE_ALCHEMY_API_KEY?.trim() || "";
  const logFromBlockRaw = import.meta.env.VITE_BW_RATS_LOG_FROM_BLOCK?.trim();
  const logFromBlock = logFromBlockRaw
    ? BigInt(logFromBlockRaw)
    : DEFAULT_LOG_FROM_BLOCK;

  return {
    rpcUrl,
    etherscanApiKey,
    alchemyApiKey,
    logFromBlock,
  };
}
