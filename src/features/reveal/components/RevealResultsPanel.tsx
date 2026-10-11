import { useEffect } from "react";
import { mockRarityLabel } from "../lib/rarity";
import type { MockSubject } from "../types";
import SubjectPreview from "./SubjectPreview";

type RevealResultsPanelProps = {
  subjects: MockSubject[];
  inspectId: string | null;
  onInspect: (id: string) => void;
  onClose: () => void;
};

export default function RevealResultsPanel({
  subjects,
  inspectId,
  onInspect,
  onClose,
}: RevealResultsPanelProps) {
  const active = subjects.find((s) => s.id === inspectId) ?? subjects[0];

  useEffect(() => {
    document.body.classList.add("rv-dossier-open");
    return () => document.body.classList.remove("rv-dossier-open");
  }, []);

  return (
    <div className="rv-dossier" role="dialog" aria-modal="true" aria-labelledby="rv-dossier-title">
      <div className="rv-dossier__backdrop" aria-hidden="true" />
      <div className="rv-dossier__panel">
        <header className="rv-dossier__head">
          <div>
            <h2 id="rv-dossier-title" className="rv-dossier__title">
              DECLASSIFICATION RESULTS
            </h2>
            <p className="rv-dossier__note">
              {subjects.length} practice record{subjects.length === 1 ? "" : "s"} — demo
              artwork only, not on-chain metadata.
            </p>
          </div>
          <button type="button" className="rv-btn rv-btn--ghost" onClick={onClose}>
            CLOSE
          </button>
        </header>

        {subjects.length > 1 ? (
          <div className="rv-dossier__batch rv-dossier__batch--top">
            <ul className="rv-dossier__tabs">
              {subjects.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`rv-dossier__tab${active?.id === s.id ? " is-active" : ""}${s.mockRarityTier !== "standard" ? ` rv-dossier__tab--${s.mockRarityTier}` : ""}`}
                    onClick={() => onInspect(s.id)}
                  >
                    #{s.tokenId}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="rv-dossier__body">
          {active ? (
            <div className="rv-dossier__hero" key={active.id}>
              <SubjectPreview
                variant={active.previewVariant}
                revealed
                rarityTier={active.mockRarityTier}
                practiceImageSrc={active.practiceImageSrc}
                size="hero"
                stamp="DECLASSIFIED"
                revealEntrance
              />
              <div className="rv-dossier__hero-copy">
                <p className="rv-dossier__token">DEMO #{active.tokenId}</p>
                <p className="rv-dossier__name">{active.revealedLabel}</p>
                <p
                  className={`rv-dossier__tier rv-dossier__tier--${active.mockRarityTier}`}
                >
                  {mockRarityLabel(active.mockRarityTier)}
                </p>
                <dl className="rv-results__traits rv-results__traits--compact">
                  {active.mockTraits.map((t) => (
                    <div key={t.label}>
                      <dt>{t.label}</dt>
                      <dd>{t.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
