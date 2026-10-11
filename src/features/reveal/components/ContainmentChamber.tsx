import type { MockSubject } from "../types";
import SubjectPreview from "./SubjectPreview";

type ContainmentChamberProps = {
  focusSubject: MockSubject | null;
  selectedSubjects: MockSubject[];
  queueCount: number;
  revealed: boolean;
};

export default function ContainmentChamber({
  focusSubject,
  selectedSubjects,
  queueCount,
  revealed,
}: ContainmentChamberProps) {
  const display = focusSubject ?? selectedSubjects[0] ?? null;

  return (
    <div className="rv-chamber" aria-labelledby="rv-chamber-title">
      <div className="rv-chamber__frame">
        <div className="rv-chamber__terminal-bar" aria-hidden="true">
          <span className="rv-chamber__status-dot" />
          LAB TERMINAL // RECORD VIEW
        </div>

        <div className="rv-chamber__viewport">
          {display ? (
            <div className="rv-chamber__subject">
              {revealed ? (
                <SubjectPreview
                  variant={display.previewVariant}
                  revealed
                  rarityTier={display.mockRarityTier}
                  practiceImageSrc={display.practiceImageSrc}
                  size="chamber"
                  stamp="DECLASSIFIED"
                />
              ) : (
                <SubjectPreview
                  variant={display.previewVariant}
                  sealed
                  size="chamber"
                  stamp="CLASSIFIED"
                  signalStatic
                />
              )}
            </div>
          ) : (
            <div className="rv-chamber__subject rv-chamber__subject--idle">
              <SubjectPreview
                variant="alpha"
                sealed
                size="chamber"
                stamp="CLASSIFIED"
                signalStatic
              />
            </div>
          )}
        </div>

        <div className="rv-chamber__hud">
          <p id="rv-chamber-title" className="rv-chamber__label">
            RESTRICTED SUBJECT FILE — DEMO
          </p>
          {display ? (
            <>
              <p className="rv-chamber__token">
                <span className="rv-chamber__token-hash">#</span>
                {display.tokenId}
              </p>
              <p className="rv-chamber__codename">{display.codename}</p>
            </>
          ) : (
            <p className="rv-chamber__codename">AWAITING SUBJECT SELECTION</p>
          )}
          {queueCount > 1 ? (
            <p className="rv-chamber__queue">
              DECLASS QUEUE: {queueCount} SUBJECT RECORDS
            </p>
          ) : null}
          {!revealed ? (
            <p className="rv-chamber__warning">
              {display
                ? "ENCRYPTED — AUTHORISATION REQUIRED"
                : "RESTRICTED FEED — INTERFERENCE ACTIVE"}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
