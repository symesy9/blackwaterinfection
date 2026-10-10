export type TransferEntry = {
  tokenId: number;
  from: string;
  to: string;
  blockNumber: number;
  logIndex: number;
};

export type OwnedTokenDiscoveryResult = {
  tokenIds: number[];
  method: "etherscan" | "alchemy" | "transfer_logs" | "none";
  warning?: string;
};

export type LiveSupplySnapshot = {
  minted: number | null;
  milestone: number;
  maxSupply: number;
  progressPct: number | null;
  error?: string;
};

export type RealWalletHoldingsState = {
  status: "idle" | "loading" | "ready" | "error";
  tokenIds: number[];
  error: string | null;
  discoveryMethod: OwnedTokenDiscoveryResult["method"];
  warning: string | null;
};
