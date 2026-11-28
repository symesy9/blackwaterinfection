import { describe, expect, it } from "vitest";
import { artworkRequestTokenId, ratArtworkUrl } from "../lib/artwork";
import { gridImageBoxes, openRowRects } from "../lib/gridGeometry";
import { autoColumns, rowStartColumn, spacingRatio } from "../lib/layout";
import { parseTraitBook, reorderVisible, sortTokenIds } from "../lib/order";
import { BW_RATS_CONTRACT } from "../lib/limits";
import { prepareWalletFields } from "../lib/wallets";
import { clearFlexLookupCache, lookupFlexRats, parseAlchemyNfts } from "../server/lookup";
import { REVEAL_COLLECTION } from "../../reveal/config/constants";

describe("flex wallet entry", () => {
  it("rejects an invalid address and duplicate wallets", () => {
    const result = prepareWalletFields([
      "0x526a3a47eb7301bbd51fe00617d2e7da50262ef8",
      "not-a-wallet",
      "0x526A3A47EB7301BBD51FE00617D2E7DA50262EF8",
    ]);
    expect(result.wallets).toEqual(["0x526a3a47eb7301bbd51fe00617d2e7da50262ef8"]);
    expect(result.errors.map((error) => error.message)).toEqual([
      "Enter a valid Ethereum address.",
      "That wallet is already in the list.",
    ]);
  });
});

describe("flex artwork paths", () => {
  it("maps a token id onto the hosted library and refuses the trial folder", () => {
    expect(ratArtworkUrl(42, "/artwork/rats")).toBe("/artwork/rats/42.webp");
    expect(ratArtworkUrl(187, "https://art.example.com/rats/")).toBe("https://art.example.com/rats/187.webp");
    expect(ratArtworkUrl(892, "https://art.example.com/community/rats")).toBe(
      "https://art.example.com/community/rats/892.webp",
    );
    expect(ratArtworkUrl(0, "/artwork/rats")).toBeNull();
    expect(ratArtworkUrl(4445, "/artwork/rats")).toBeNull();
    expect(ratArtworkUrl(1.5, "/artwork/rats")).toBeNull();
    expect(artworkRequestTokenId("/artwork/rats/4444.webp")).toBe(4444);
    expect(artworkRequestTokenId("/artwork/rats/_trial/1.webp")).toBeNull();
    expect(artworkRequestTokenId("/artwork/rats/042.webp")).toBeNull();
    expect(artworkRequestTokenId("/artwork/rats/1.png")).toBeNull();
  });
});

describe("flex grid layout", () => {
  it("chooses even frames for the sample collection sizes", () => {
    expect(autoColumns(1, "square")).toBe(1);
    expect(autoColumns(2, "square")).toBe(2);
    expect(autoColumns(3, "square")).toBe(3);
    expect(autoColumns(4, "square")).toBe(2);
    expect(autoColumns(6, "square")).toBe(3);
    expect(autoColumns(9, "square")).toBe(3);
    expect(autoColumns(12, "square")).toBe(4);
    expect(autoColumns(25, "square")).toBe(5);
    expect(autoColumns(441, "square")).toBe(21);
    expect(spacingRatio("none")).toBe(0);
    const grid = gridImageBoxes({
      count: 4,
      columns: 2,
      spacing: "none",
      showTokenIds: false,
      cell: 100,
    });
    expect(grid.boxes[0]).toMatchObject({ x: 0, y: 0, size: 100 });
    expect(grid.width).toBe(200);
    expect(grid.height).toBe(200);
    expect(grid.boxes[1]?.x).toBe((grid.boxes[0]?.x ?? 0) + (grid.boxes[0]?.size ?? 0));
    expect(grid.boxes[2]?.y).toBe((grid.boxes[0]?.y ?? 0) + (grid.boxes[0]?.size ?? 0));
    const short = gridImageBoxes({ count: 8, columns: 5, spacing: "none", showTokenIds: false, cell: 100 });
    expect(openRowRects(short)).toEqual([
      { x: 0, y: 100, width: 100, height: 100 },
      { x: 400, y: 100, width: 100, height: 100 },
    ]);
  });

  it("reorders by drag and groups a trait", () => {
    expect(reorderVisible([1, 2, 3, 9], new Set([9]), 0, 2)).toEqual([2, 3, 1, 9]);
    const book = parseTraitBook({
      keys: ["Backgrounds", "Clothing", "Eyes", "Factions", "Fur", "Head", "Mouth", "Hoodies", "Masks", "The Inner Eight", "1/1"],
      byId: {
        "2": ["Steel", "", "", "", "", "", "", "", "", "", ""],
        "5": ["", "", "", "", "", "", "", "", "", "", ""],
        "4": ["Flesh", "", "", "", "", "", "", "", "", "", ""],
      },
    });
    expect(sortTokenIds([5, 2, 4], "Backgrounds", book)).toEqual([4, 2, 5]);
    expect(rowStartColumn(5, 3, 1)).toBe(0.5);
    expect(rowStartColumn(4, 2, 1)).toBe(0);
  });
});

describe("flex collection search", () => {
  it("keeps the official contract and ignores other collections in an indexer payload", () => {
    expect(BW_RATS_CONTRACT).toBe(REVEAL_COLLECTION.contractAddress);
    const rats = parseAlchemyNfts([
      {
        contract: { address: BW_RATS_CONTRACT },
        tokenId: "1305",
      },
      {
        contract: { address: "0x0000000000000000000000000000000000000001" },
        tokenId: "9",
      },
    ]);
    expect(rats).toEqual([{ tokenId: 1305, name: "Blackwater Rat #1305" }]);
  });

  it("returns owned token ids without calling a metadata or image host", async () => {
    clearFlexLookupCache();
    const urls: string[] = [];
    const wallet = "0x1111111111111111111111111111111111111111";
    const result = await lookupFlexRats([wallet], {
      alchemyKey: "test-key",
      fetch: async (input) => {
        const url = String(input);
        urls.push(url);
        return new Response(
          JSON.stringify({
            ownedNfts: [
              { contract: { address: BW_RATS_CONTRACT }, tokenId: "42" },
              { contract: { address: BW_RATS_CONTRACT }, tokenId: "187" },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    expect(result.outcome).toBe("ok");
    expect(result.rats.map((rat) => rat.tokenId)).toEqual([42, 187]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("withMetadata=false");
    expect(urls.some((url) => /ipfs|pinata|tokenuri/i.test(url))).toBe(false);
  });

  it("reports an indexer failure instead of an empty wallet", async () => {
    clearFlexLookupCache();
    const result = await lookupFlexRats(["0x526a3a47eb7301bbd51fe00617d2e7da50262ef8"], {
      alchemyKey: "test-key",
      fetch: async () => {
        throw new Error("indexer down");
      },
    });
    expect(result.outcome).toBe("error");
    expect(result.rats).toEqual([]);
    expect(result.message?.toLowerCase()).toContain("not an empty");
  });

  it("pages current holdings instead of transfer history", async () => {
    clearFlexLookupCache();
    const wallet = "0x2222222222222222222222222222222222222222";
    const urls: string[] = [];
    const result = await lookupFlexRats([wallet], {
      fetch: async (input) => {
        const url = String(input);
        urls.push(url);
        if (!url.includes("unique_token")) {
          return new Response(
            JSON.stringify({
              items: [{ id: "10" }, { id: "11" }],
              next_page_params: { holder_address_hash: wallet, unique_token: 2 },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ items: [{ id: "12" }], next_page_params: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    });
    expect(result.outcome).toBe("ok");
    expect(result.truncated).toBe(false);
    expect(result.rats.map((rat) => rat.tokenId)).toEqual([10, 11, 12]);
    expect(urls.every((url) => url.includes("/api/v2/tokens/") && !url.includes("tokennfttx"))).toBe(true);
  });

  it("does not treat a cancelled search as an empty wallet", async () => {
    clearFlexLookupCache();
    const controller = new AbortController();
    controller.abort();
    await expect(
      lookupFlexRats(["0x1111111111111111111111111111111111111111"], {
        signal: controller.signal,
        fetch: async () => {
          throw new DOMException("Aborted", "AbortError");
        },
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("returns an empty result only when the collection query succeeds", async () => {
    clearFlexLookupCache();
    const result = await lookupFlexRats(["0x1111111111111111111111111111111111111111"], {
      alchemyKey: "test-key",
      fetch: async () =>
        new Response(JSON.stringify({ ownedNfts: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    expect(result.outcome).toBe("empty");
    expect(result.wallets[0]?.status).toBe("ok");
  });
});
