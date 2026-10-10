/** Display-only — demo prototype does not call the chain. */
export const REVEAL_COLLECTION = {
  name: "Blackwater Rats",
  contractAddress: "0xB394A57c86317D7678B3f92154edc62648C750a0",
  totalSupply: 4444,
  revealMilestone: 1111,
  openseaUrl: "https://opensea.io/collection/blackwater-rats/overview",
} as const;

export const REVEAL_DEMO_STORAGE_KEY = "bw-reveal-demo-v1";

/** Total terminal declassification sequence (~5–7s). */
export const REVEAL_ANIMATION_MS = 6600;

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
