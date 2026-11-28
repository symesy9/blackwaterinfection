import { isRatTokenId } from "../lib/artworkPath";
import {
  BW_RATS_CONTRACT,
  FLEX_ALCHEMY_MAX_PAGES,
  FLEX_ALCHEMY_PAGE_SIZE,
  FLEX_MAX_RATS,
  FLEX_MAX_WALLETS,
} from "../lib/limits";
import { isFlexWallet, normaliseWallet } from "../lib/wallets";

const CACHE_MS = 3 * 60 * 1000;
const BLOCKSCOUT_INSTANCES = `https://eth.blockscout.com/api/v2/tokens/${BW_RATS_CONTRACT}/instances`;
const INSTANCE_PAGE_CAP = 100;

export type FlexRatRecord = {
  tokenId: number;
  name: string;
};

export type FlexWalletReport = {
  address: string;
  status: "ok" | "error";
  count: number;
  error?: string;
};

export type FlexLookupResult = {
  outcome: "ok" | "empty" | "error" | "invalid";
  rats: FlexRatRecord[];
  wallets: FlexWalletReport[];
  truncated: boolean;
  message?: string;
};

export type FlexLookupOptions = {
  alchemyKey?: string;
  rpcUrl?: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
};

type AlchemyNft = {
  tokenId?: string;
  contract?: { address?: string };
};

const idCache = new Map<string, { at: number; tokenIds: number[]; truncated: boolean }>();

function cacheFresh(at: number): boolean {
  return Date.now() - at < CACHE_MS;
}

function ratRecord(tokenId: number): FlexRatRecord {
  return { tokenId, name: `Blackwater Rat #${tokenId}` };
}

export function parseAlchemyNfts(nfts: readonly AlchemyNft[]): FlexRatRecord[] {
  const records: FlexRatRecord[] = [];
  const seen = new Set<number>();

  for (const nft of nfts) {
    const contract = nft.contract?.address;
    if (contract && contract.toLowerCase() !== BW_RATS_CONTRACT.toLowerCase()) continue;
    const rawId = nft.tokenId;
    if (!rawId) continue;
    const tokenId = Number.parseInt(rawId, rawId.startsWith("0x") ? 16 : 10);
    if (!isRatTokenId(tokenId) || seen.has(tokenId)) continue;
    seen.add(tokenId);
    records.push(ratRecord(tokenId));
  }

  return records;
}

async function fetchAlchemyWallet(
  owner: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<{ tokenIds: number[]; rats: FlexRatRecord[]; truncated: boolean }> {
  const rats: FlexRatRecord[] = [];
  let pageKey: string | undefined;
  let truncated = false;

  for (let page = 0; page < FLEX_ALCHEMY_MAX_PAGES; page += 1) {
    const url = new URL(
      `https://eth-mainnet.g.alchemy.com/nft/v3/${encodeURIComponent(apiKey)}/getNFTsForOwner`,
    );
    url.searchParams.set("owner", owner);
    url.searchParams.set("contractAddresses[]", BW_RATS_CONTRACT);
    url.searchParams.set("withMetadata", "false");
    url.searchParams.set("pageSize", String(FLEX_ALCHEMY_PAGE_SIZE));
    if (pageKey) url.searchParams.set("pageKey", pageKey);

    const response = await fetchImpl(url.toString(), { signal });
    if (!response.ok) {
      throw new Error(`Alchemy NFT API HTTP ${response.status}`);
    }
    const body = (await response.json()) as { ownedNfts?: AlchemyNft[]; pageKey?: string };
    rats.push(...parseAlchemyNfts(body.ownedNfts ?? []));
    pageKey = body.pageKey;
    if (!pageKey) break;
    if (page === FLEX_ALCHEMY_MAX_PAGES - 1) truncated = true;
  }

  const deduped = new Map<number, FlexRatRecord>();
  for (const rat of rats) deduped.set(rat.tokenId, rat);
  return {
    tokenIds: [...deduped.keys()].sort((a, b) => a - b),
    rats: [...deduped.values()],
    truncated,
  };
}

type InstancePage = {
  items?: { id?: string | number }[];
  next_page_params?: Record<string, string | number | null> | null;
};

function instanceIds(items: InstancePage["items"]): number[] {
  if (!Array.isArray(items)) return [];
  const ids: number[] = [];
  for (const item of items) {
    const tokenId = Number(item?.id);
    if (isRatTokenId(tokenId)) ids.push(tokenId);
  }
  return ids;
}

async function readJson(url: string, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<InstancePage> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const response = await fetchImpl(url, { signal });
    if (response.status === 429) {
      lastStatus = 429;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      continue;
    }
    if (!response.ok) throw new Error(`Collection index HTTP ${response.status}`);
    return (await response.json()) as InstancePage;
  }
  throw new Error(lastStatus === 429 ? "The collection index is busy. Try again." : "Collection index failed");
}

async function tokenIdsFromBlockscout(
  owner: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<{ tokenIds: number[]; truncated: boolean }> {
  const cached = idCache.get(owner);
  if (cached && cacheFresh(cached.at)) return cached;

  const seen = new Set<number>();
  let url = new URL(BLOCKSCOUT_INSTANCES);
  url.searchParams.set("holder_address_hash", owner);
  let truncated = false;

  for (let page = 0; page < INSTANCE_PAGE_CAP; page += 1) {
    const body = await readJson(url.toString(), fetchImpl, signal);
    if (!Array.isArray(body.items)) throw new Error("Collection index failed");
    for (const tokenId of instanceIds(body.items)) seen.add(tokenId);
    const next = body.next_page_params;
    if (!next) break;
    if (page === INSTANCE_PAGE_CAP - 1) {
      truncated = true;
      break;
    }
    url = new URL(BLOCKSCOUT_INSTANCES);
    url.searchParams.set("holder_address_hash", owner);
    for (const [key, value] of Object.entries(next)) {
      if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
    }
  }

  const tokenIds = [...seen].sort((a, b) => a - b);
  const result = { at: Date.now(), tokenIds, truncated };
  idCache.set(owner, result);
  return result;
}

function trimRats(rats: FlexRatRecord[]): { rats: FlexRatRecord[]; truncated: boolean } {
  const sorted = [...rats].sort((a, b) => a.tokenId - b.tokenId);
  const deduped: FlexRatRecord[] = [];
  const seen = new Set<number>();
  for (const rat of sorted) {
    if (seen.has(rat.tokenId)) continue;
    seen.add(rat.tokenId);
    deduped.push(rat);
  }
  if (deduped.length <= FLEX_MAX_RATS) return { rats: deduped, truncated: false };
  return { rats: deduped.slice(0, FLEX_MAX_RATS), truncated: true };
}

export async function lookupFlexRats(
  wallets: readonly string[],
  options: FlexLookupOptions = {},
): Promise<FlexLookupResult> {
  const fetchImpl = options.fetch ?? fetch;
  const alchemyKey = options.alchemyKey?.trim() || "";
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const value of wallets) {
    const wallet = normaliseWallet(value);
    if (!wallet || seen.has(wallet)) continue;
    seen.add(wallet);
    unique.push(wallet);
    if (unique.length >= FLEX_MAX_WALLETS) break;
  }

  if (unique.length === 0 || unique.some((wallet) => !isFlexWallet(wallet))) {
    return {
      outcome: "invalid",
      rats: [],
      wallets: [],
      truncated: false,
      message: "Enter a valid Ethereum wallet address.",
    };
  }

  const reports: FlexWalletReport[] = [];
  const found: FlexRatRecord[] = [];
  let truncated = false;

  for (const wallet of unique) {
    if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      if (alchemyKey) {
        try {
          const alchemy = await fetchAlchemyWallet(wallet, alchemyKey, fetchImpl, options.signal);
          found.push(...alchemy.rats);
          reports.push({ address: wallet, status: "ok", count: alchemy.tokenIds.length });
          if (alchemy.truncated) truncated = true;
          continue;
        } catch (error) {
          if (options.signal?.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
          /* The collection index is the fallback when the indexer is unavailable. */
        }
      }
      const indexed = await tokenIdsFromBlockscout(wallet, fetchImpl, options.signal);
      found.push(...indexed.tokenIds.map(ratRecord));
      reports.push({ address: wallet, status: "ok", count: indexed.tokenIds.length });
      if (indexed.truncated) truncated = true;
    } catch (error) {
      if (options.signal?.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
      reports.push({
        address: wallet,
        status: "error",
        count: 0,
        error: error instanceof Error ? error.message : "Wallet search failed",
      });
    }
  }

  const failed = reports.filter((report) => report.status === "error");
  if (failed.length === reports.length) {
    return {
      outcome: "error",
      rats: [],
      wallets: reports,
      truncated: false,
      message: "The collection search failed. This is not an empty wallet. Try again.",
    };
  }

  const trimmed = trimRats(found);
  truncated = truncated || trimmed.truncated;
  const message = [
    failed.length > 0
      ? "One wallet could not be searched. The grid uses the wallets that responded."
      : "",
    truncated ? `Showing the first ${trimmed.rats.length} Rats.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (trimmed.rats.length === 0 && failed.length > 0) {
    return {
      outcome: "error",
      rats: [],
      wallets: reports,
      truncated: false,
      message: "A wallet search failed, so this is not an empty result. Try again.",
    };
  }

  if (trimmed.rats.length === 0) {
    return {
      outcome: "empty",
      rats: [],
      wallets: reports,
      truncated: false,
    };
  }

  return {
    outcome: "ok",
    rats: trimmed.rats,
    wallets: reports,
    truncated,
    message: message || undefined,
  };
}

/** Test hook. */
export function clearFlexLookupCache(): void {
  idCache.clear();
}
