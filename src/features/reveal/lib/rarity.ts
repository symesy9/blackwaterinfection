import type { MockRarityTier, MockSubject } from "../types";

const TIER_RANK: Record<MockRarityTier, number> = {
  standard: 1,
  rare: 2,
  unique: 3,
};

/** Pick the most dramatic subject in a batch for the cinematic finale. */
export function leadSubjectForBatch(subjects: MockSubject[]): MockSubject | null {
  if (subjects.length === 0) return null;
  return subjects.reduce((best, cur) =>
    TIER_RANK[cur.mockRarityTier] > TIER_RANK[best.mockRarityTier] ? cur : best,
  );
}

export function mockRarityLabel(tier: MockRarityTier): string {
  switch (tier) {
    case "unique":
      return "UNIQUE SUBJECT (DEMO)";
    case "rare":
      return "ELEVATED SIGNAL (DEMO)";
    default:
      return "STANDARD CONTAINMENT (DEMO)";
  }
}
