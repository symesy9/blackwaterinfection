import { useCallback, useEffect, useMemo, useState } from "react";
import { MOCK_SUBJECTS } from "../data/mockSubjects";
import {
  clearDemoState,
  DEFAULT_DEMO_STATE,
  isSubjectRevealed,
  loadDemoState,
  mergeRevealedIds,
  saveDemoState,
} from "../lib/demoStorage";
import {
  demoMintProgress,
  isCollectionSoldOut,
  isRevealUnlocked,
  revealStatusLabel,
} from "../lib/milestone";
import type { DemoScenario, MockSubject } from "../types";

export type RevealPhase = "idle" | "animating" | "results";

export function useRevealDemo() {
  const [persisted, setPersisted] = useState(loadDemoState);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [phase, setPhase] = useState<RevealPhase>("idle");
  const [resultIds, setResultIds] = useState<string[]>([]);
  const [inspectId, setInspectId] = useState<string | null>(null);

  useEffect(() => {
    saveDemoState(persisted);
  }, [persisted]);

  useEffect(() => {
    if (persisted.collectionWideRevealed) return;
    if (!isCollectionSoldOut(persisted.scenario)) return;
    setPersisted((prev) => ({
      ...prev,
      collectionWideRevealed: true,
      revealedIds: mergeRevealedIds(
        prev.revealedIds,
        MOCK_SUBJECTS.map((s) => s.id),
      ),
    }));
  }, [persisted.collectionWideRevealed, persisted.scenario]);

  const mintProgress = demoMintProgress(persisted.scenario);
  const revealUnlocked = isRevealUnlocked(persisted.scenario);
  const soldOut = isCollectionSoldOut(persisted.scenario);

  const subjects = MOCK_SUBJECTS;

  const subjectById = useMemo(() => {
    return Object.fromEntries(subjects.map((s) => [s.id, s])) as Record<
      string,
      MockSubject
    >;
  }, [subjects]);

  const connectDemoWallet = useCallback(() => {
    setPersisted((prev) => ({ ...prev, walletConnected: true }));
  }, []);

  const disconnectDemoWallet = useCallback(() => {
    setSelectedIds([]);
    setPhase("idle");
    setResultIds([]);
    setInspectId(null);
    setPersisted((prev) => ({ ...prev, walletConnected: false }));
  }, []);

  const setScenario = useCallback((scenario: DemoScenario) => {
    setSelectedIds([]);
    setPhase("idle");
    setResultIds([]);
    setInspectId(null);
    setPersisted((prev) => ({
      ...prev,
      scenario,
      collectionWideRevealed: scenario === "sellout",
      revealedIds:
        scenario === "sellout"
          ? mergeRevealedIds(
              prev.revealedIds,
              MOCK_SUBJECTS.map((s) => s.id),
            )
          : prev.revealedIds,
    }));
  }, []);

  const resetDemo = useCallback(() => {
    clearDemoState();
    setSelectedIds([]);
    setPhase("idle");
    setResultIds([]);
    setInspectId(null);
    setPersisted({ ...DEFAULT_DEMO_STATE });
  }, []);

  const toggleSelect = useCallback(
    (id: string) => {
      if (!persisted.walletConnected) return;
      if (isSubjectRevealed(id, persisted)) return;
      if (!revealUnlocked) return;

      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      );
    },
    [persisted, revealUnlocked],
  );

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const selectAllSealed = useCallback(() => {
    if (!persisted.walletConnected || !revealUnlocked) return;
    setSelectedIds(
      subjects
        .filter((s) => !isSubjectRevealed(s.id, persisted))
        .map((s) => s.id),
    );
  }, [persisted, revealUnlocked, subjects]);

  const beginDemoReveal = useCallback(() => {
    if (!persisted.walletConnected || !revealUnlocked) return;
    if (selectedIds.length === 0) return;
    const sealedSelected = selectedIds.filter(
      (id) => !isSubjectRevealed(id, persisted),
    );
    if (sealedSelected.length === 0) return;
    setResultIds(sealedSelected);
    setPhase("animating");
  }, [persisted, revealUnlocked, selectedIds]);

  const completeAnimation = useCallback(() => {
    setPersisted((prev) => ({
      ...prev,
      revealedIds: mergeRevealedIds(prev.revealedIds, resultIds),
    }));
    setSelectedIds([]);
    setPhase("results");
    setInspectId(resultIds[0] ?? null);
  }, [resultIds]);

  const skipAnimation = useCallback(() => {
    completeAnimation();
  }, [completeAnimation]);

  const dismissResults = useCallback(() => {
    setPhase("idle");
    setResultIds([]);
  }, []);

  return {
    persisted,
    walletConnected: persisted.walletConnected,
    scenario: persisted.scenario,
    mintProgress,
    revealUnlocked,
    soldOut,
    statusLabel: revealStatusLabel(persisted.scenario),
    subjects,
    subjectById,
    selectedIds,
    phase,
    resultIds,
    inspectId,
    setInspectId,
    isRevealed: (id: string) => isSubjectRevealed(id, persisted),
    connectDemoWallet,
    disconnectDemoWallet,
    setScenario,
    resetDemo,
    toggleSelect,
    clearSelection,
    selectAllSealed,
    beginDemoReveal,
    completeAnimation,
    skipAnimation,
    dismissResults,
  };
}
