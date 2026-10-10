import { describe, expect, it } from "vitest";
import { LIVE_REVEAL_DISABLED_MESSAGE } from "../lib/revealMode";
import { BW_RATS_CHAIN_ID } from "../chain/config";

describe("real wallet terminal messaging", () => {
  it("states live declassification is disabled", () => {
    expect(LIVE_REVEAL_DISABLED_MESSAGE).toMatch(/not yet enabled/i);
  });
});

describe("network expectations", () => {
  it("targets Ethereum mainnet for holder reads", () => {
    expect(BW_RATS_CHAIN_ID).toBe(1);
  });
});

describe("ownership discovery constraints", () => {
  it("documents that ownerOf alone cannot enumerate holdings", () => {
    const ownerOfOnly = ["ownerOf"];
    const enumeration = ["tokenOfOwnerByIndex", "tokenByIndex"];
    expect(ownerOfOnly).not.toEqual(expect.arrayContaining(enumeration));
  });
});
