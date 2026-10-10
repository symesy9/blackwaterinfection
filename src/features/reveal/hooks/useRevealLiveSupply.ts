import { useCallback, useEffect, useState } from "react";
import { fetchLiveMintedSupply } from "../chain/supply";
import { getRevealPublicClient } from "../chain/publicClient";
import type { LiveSupplySnapshot } from "../chain/types";
import { buildSupplySnapshot } from "../chain/supply";

const initial = buildSupplySnapshot(null);

export function useRevealLiveSupply(enabled: boolean) {
  const [snapshot, setSnapshot] = useState<LiveSupplySnapshot>(initial);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setSnapshot((prev) => ({ ...prev, error: undefined }));
    const client = getRevealPublicClient();
    const next = await fetchLiveMintedSupply(client);
    setSnapshot(next);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setSnapshot(initial);
      return;
    }
    void refresh();
    const id = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(id);
  }, [enabled, refresh]);

  return { snapshot, refresh };
}
