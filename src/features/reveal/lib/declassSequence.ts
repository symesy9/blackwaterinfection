/** Terminal copy per declassification stage (demo simulation only). */
export const DECLASS_STAGE_LINES: readonly (readonly string[])[] = [
  [
    ">> SIGNAL LOCK",
    "SUBJECT RECORD FOUND",
    "CLASSIFICATION: RESTRICTED",
  ],
  [
    "OWNERSHIP CONFIRMED",
    "CLEARANCE: GRANTED",
    "SEAL INTEGRITY: HOLDING",
  ],
  [
    "BREACH SEQUENCE ARMED",
    "ENCRYPTION FAILING",
    "DECRYPT — DO NOT LOOK AWAY",
  ],
  [
    "!! WARNING // RESTRICTED DATA",
    "SECURITY OVERRIDE AUTHORISED",
    "IDENTITY SEAL CRACKING",
  ],
  ["DECLASSIFICATION COMPLETE", "SUBJECT IDENTIFIED", "FILE STATUS: OPEN"],
] as const;

export function payoffLinesForTier(
  tier: "standard" | "rare" | "unique",
): readonly string[] {
  if (tier === "unique") {
    return [
      "DECLASSIFICATION COMPLETE",
      "!! UNIQUE SUBJECT IDENTIFIED",
      "CONTAINMENT PRIORITY: CRITICAL",
    ];
  }
  if (tier === "rare") {
    return [
      "DECLASSIFICATION COMPLETE",
      "RARE SUBJECT IDENTIFIED",
      "FILE STATUS: OPEN",
    ];
  }
  return DECLASS_STAGE_LINES[4] ?? [];
}
