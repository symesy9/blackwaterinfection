export type DemoScenario = "before_milestone" | "milestone" | "sellout";

/** Demo-only presentation tier — not production rarity. */
export type MockRarityTier = "standard" | "rare" | "unique";

export type MockTrait = {
  label: string;
  value: string;
};

export type MockSubject = {
  id: string;
  tokenId: number;
  codename: string;
  faction: string;
  sealedLabel: string;
  revealedLabel: string;
  /** Shown only after reveal in dossier — never as pre-reveal promise. */
  mockRarityTier: MockRarityTier;
  /** CSS fallback modifier when practice art is unavailable. */
  previewVariant:
    | "alpha"
    | "beta"
    | "gamma"
    | "delta"
    | "epsilon"
    | "zeta"
    | "eta"
    | "theta"
    | "iota";
  /** Demo practice portrait — shown only after reveal (not production metadata). */
  practiceImageSrc: string;
  mockTraits: MockTrait[];
};

export type PersistedRevealDemo = {
  version: 1;
  walletConnected: boolean;
  scenario: DemoScenario;
  revealedIds: string[];
  /** After sellout simulation, unrevealed subjects show as mass-declassified. */
  collectionWideRevealed: boolean;
};
