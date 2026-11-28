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
import { crossingFromMintBlocks, mintedIdsFromEvents, type MintSnapshot } from "./snapshot.ts";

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
  const mintedEntries: { tokenId: number; blockNumber: number }[] = [];
  for (const entry of transfers) {
    if (entry.from.toLowerCase() !== "0x0000000000000000000000000000000000000000") continue;
    mintedEntries.push({ tokenId: entry.tokenId, blockNumber: entry.blockNumber });
  }
  for (const batch of consecutive) {
    if (batch.from.toLowerCase() !== "0x0000000000000000000000000000000000000000") continue;
    if (batch.toTokenId < batch.fromTokenId) continue;
    for (let tokenId = batch.fromTokenId; tokenId <= batch.toTokenId; tokenId += 1) {
      mintedEntries.push({ tokenId, blockNumber: batch.blockNumber });
    }
  }
  const mintedTokenIds = mintedIdsFromEvents({
    transfers: transfers.map((entry) => ({ from: entry.from, tokenId: entry.tokenId })),
    consecutive: consecutive.map((entry) => ({
      from: entry.from,
      fromTokenId: entry.fromTokenId,
      toTokenId: entry.toTokenId,
    })),
  });
  const crossing = crossingFromMintBlocks(mintedEntries, Number(blockNumber));
  if (crossing.supplyAtBlock !== mintedTokenIds.length) {
    throw new Error(
      `Mint log count ${crossing.supplyAtBlock} does not match the snapshot count ${mintedTokenIds.length}. No token list was guessed.`,
    );
  }
  return {
    version: 1,
    source: "chain",
    contract: COLLECTION_CONTRACT,
    chainId: CHAIN_ID,
    blockNumber: Number(blockNumber),
    blockHash: block.hash.toLowerCase(),
    mintedTokenIds,
    crossing,
  };
}

/** Public archive RPCs used for this collection reject ranges above about 100 blocks. */
export function logScanChunkSize(): bigint {
  const raw = process.env.ETHEREUM_LOG_CHUNK_SIZE?.trim();
  if (!raw) return LOG_SCAN_CHUNK_SIZE;
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new Error("ETHEREUM_LOG_CHUNK_SIZE must be a positive integer.");
  }
  return BigInt(raw);
}

function client(rpcUrl: string): PublicClient {
  return createPublicClient({
    chain: mainnet,
    transport: http(rpcUrl, { timeout: 20_000, retryCount: 2 }),
  });
}

async function mapChunks<T>(
  chunks: Array<[bigint, bigint]>,
  worker: (start: bigint, end: bigint) => Promise<T[]>,
): Promise<T[]> {
  const results: T[][] = new Array(chunks.length);
  let next = 0;
  const requested = Number(process.env.ETHEREUM_LOG_CONCURRENCY ?? "4");
  const concurrency = Math.min(
    Number.isInteger(requested) && requested >= 1 && requested <= 8 ? requested : 4,
    chunks.length,
  );

  async function run(): Promise<void> {
    while (next < chunks.length) {
      const index = next;
      next += 1;
      const [start, end] = chunks[index] ?? [];
      if (start === undefined || end === undefined) continue;
      let last: unknown;
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        try {
          results[index] = await worker(start, end);
          last = undefined;
          break;
        } catch (error) {
          last = error;
          await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
        }
      }
      if (last !== undefined) {
        const message = last instanceof Error ? last.message : String(last);
        throw new Error(`Log scan failed for blocks ${start}–${end} after 4 attempts: ${message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => run()));
  return results.flat();
}

export function createViemChainReader(rpcUrl: string): ChainReader {
  const publicClient = client(rpcUrl);
  const chunkSize = logScanChunkSize();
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
      const chunks = blockChunks(fromBlock, toBlock, chunkSize);
      return mapChunks(chunks, async (start, end) => {
        const logs = await publicClient.getLogs({
          address: COLLECTION_CONTRACT,
          event: transferEvent,
          args: { from: zeroAddress },
          fromBlock: start,
          toBlock: end,
        });
        const entries: MintTransfer[] = [];
        for (const log of logs) {
          if (log.args.tokenId === undefined || !log.args.from) continue;
          entries.push({
            from: log.args.from,
            tokenId: Number(log.args.tokenId),
            blockNumber: Number(log.blockNumber),
            logIndex: log.logIndex ?? 0,
          });
        }
        return entries;
      });
    },
    async getConsecutiveMints(fromBlock, toBlock) {
      const chunks = blockChunks(fromBlock, toBlock, chunkSize);
      return mapChunks(chunks, async (start, end) => {
        const logs = await publicClient.getLogs({
          address: COLLECTION_CONTRACT,
          event: consecutiveEvent,
          fromBlock: start,
          toBlock: end,
        });
        const entries: ConsecutiveMint[] = [];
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
        return entries;
      });
    },
  };
}
