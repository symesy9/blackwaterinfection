import { createPublicClient, http, type PublicClient } from "viem";
import { mainnet } from "viem/chains";
import { readChainEnv } from "./config";

let cached: PublicClient | null = null;

export function getRevealPublicClient(): PublicClient {
  if (cached) return cached;
  const { rpcUrl } = readChainEnv();
  cached = createPublicClient({
    chain: mainnet,
    transport: http(rpcUrl, { timeout: 20_000 }),
  }) as PublicClient;
  return cached;
}

export function resetRevealPublicClientForTests() {
  cached = null;
}
