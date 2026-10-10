import { BW_RATS_COLLECTION_NAME } from "../chain/config";
import SubjectPreview from "./SubjectPreview";

type OwnedSubjectCardProps = {
  tokenId: number;
  selected: boolean;
  onSelect: () => void;
};

export default function OwnedSubjectCard({
  tokenId,
  selected,
  onSelect,
}: OwnedSubjectCardProps) {
  return (
    <article className={`rv-card rv-card--live${selected ? " is-selected" : ""}`}>
      <button
        type="button"
        className="rv-card__visual rv-card__visual--button"
        onClick={onSelect}
      >
        <SubjectPreview variant="alpha" sealed size="card" stamp="CLASSIFIED" />
      </button>
      <div className="rv-card__meta">
        <p className="rv-card__id">#{tokenId}</p>
        <p className="rv-card__name">{BW_RATS_COLLECTION_NAME}</p>
        <p className="rv-card__faction">SEALED — LIVE CHAIN RECORD</p>
      </div>
    </article>
  );
}
