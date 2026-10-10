import { LIVE_REVEAL_DISABLED_MESSAGE } from "../lib/revealMode";
import type { RealWalletHoldingsState } from "../chain/types";

type RealWalletPanelProps = {
  shortAddress: string | null;
  isConnected: boolean;
  wrongNetwork: boolean;
  isConnectPending: boolean;
  isSwitchPending: boolean;
  connectError: string | null;
  holdings: RealWalletHoldingsState;
  onConnect: () => void;
  onDisconnect: () => void;
  onSwitchNetwork: () => void;
  onRefreshHoldings: () => void;
};

export default function RealWalletPanel({
  shortAddress,
  isConnected,
  wrongNetwork,
  isConnectPending,
  isSwitchPending,
  connectError,
  holdings,
  onConnect,
  onDisconnect,
  onSwitchNetwork,
  onRefreshHoldings,
}: RealWalletPanelProps) {
  return (
    <div className="rv-real-wallet">
      <p className="rv-real-wallet__banner" role="status">
        {LIVE_REVEAL_DISABLED_MESSAGE}
      </p>

      <div className="rv-wallet">
        {isConnected && shortAddress ? (
          <>
            <p className="rv-wallet__addr">ETHEREUM // {shortAddress}</p>
            <button type="button" className="rv-btn rv-btn--ghost" onClick={onDisconnect}>
              DISCONNECT WALLET
            </button>
          </>
        ) : (
          <button
            type="button"
            className="rv-btn rv-btn--primary"
            disabled={isConnectPending}
            onClick={onConnect}
          >
            {isConnectPending ? "CONNECTING…" : "CONNECT WALLET"}
          </button>
        )}
      </div>

      {connectError ? <p className="rv-real-wallet__error">{connectError}</p> : null}

      {wrongNetwork ? (
        <div className="rv-real-wallet__network" role="alert">
          <p>Switch to Ethereum mainnet to view Blackwater Rats holdings.</p>
          <button
            type="button"
            className="rv-btn rv-btn--primary"
            disabled={isSwitchPending}
            onClick={onSwitchNetwork}
          >
            {isSwitchPending ? "SWITCHING…" : "SWITCH TO MAINNET"}
          </button>
        </div>
      ) : null}

      {isConnected && !wrongNetwork ? (
        <div className="rv-real-wallet__holdings">
          {holdings.status === "loading" ? (
            <p className="rv-hint">Scanning chain records for your wallet…</p>
          ) : null}
          {holdings.status === "error" && holdings.error ? (
            <p className="rv-real-wallet__error" role="alert">
              {holdings.error}
            </p>
          ) : null}
          {holdings.status === "ready" && holdings.tokenIds.length === 0 ? (
            <p className="rv-hint">No Blackwater Rats found for this wallet on mainnet.</p>
          ) : null}
          {holdings.status === "ready" && holdings.tokenIds.length > 0 ? (
            <p className="rv-real-wallet__count">
              {holdings.tokenIds.length} sealed subject
              {holdings.tokenIds.length === 1 ? "" : "s"} linked to this wallet
              {holdings.discoveryMethod !== "none"
                ? ` (via ${holdings.discoveryMethod.replace("_", " ")})`
                : ""}
            </p>
          ) : null}
          {holdings.warning ? (
            <p className="rv-real-wallet__warn">{holdings.warning}</p>
          ) : null}
          {isConnected && !wrongNetwork ? (
            <button
              type="button"
              className="rv-btn rv-btn--ghost rv-btn--compact"
              onClick={onRefreshHoldings}
            >
              REFRESH HOLDINGS
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
