type AlchemyOwnedNft = {
  tokenId?: string;
  id?: { tokenId?: string };
};

export async function fetchOwnedTokenIdsFromAlchemy(
  owner: string,
  contractAddress: string,
  apiKey: string,
): Promise<number[]> {
  const ids = new Set<number>();
  let pageKey: string | undefined;

  for (let page = 0; page < 20; page += 1) {
    const url = new URL(
      `https://eth-mainnet.g.alchemy.com/nft/v3/${encodeURIComponent(apiKey)}/getNFTsForOwner`,
    );
    url.searchParams.set("owner", owner);
    url.searchParams.set("contractAddresses[]", contractAddress);
    url.searchParams.set("withMetadata", "false");
    if (pageKey) url.searchParams.set("pageKey", pageKey);

    const res = await fetch(url.toString());
    if (!res.ok) {
      throw new Error(`Alchemy NFT API HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      ownedNfts?: AlchemyOwnedNft[];
      pageKey?: string;
    };

    for (const nft of body.ownedNfts ?? []) {
      const raw = nft.tokenId ?? nft.id?.tokenId;
      if (!raw) continue;
      const tokenId = Number.parseInt(raw, raw.startsWith("0x") ? 16 : 10);
      if (Number.isFinite(tokenId)) ids.add(tokenId);
    }

    pageKey = body.pageKey;
    if (!pageKey) break;
  }

  return [...ids].sort((a, b) => a - b);
}
