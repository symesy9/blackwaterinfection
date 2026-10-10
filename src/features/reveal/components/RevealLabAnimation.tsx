import { useEffect, useMemo, useState } from "react";
import {
  REVEAL_ANIMATION_MS,
  REVEAL_OVERRIDE_STAGE_INDEX,
  REVEAL_PAYOFF_STAGE_INDEX,
  REVEAL_STAGES,
} from "../config/constants";
import { REVEAL_SEALED_ART, REVEAL_SEALED_ART_SIZE } from "../data/practiceArt";
import {
  playAlarmSound,
  playAuthorisationSound,
  playMechanicalSound,
  playRevealImpactSound,
} from "../lib/demoSound";
import { DECLASS_STAGE_LINES } from "../lib/declassSequence";
import type { MockSubject } from "../types";
import DeclassTypewriterLine from "./DeclassTypewriterLine";
import SubjectPreview from "./SubjectPreview";

type RevealLabAnimationProps = {
  subjectCount: number;
  batchSubjects: MockSubject[];
  leadSubject: MockSubject;
  soundEnabled: boolean;
  onComplete: () => void;
  onSkip: () => void;
};

export default function RevealLabAnimation({
  subjectCount,
  batchSubjects,
  leadSubject,
  soundEnabled,
  onComplete,
  onSkip,
}: RevealLabAnimationProps) {
  const [stageIndex, setStageIndex] = useState(0);
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stageMs = REVEAL_ANIMATION_MS / REVEAL_STAGES.length;
  const showRevealedArt = stageIndex >= REVEAL_PAYOFF_STAGE_INDEX;
  const scanActive =
    stageIndex === 1 || stageIndex === 2 || stageIndex === REVEAL_OVERRIDE_STAGE_INDEX;
  const warningPhase = stageIndex === REVEAL_OVERRIDE_STAGE_INDEX;
  const clearPhase = stageIndex >= REVEAL_PAYOFF_STAGE_INDEX;
  const showProgress = stageIndex === 2 || stageIndex === REVEAL_OVERRIDE_STAGE_INDEX;

  const progressPct = useMemo(() => {
    if (stageIndex < 2) return 0;
    if (stageIndex === 2) return 58;
    if (stageIndex === REVEAL_OVERRIDE_STAGE_INDEX) return 92;
    return 100;
  }, [stageIndex]);

  const stageLines = DECLASS_STAGE_LINES[stageIndex] ?? [];

  useEffect(() => {
    if (reducedMotion) {
      onComplete();
      return;
    }

    const timers: number[] = [];

    const sfxForStage = (index: number) => {
      if (!soundEnabled) return;
      if (index === 0) playAuthorisationSound();
      if (index === 1) playAuthorisationSound();
      if (index === 2) playMechanicalSound();
      if (index === REVEAL_OVERRIDE_STAGE_INDEX) playAlarmSound();
      if (index === REVEAL_PAYOFF_STAGE_INDEX) {
        playRevealImpactSound(leadSubject.mockRarityTier);
      }
    };

    sfxForStage(0);

    for (let i = 1; i < REVEAL_STAGES.length; i++) {
      timers.push(
        window.setTimeout(() => {
          setStageIndex(i);
          sfxForStage(i);
        }, stageMs * i),
      );
    }

    timers.push(window.setTimeout(onComplete, REVEAL_ANIMATION_MS + 450));

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [leadSubject.mockRarityTier, onComplete, reducedMotion, soundEnabled, stageMs]);

  if (reducedMotion) {
    return null;
  }

  return (
    <div
      className={[
        "rv-declass",
        warningPhase ? "rv-declass--warning" : "",
        clearPhase ? "rv-declass--clear" : "",
        warningPhase ? "rv-declass--glitch" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rv-declass-title"
    >
      <div className="rv-declass__noise" aria-hidden="true" />
      <div className="rv-declass__scanlines" aria-hidden="true" />
      {warningPhase ? <div className="rv-declass__warn-flash" aria-hidden="true" /> : null}

      <div className="rv-declass__panel">
        <header className="rv-declass__head">
          <p className="rv-declass__badge">
            DEMO SIMULATION — NOT REAL WALLET VERIFICATION
          </p>
          <h2 id="rv-declass-title" className="rv-declass__title">
            BLACKWATER // DECLASSIFICATION TERMINAL
          </h2>
          <p className="rv-declass__subject-id">
            SUBJECT <strong>#{leadSubject.tokenId}</strong>
          </p>
          {subjectCount > 1 ? (
            <p className="rv-declass__batch">
              Processing {subjectCount} records — one terminal sequence, classified
              results to follow.
            </p>
          ) : null}
        </header>

        <div className="rv-declass__body">
          <div className="rv-declass__art-wrap">
            <div
              className={`rv-declass__art${scanActive ? " is-scanning" : ""}${showRevealedArt ? " is-revealed" : ""}`}
            >
              {!showRevealedArt ? (
                <img
                  className="rv-declass__sealed-img"
                  src={REVEAL_SEALED_ART}
                  alt=""
                  width={REVEAL_SEALED_ART_SIZE.width}
                  height={REVEAL_SEALED_ART_SIZE.height}
                  decoding="async"
                  draggable={false}
                />
              ) : (
                <SubjectPreview
                  variant={leadSubject.previewVariant}
                  revealed
                  rarityTier={leadSubject.mockRarityTier}
                  practiceImageSrc={leadSubject.practiceImageSrc}
                  size="hero"
                />
              )}
              {scanActive ? <div className="rv-declass__scan-beam" aria-hidden="true" /> : null}
              <span
                className={`rv-declass__stamp${showRevealedArt ? " is-declassified" : ""}`}
              >
                {showRevealedArt ? "DECLASSIFIED" : "CLASSIFIED"}
              </span>
            </div>
          </div>

          <div className="rv-declass__console">
            <p className="rv-declass__stage-label">{REVEAL_STAGES[stageIndex]}</p>

            <div className="rv-declass__lines">
              {stageLines.map((line, lineIndex) => (
                <DeclassTypewriterLine
                  key={`${stageIndex}-${line}`}
                  text={line}
                  active={stageIndex >= 0}
                  delayMs={lineIndex * 320}
                  charMs={22}
                  showCursor={lineIndex === stageLines.length - 1}
                />
              ))}
            </div>

            {showProgress ? (
              <div className="rv-declass__progress" aria-hidden="true">
                <div
                  className="rv-declass__progress-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            ) : null}

            <ol className="rv-declass__stages">
              {REVEAL_STAGES.map((label, index) => (
                <li
                  key={label}
                  className={`rv-declass__stage${index <= stageIndex ? " is-done" : ""}${index === stageIndex ? " is-current" : ""}`}
                >
                  {label}
                </li>
              ))}
            </ol>

            {subjectCount > 1 && stageIndex >= 2 ? (
              <ul className="rv-declass__batch-list">
                {batchSubjects.map((s) => (
                  <li key={s.id}>#{s.tokenId} — decrypt queued</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        <button type="button" className="rv-btn rv-btn--ghost rv-declass__skip" onClick={onSkip}>
          SKIP SEQUENCE
        </button>
      </div>
    </div>
  );
}
