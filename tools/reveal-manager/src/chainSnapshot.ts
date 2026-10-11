import {
  createPublicClient,
  decodeEventLog,
  http,
  parseAbiItem,
  zeroAddress,
  type PublicClient,
} from "viem";
import { mainnet } from "viem/chains";
import {
  CHAIN_ID,
  COLLECTION_CONTRACT,
  DEFAULT_LOG_FROM_BLOCK,
  LOG_SCAN_CHUNK_SIZE,
} from "./constants.ts";
import { mintedIdsFromEvents, type MintSnapshot } from "./snapshot.ts";

const transferEvent = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
);
const consecutiveEvent = parseAbiItem(
  "event ConsecutiveTransfer(uint256 indexed fromTokenId, uint256 toTokenId, address indexed from, address indexed to)",
);

export type MintTransfer = {
  from: string;
  tokenId: number;
  blockNumber: number;
  logIndex: number;
};

export type ConsecutiveMint = {
  from: string;
  fromTokenId: number;
  toTokenId: number;
  blockNumber: number;
};

export type ChainReader = {
  getChainId: () => Promise<number>;
  getBlock: (blockNumber: bigint) => Promise<{ number: bigint; hash: `0x${string}` }>;
  getMintTransfers: (fromBlock: bigint, toBlock: bigint) => Promise<MintTransfer[]>;
  getConsecutiveMints: (fromBlock: bigint, toBlock: bigint) => Promise<ConsecutiveMint[]>;
};

export function blockChunks(fromBlock: bigint, toBlock: bigint, size: bigint): Array<[bigint, bigint]> {
  if (size <= 0n) throw new Error("Chunk size must be positive.");
  if (toBlock < fromBlock) return [];
  const chunks: Array<[bigint, bigint]> = [];
  let cursor = fromBlock;
  while (cursor <= toBlock) {
    const end = cursor + size - 1n > toBlock ? toBlock : cursor + size - 1n;
    chunks.push([cursor, end]);
    cursor = end + 1n;
  }
  return chunks;
}

export async function captureMintSnapshot(
  reader: ChainReader,
  blockNumber: bigint,
  fromBlock: bigint = DEFAULT_LOG_FROM_BLOCK,
): Promise<MintSnapshot> {
  const chainId = await reader.getChainId();
  if (chainId !== CHAIN_ID) {
    throw new Error(`RPC chain id ${chainId} is not Ethereum mainnet (${CHAIN_ID}).`);
  }
  const block = await reader.getBlock(blockNumber);
  if (!block.hash) throw new Error(`Block ${blockNumber} has no hash.`);
  if (block.number !== blockNumber) {
    throw new Error(`Block reader returned ${block.number} for requested ${blockNumber}.`);
  }
  const [transfers, consecutive] = await Promise.all([
    reader.getMintTransfers(fromBlock, blockNumber),
    reader.getConsecutiveMints(fromBlock, blockNumber),
  ]);
  const mintedTokenIds = mintedIdsFromEvents({
    transfers: transfers.map((entry) => ({ from: entry.from, tokenId: entry.tokenId })),
    consecutive: consecutive.map((entry) => ({
      from: entry.from,
      fromTokenId: entry.fromTokenId,
      toTokenId: entry.toTokenId,
    })),
  });
  return {
    version: 1,
    source: "chain",
    contract: COLLECTION_CONTRACT,
    chainId: CHAIN_ID,
    blockNumber: Number(blockNumber),
    blockHash: block.hash.toLowerCase(),
    mintedTokenIds,
  };
}

function client(rpcUrl: string): PublicClient {
  return createPublicClient({ chain: mainnet, transport: http(rpcUrl) });
}

export function createViemChainReader(rpcUrl: string): ChainReader {
  const publicClient = client(rpcUrl);
  return {
    async getChainId() {
      return publicClient.getChainId();
    },
    async getBlock(blockNumber) {
      const block = await publicClient.getBlock({ blockNumber });
      if (!block.hash) throw new Error(`Block ${blockNumber} has no hash.`);
      return { number: block.number, hash: block.hash };
    },
    async getMintTransfers(fromBlock, toBlock) {
      const entries: MintTransfer[] = [];
      for (const [start, end] of blockChunks(fromBlock, toBlock, LOG_SCAN_CHUNK_SIZE)) {
        const logs = await publicClient.getLogs({
          address: COLLECTION_CONTRACT,
          event: transferEvent,
          args: { from: zeroAddress },
          fromBlock: start,
          toBlock: end,
        });
        for (const log of logs) {
          if (log.args.tokenId === undefined || !log.args.from) continue;
          entries.push({
            from: log.args.from,
            tokenId: Number(log.args.tokenId),
            blockNumber: Number(log.blockNumber),
            logIndex: log.logIndex ?? 0,
          });
        }
      }
      return entries;
    },
    async getConsecutiveMints(fromBlock, toBlock) {
      const entries: ConsecutiveMint[] = [];
      for (const [start, end] of blockChunks(fromBlock, toBlock, LOG_SCAN_CHUNK_SIZE)) {
        const logs = await publicClient.getLogs({
          address: COLLECTION_CONTRACT,
          event: consecutiveEvent,
          fromBlock: start,
          toBlock: end,
        });
        for (const log of logs) {
          const decoded = decodeEventLog({
            abi: [consecutiveEvent],
            data: log.data,
            topics: log.topics,
          });
          const from = decoded.args.from;
          if (!from) continue;
          entries.push({
            from,
            fromTokenId: Number(decoded.args.fromTokenId),
            toTokenId: Number(decoded.args.toTokenId),
            blockNumber: Number(log.blockNumber),
          });
        }
      }
      return entries;
    },
  };
}
