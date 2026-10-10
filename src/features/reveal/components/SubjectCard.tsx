import type { MockSubject } from "../types";
import SubjectPreview from "./SubjectPreview";

type SubjectCardProps = {
  subject: MockSubject;
  revealed: boolean;
  selected: boolean;
  selectable: boolean;
  onToggle: () => void;
  onInspect: () => void;
};

export default function SubjectCard({
  subject,
  revealed,
  selected,
  selectable,
  onToggle,
  onInspect,
}: SubjectCardProps) {
  return (
    <article
      className={`rv-card${revealed ? " rv-card--revealed" : " rv-card--sealed"}${selected ? " is-selected" : ""}`}
    >
      <div
        className="rv-card__visual"
        role={revealed ? "button" : undefined}
        tabIndex={revealed ? 0 : undefined}
        onClick={revealed ? onInspect : undefined}
        onKeyDown={
          revealed
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onInspect();
                }
              }
            : undefined
        }
      >
        <SubjectPreview
          variant={subject.previewVariant}
          revealed={revealed}
          sealed={!revealed}
          rarityTier={subject.mockRarityTier}
          practiceImageSrc={subject.practiceImageSrc}
          size="card"
          stamp={revealed ? "DECLASSIFIED" : "CLASSIFIED"}
        />
      </div>
      <div className="rv-card__meta">
        <p className="rv-card__id">DEMO #{subject.tokenId}</p>
        <p className="rv-card__name">{subject.codename}</p>
        <p className="rv-card__faction">{subject.faction}</p>
        {!revealed && selectable ? (
          <button
            type="button"
            className={`rv-btn rv-btn--select${selected ? " is-on" : ""}`}
            onClick={onToggle}
          >
            {selected ? "SELECTED" : "SELECT"}
          </button>
        ) : null}
        {revealed ? (
          <button type="button" className="rv-btn rv-btn--ghost rv-btn--compact" onClick={onInspect}>
            INSPECT
          </button>
        ) : null}
      </div>
    </article>
  );
}
