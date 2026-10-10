export type RevealPageMode = "demo" | "real";

export const LIVE_REVEAL_DISABLED_MESSAGE =
  "Live declassification is not yet enabled. This terminal is read-only.";

export function isLiveRevealActionAllowed(mode: RevealPageMode): boolean {
  return mode === "demo";
}
