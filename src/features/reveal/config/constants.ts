/** Display-only — demo prototype does not call the chain. */
export const REVEAL_COLLECTION = {
  name: "Blackwater Rats",
  contractAddress: "0xB394A57c86317D7678B3f92154edc62648C750a0",
  totalSupply: 4444,
  revealMilestone: 1111,
  openseaUrl: "https://opensea.io/collection/blackwater-rats/overview",
} as const;

export const REVEAL_DEMO_STORAGE_KEY = "bw-reveal-demo-v1";

/**
 * Per-stage timing. Early stages stay brisk; the override and payoff run longer
 * so the reveal has time to land.
 */
export const REVEAL_STAGE_DURATIONS_MS = [1500, 1600, 1800, 2300, 2700] as const;

/** Total terminal declassification sequence before the payoff hold. */
export const REVEAL_ANIMATION_MS = REVEAL_STAGE_DURATIONS_MS.reduce(
  (total, ms) => total + ms,
  0,
);

/** Linger on the revealed portrait before the dossier opens. */
export const REVEAL_PAYOFF_HOLD_MS = 1100;

export const REVEAL_STAGES = [
  "SUBJECT LOCATED",
  "IDENTITY VERIFICATION",
  "DECLASSIFICATION",
  "SECURITY OVERRIDE",
  "SUBJECT REVEALED",
] as const;

/** Stage index when revealed practice art replaces sealed placeholder. */
export const REVEAL_PAYOFF_STAGE_INDEX = 4;

/** Stage index for brief warning-red pulse (before payoff). */
export const REVEAL_OVERRIDE_STAGE_INDEX = 3;
