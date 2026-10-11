import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import {
  REVEAL_ANIMATION_MS,
  REVEAL_COLLECTION,
  REVEAL_PAYOFF_HOLD_MS,
  REVEAL_STAGE_DURATIONS_MS,
  REVEAL_STAGES,
} from "../config/constants";
import { REVEAL_SEALED_ART } from "../data/practiceArt";
import { MOCK_SUBJECTS } from "../data/mockSubjects";
import {
  DEFAULT_DEMO_STATE,
  isSubjectRevealed,
  mergeRevealedIds,
  saveDemoState,
  loadDemoState,
  clearDemoState,
} from "../lib/demoStorage";
import {
  demoMintProgress,
  isRevealUnlocked,
  isCollectionSoldOut,
} from "../lib/milestone";

describe("reveal milestone gating", () => {
  it("locks reveal before 1,111 demo mints", () => {
    expect(demoMintProgress("before_milestone")).toBeLessThan(
      REVEAL_COLLECTION.revealMilestone,
    );
    expect(isRevealUnlocked("before_milestone")).toBe(false);
  });

  it("unlocks at milestone scenario", () => {
    expect(demoMintProgress("milestone")).toBe(
      REVEAL_COLLECTION.revealMilestone,
    );
    expect(isRevealUnlocked("milestone")).toBe(true);
  });

  it("marks sellout at full supply", () => {
    expect(demoMintProgress("sellout")).toBe(REVEAL_COLLECTION.totalSupply);
    expect(isCollectionSoldOut("sellout")).toBe(true);
    expect(isRevealUnlocked("sellout")).toBe(true);
  });
});

describe("reveal demo storage", () => {
  let store: Record<string, string>;

  beforeEach(() => {
    store = {};
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
    });
    clearDemoState();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persists wallet and revealed ids", () => {
    const state = {
      ...DEFAULT_DEMO_STATE,
      walletConnected: true,
      revealedIds: [MOCK_SUBJECTS[0]!.id],
    };
    saveDemoState(state);
    const loaded = loadDemoState();
    expect(loaded.walletConnected).toBe(true);
    expect(loaded.revealedIds).toContain(MOCK_SUBJECTS[0]!.id);
  });

  it("keeps reveal permanent when merging ids", () => {
    const first = mergeRevealedIds([], ["a"]);
    const second = mergeRevealedIds(first, ["b"]);
    expect(second).toEqual(["a", "b"]);
    expect(mergeRevealedIds(second, ["a"])).toEqual(["a", "b"]);
  });

  it("reset clears persisted demo", () => {
    saveDemoState({
      ...DEFAULT_DEMO_STATE,
      walletConnected: true,
      revealedIds: ["x"],
    });
    clearDemoState();
    expect(loadDemoState()).toEqual(DEFAULT_DEMO_STATE);
  });

  it("sellout flag reveals all subjects in demo UI logic", () => {
    const state = {
      ...DEFAULT_DEMO_STATE,
      collectionWideRevealed: true,
      revealedIds: [],
    };
    expect(isSubjectRevealed(MOCK_SUBJECTS[0]!.id, state)).toBe(true);
  });
});

describe("reveal demo safety", () => {
  it("does not import web3 or supabase in reveal feature lib", async () => {
    const milestone = await import("../lib/milestone");
    const storage = await import("../lib/demoStorage");
    expect(milestone).toBeDefined();
    expect(storage).toBeDefined();
    const src = JSON.stringify({ milestone, storage });
    expect(src).not.toContain("supabase");
    expect(src).not.toContain("ethers");
    expect(src).not.toContain("wagmi");
  });

  it("uses demo-prefixed mock subject ids", () => {
    for (const s of MOCK_SUBJECTS) {
      expect(s.id.startsWith("demo-subject-")).toBe(true);
    }
  });

  it("assigns demo-only mock rarity tiers", () => {
    const tiers = new Set(MOCK_SUBJECTS.map((s) => s.mockRarityTier));
    expect(tiers.has("standard")).toBe(true);
    expect(tiers.has("rare")).toBe(true);
    expect(tiers.has("unique")).toBe(true);
  });

  it("maps each demo subject to local practice artwork", () => {
    expect(MOCK_SUBJECTS.length).toBeGreaterThanOrEqual(6);
    for (const s of MOCK_SUBJECTS) {
      expect(s.practiceImageSrc).toMatch(/^\/assets\/reveal\/practice\/subject-\d+\.jpg$/);
    }
  });

  it("uses supplied sealed placeholder art path", () => {
    expect(REVEAL_SEALED_ART).toBe("/assets/reveal/bw-unrevealed.png");
  });

  it("defines five declassification terminal stages", () => {
    expect(REVEAL_STAGES).toHaveLength(5);
    expect(REVEAL_STAGES[0]).toBe("SUBJECT LOCATED");
    expect(REVEAL_STAGES[4]).toBe("SUBJECT REVEALED");
    expect(REVEAL_STAGE_DURATIONS_MS).toHaveLength(REVEAL_STAGES.length);
    expect(REVEAL_ANIMATION_MS).toBe(
      REVEAL_STAGE_DURATIONS_MS.reduce((total, ms) => total + ms, 0),
    );
    expect(REVEAL_ANIMATION_MS + REVEAL_PAYOFF_HOLD_MS).toBeGreaterThan(10_000);
  });
});

describe("reveal batch lead subject", () => {
  it("prefers highest mock rarity for cinematic finale", async () => {
    const { leadSubjectForBatch } = await import("../lib/rarity");
    const subjects = [
      MOCK_SUBJECTS[0]!,
      MOCK_SUBJECTS[3]!,
      MOCK_SUBJECTS[5]!,
    ];
    const lead = leadSubjectForBatch(subjects);
    expect(lead?.mockRarityTier).toBe("unique");
  });
});

describe("reveal route registration", () => {
  it("registers /reveal in App without PRIMARY_NAV exposure", async () => {
    const { readFileSync } = await import("node:fs");
    const { join, dirname } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    const nav = readFileSync(join(root, "src/lib/navigation.ts"), "utf8");
    expect(app).toContain('path="/reveal"');
    expect(nav).not.toContain("/reveal");
  });
});
