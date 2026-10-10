import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { BW_RATS_CHAIN_ID } from "../chain/config";
import { getRevealPublicClient } from "../chain/publicClient";
import { discoverOwnedTokenIds, verifyOwnedTokenIds } from "../chain/ownership";
import type { RealWalletHoldingsState } from "../chain/types";
import { shortenWalletAddress } from "../../whitelist/lib/wallet";

const idleHoldings: RealWalletHoldingsState = {
  status: "idle",
  tokenIds: [],
  error: null,
  discoveryMethod: "none",
  warning: null,
};

export function useRevealRealWallet(active: boolean) {
  const { address, chainId, isConnected, status } = useAccount();
  const { connect, connectors, isPending: isConnectPending, error: connectError } =
    useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitchPending } = useSwitchChain();
  const [holdings, setHoldings] = useState<RealWalletHoldingsState>(idleHoldings);

  const wrongNetwork = isConnected && chainId !== BW_RATS_CHAIN_ID;

  const loadHoldings = useCallback(async (owner: Address) => {
    setHoldings({
      status: "loading",
      tokenIds: [],
      error: null,
      discoveryMethod: "none",
      warning: null,
    });

    try {
      const client = getRevealPublicClient();
      const discovered = await discoverOwnedTokenIds(owner, client);
      let tokenIds = discovered.tokenIds;

      if (tokenIds.length > 0) {
        tokenIds = await verifyOwnedTokenIds(client, owner, tokenIds);
      }

      if (tokenIds.length === 0 && discovered.warning) {
        setHoldings({
          status: "error",
          tokenIds: [],
          error: discovered.warning,
          discoveryMethod: discovered.method,
          warning: discovered.warning,
        });
        return;
      }

      setHoldings({
        status: "ready",
        tokenIds,
        error: null,
        discoveryMethod: discovered.method,
        warning: discovered.warning ?? null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load holdings.";
      setHoldings({
        status: "error",
        tokenIds: [],
        error: message,
        discoveryMethod: "none",
        warning: null,
      });
    }
  }, []);

  useEffect(() => {
    if (!active || !isConnected || !address || wrongNetwork) {
      setHoldings(idleHoldings);
      return;
    }
    void loadHoldings(address);
  }, [active, address, isConnected, loadHoldings, wrongNetwork]);

  const connectInjected = useCallback(() => {
    const injectedConnector = connectors.find((c) => c.id === "injected") ?? connectors[0];
    if (!injectedConnector) return;
    connect({ connector: injectedConnector, chainId: BW_RATS_CHAIN_ID });
  }, [connect, connectors]);

  const switchToMainnet = useCallback(() => {
    switchChain({ chainId: BW_RATS_CHAIN_ID });
  }, [switchChain]);

  return {
    address,
    shortAddress: address ? shortenWalletAddress(address) : null,
    isConnected,
    connectionStatus: status,
    wrongNetwork,
    isConnectPending,
    isSwitchPending,
    connectError: connectError?.message ?? null,
    connectInjected,
    disconnect,
    switchToMainnet,
    holdings,
    reloadHoldings: address ? () => void loadHoldings(address) : () => undefined,
  };
}
