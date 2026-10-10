import type { LiveSupplySnapshot } from "../chain/types";
import { isRevealMilestoneReached } from "../chain/supply";

type LiveSupplyStatsProps = {
  snapshot: LiveSupplySnapshot;
  onRefresh?: () => void;
};

export default function LiveSupplyStats({ snapshot, onRefresh }: LiveSupplyStatsProps) {
  const milestoneReached = isRevealMilestoneReached(snapshot);

  return (
    <div className="rv-terminal-stats rv-terminal-stats--live">
      <div className="rv-terminal-stats__row">
        <span>CHAIN MINTED</span>
        <strong>
          {snapshot.minted === null ? "—" : snapshot.minted.toLocaleString()}
        </strong>
      </div>
      <div className="rv-terminal-stats__row">
        <span>REVEAL MILESTONE</span>
        <strong>{snapshot.milestone.toLocaleString()}</strong>
      </div>
      <div className="rv-terminal-stats__row">
        <span>COLLECTION CAP</span>
        <strong>{snapshot.maxSupply.toLocaleString()}</strong>
      </div>
      <div className="rv-terminal-stats__row">
        <span>MINT PROGRESS</span>
        <strong>
          {snapshot.progressPct === null ? "—" : `${snapshot.progressPct}%`}
        </strong>
      </div>
      <div className="rv-terminal-stats__row rv-terminal-stats__row--wide">
        <span>CHAIN STATUS</span>
        <strong>
          {snapshot.error
            ? "RPC UNAVAILABLE"
            : milestoneReached
              ? "MILESTONE REACHED (ON-CHAIN)"
              : "BELOW MILESTONE (ON-CHAIN)"}
        </strong>
      </div>
      {snapshot.error ? (
        <p className="rv-real-wallet__error">{snapshot.error}</p>
      ) : null}
      {onRefresh ? (
        <button type="button" className="rv-btn rv-btn--ghost rv-btn--compact" onClick={onRefresh}>
          REFRESH CHAIN SUPPLY
        </button>
      ) : null}
    </div>
  );
}
