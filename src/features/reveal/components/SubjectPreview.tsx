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
  /** CRT/static interference over sealed art only (chamber idle / pre-reveal). */
  signalStatic?: boolean;
  /** Pop-in animation when revealed art is shown (dossier / payoff). */
  revealEntrance?: boolean;
};

export default function SubjectPreview({
  variant,
  revealed = false,
  sealed = false,
  rarityTier = "standard",
  size = "card",
  stamp,
  practiceImageSrc,
  signalStatic = false,
  revealEntrance = false,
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
        showRevealedArt && revealEntrance ? "has-reveal-entrance" : "",
        showSealedArt ? "has-sealed-art" : "",
        showSealedArt && signalStatic ? "has-signal-static" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {showSealedArt ? (
        <div
          className={`rv-preview__sealed-frame${signalStatic ? " has-signal-static" : ""}`}
        >
          <img
            className="rv-preview__art rv-preview__art--sealed"
            src={REVEAL_SEALED_ART}
            alt=""
            width={REVEAL_SEALED_ART_SIZE.width}
            height={REVEAL_SEALED_ART_SIZE.height}
            decoding="async"
            draggable={false}
          />
          {signalStatic ? (
            <>
              <div className="rv-preview__static-noise" aria-hidden="true" />
              <div className="rv-preview__static-scan" aria-hidden="true" />
              <div className="rv-preview__static-beam" aria-hidden="true" />
              <div className="rv-preview__static-burst" aria-hidden="true" />
            </>
          ) : null}
        </div>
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
