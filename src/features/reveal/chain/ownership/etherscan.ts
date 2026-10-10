import type { TransferEntry } from "../types";

type EtherscanNftTx = {
  tokenID: string;
  from: string;
  to: string;
  blockNumber: string;
  logIndex?: string;
};

const ETHERSCAN_API = "https://api.etherscan.io/v2/api";

export async function fetchTransferEntriesFromEtherscan(
  owner: string,
  contractAddress: string,
  apiKey: string,
): Promise<TransferEntry[]> {
  const entries: TransferEntry[] = [];
  let page = 1;

  for (;;) {
    const url = new URL(ETHERSCAN_API);
    url.searchParams.set("chainid", "1");
    url.searchParams.set("module", "account");
    url.searchParams.set("action", "tokennfttx");
    url.searchParams.set("contractaddress", contractAddress);
    url.searchParams.set("address", owner);
    url.searchParams.set("page", String(page));
    url.searchParams.set("offset", "1000");
    url.searchParams.set("sort", "asc");
    url.searchParams.set("apikey", apiKey);

    const res = await fetch(url.toString());
    if (!res.ok) {
      throw new Error(`Etherscan HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      status?: string;
      message?: string;
      result?: EtherscanNftTx[] | string;
    };

    if (body.status === "0" && typeof body.result === "string") {
      if (body.result.includes("No transactions found")) {
        break;
      }
      throw new Error(body.result || body.message || "Etherscan error");
    }

    const batch = Array.isArray(body.result) ? body.result : [];
    if (batch.length === 0) break;

    for (const row of batch) {
      const tokenId = Number.parseInt(row.tokenID, 10);
      if (!Number.isFinite(tokenId)) continue;
      entries.push({
        tokenId,
        from: row.from,
        to: row.to,
        blockNumber: Number.parseInt(row.blockNumber, 10) || 0,
        logIndex: Number.parseInt(row.logIndex ?? "0", 10) || 0,
      });
    }

    if (batch.length < 1000) break;
    page += 1;
    if (page > 20) break;
  }

  return entries;
}
