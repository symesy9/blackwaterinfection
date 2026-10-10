import { REVEAL_COLLECTION } from "../config/constants";
import type { DemoScenario } from "../types";

export function demoMintProgress(scenario: DemoScenario): number {
  switch (scenario) {
    case "before_milestone":
      return 842;
    case "milestone":
      return REVEAL_COLLECTION.revealMilestone;
    case "sellout":
      return REVEAL_COLLECTION.totalSupply;
  }
}

export function isRevealUnlocked(scenario: DemoScenario): boolean {
  return demoMintProgress(scenario) >= REVEAL_COLLECTION.revealMilestone;
}

export function isCollectionSoldOut(scenario: DemoScenario): boolean {
  return scenario === "sellout";
}

export function revealStatusLabel(scenario: DemoScenario): string {
  if (isCollectionSoldOut(scenario)) {
    return "COLLECTION SOLD OUT — FINAL DECLASSIFICATION ACTIVE (DEMO)";
  }
  if (isRevealUnlocked(scenario)) {
    return "MILESTONE REACHED — HOLDER REVEAL ENABLED (DEMO)";
  }
  return "MILESTONE LOCKED — AWAITING 1,111 MINTS (DEMO)";
}
