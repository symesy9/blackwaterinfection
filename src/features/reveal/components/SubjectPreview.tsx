import {
  REVEAL_SEALED_ART,
  REVEAL_SEALED_ART_SIZE,
  REVEAL_PRACTICE_ART_SIZE,
} from "../data/practiceArt";
import type { MockRarityTier } from "../types";

type SubjectPreviewProps = {
  variant: string;
  revealed?: boolean;
  sealed?: boolean;
  rarityTier?: MockRarityTier;
  size?: "card" | "chamber" | "hero";
  stamp?: string;
  /** Demo practice portrait — only rendered when revealed. */
  practiceImageSrc?: string;
};

export default function SubjectPreview({
  variant,
  revealed = false,
  sealed = false,
  rarityTier = "standard",
  size = "card",
  stamp,
  practiceImageSrc,
}: SubjectPreviewProps) {
  const showRevealedArt = revealed && practiceImageSrc;
  const showSealedArt = sealed && !revealed;

  return (
    <div
      className={[
        "rv-preview",
        `rv-preview--${variant}`,
        `rv-preview--${size}`,
        revealed ? "is-revealed" : "",
        sealed ? "is-sealed" : "",
        revealed ? `rv-preview--tier-${rarityTier}` : "",
        showRevealedArt ? "has-practice-art" : "",
        showSealedArt ? "has-sealed-art" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {showSealedArt ? (
        <img
          className="rv-preview__art rv-preview__art--sealed"
          src={REVEAL_SEALED_ART}
          alt=""
          width={REVEAL_SEALED_ART_SIZE.width}
          height={REVEAL_SEALED_ART_SIZE.height}
          decoding="async"
          draggable={false}
        />
      ) : null}
      {showRevealedArt ? (
        <img
          className="rv-preview__art rv-preview__art--revealed"
          src={practiceImageSrc}
          alt=""
          width={REVEAL_PRACTICE_ART_SIZE.width}
          height={REVEAL_PRACTICE_ART_SIZE.height}
          decoding="async"
          draggable={false}
        />
      ) : null}
      {stamp ? <span className="rv-preview__stamp">{stamp}</span> : null}
    </div>
  );
}
