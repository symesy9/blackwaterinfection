import { REVEAL_DEMO_STORAGE_KEY } from "../config/constants";
import type { PersistedRevealDemo } from "../types";

export const DEFAULT_DEMO_STATE: PersistedRevealDemo = {
  version: 1,
  walletConnected: false,
  scenario: "before_milestone",
  revealedIds: [],
  collectionWideRevealed: false,
};

export function loadDemoState(): PersistedRevealDemo {
  if (typeof localStorage === "undefined") {
    return { ...DEFAULT_DEMO_STATE };
  }
  try {
    const raw = localStorage.getItem(REVEAL_DEMO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEMO_STATE };
    const parsed = JSON.parse(raw) as PersistedRevealDemo;
    if (parsed.version !== 1) return { ...DEFAULT_DEMO_STATE };
    return {
      version: 1,
      walletConnected: Boolean(parsed.walletConnected),
      scenario: parsed.scenario ?? "before_milestone",
      revealedIds: Array.isArray(parsed.revealedIds) ? [...parsed.revealedIds] : [],
      collectionWideRevealed: Boolean(parsed.collectionWideRevealed),
    };
  } catch {
    return { ...DEFAULT_DEMO_STATE };
  }
}

export function saveDemoState(state: PersistedRevealDemo): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(REVEAL_DEMO_STORAGE_KEY, JSON.stringify(state));
}

export function clearDemoState(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(REVEAL_DEMO_STORAGE_KEY);
}

/** Demo reveals are permanent — ids only accumulate. */
export function mergeRevealedIds(
  current: string[],
  newlyRevealed: string[],
): string[] {
  const set = new Set(current);
  for (const id of newlyRevealed) {
    set.add(id);
  }
  return [...set];
}

export function isSubjectRevealed(
  subjectId: string,
  state: PersistedRevealDemo,
): boolean {
  if (state.collectionWideRevealed) return true;
  return state.revealedIds.includes(subjectId);
}
