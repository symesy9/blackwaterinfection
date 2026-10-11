import { BW_RATS_COLLECTION_NAME } from "../chain/config";
import SubjectPreview from "./SubjectPreview";

type LiveSubjectRecordProps = {
  tokenId: number | null;
  walletLabel: string | null;
};

export default function LiveSubjectRecord({ tokenId, walletLabel }: LiveSubjectRecordProps) {
  return (
    <div className="rv-chamber rv-chamber--live" aria-labelledby="rv-live-record-title">
      <div className="rv-chamber__frame">
        <div className="rv-chamber__terminal-bar" aria-hidden="true">
          <span className="rv-chamber__status-dot" />
          HOLDER RECORD // ON-CHAIN
        </div>

        <div className="rv-chamber__viewport">
          <div className="rv-chamber__subject">
            <SubjectPreview
              variant="alpha"
              sealed
              size="chamber"
              stamp="CLASSIFIED"
              signalStatic
            />
          </div>
        </div>

        <div className="rv-chamber__hud">
          <p id="rv-live-record-title" className="rv-chamber__label">
            {BW_RATS_COLLECTION_NAME.toUpperCase()} — SEALED ON-CHAIN
          </p>
          {tokenId !== null ? (
            <p className="rv-chamber__token">
              <span className="rv-chamber__token-hash">#</span>
              {tokenId}
            </p>
          ) : (
            <p className="rv-chamber__codename">SELECT A SUBJECT BELOW</p>
          )}
          {walletLabel ? (
            <p className="rv-chamber__codename">WALLET {walletLabel}</p>
          ) : null}
          <p className="rv-chamber__warning">METADATA WITHHELD — READ-ONLY TERMINAL</p>
        </div>
      </div>
    </div>
  );
}
