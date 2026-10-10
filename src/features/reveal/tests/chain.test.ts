import { describe, expect, it } from "vitest";
import { applyTransferEntries } from "../chain/ownership/applyTransfers";
import {
  buildSupplySnapshot,
  isRevealMilestoneReached,
} from "../chain/supply";
import { isLiveRevealActionAllowed } from "../lib/revealMode";

describe("applyTransferEntries", () => {
  const owner = "0xabc0000000000000000000000000000000000001";

  it("replays mint and transfer out", () => {
    const entries = [
      {
        tokenId: 7,
        from: "0x0000000000000000000000000000000000000000",
        to: owner,
        blockNumber: 100,
        logIndex: 0,
      },
      {
        tokenId: 9,
        from: "0x0000000000000000000000000000000000000000",
        to: owner,
        blockNumber: 101,
        logIndex: 0,
      },
      {
        tokenId: 7,
        from: owner,
        to: "0xdef0000000000000000000000000000000000002",
        blockNumber: 102,
        logIndex: 0,
      },
    ];

    expect(applyTransferEntries(owner, entries)).toEqual([9]);
  });

  it("returns empty for wallet with no inbound transfers", () => {
    expect(applyTransferEntries(owner, [])).toEqual([]);
  });
});

describe("live supply snapshot", () => {
  it("computes progress percentage from chain minted count", () => {
    const snap = buildSupplySnapshot(527);
    expect(snap.minted).toBe(527);
    expect(snap.progressPct).toBeCloseTo(11.9, 1);
  });

  it("detects milestone reached on-chain", () => {
    expect(isRevealMilestoneReached(buildSupplySnapshot(1111))).toBe(true);
    expect(isRevealMilestoneReached(buildSupplySnapshot(1110))).toBe(false);
  });

  it("does not fabricate supply when RPC fails", () => {
    const snap = buildSupplySnapshot(null, "timeout");
    expect(snap.minted).toBeNull();
    expect(snap.progressPct).toBeNull();
    expect(snap.error).toBe("timeout");
  });
});

describe("demo vs real reveal guard", () => {
  it("allows declassification actions only in demo mode", () => {
    expect(isLiveRevealActionAllowed("demo")).toBe(true);
    expect(isLiveRevealActionAllowed("real")).toBe(false);
  });
});
