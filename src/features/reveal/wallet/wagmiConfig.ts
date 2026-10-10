import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { mainnet } from "wagmi/chains";
import { readChainEnv } from "../chain/config";

const { rpcUrl } = readChainEnv();

export const revealWagmiConfig = createConfig({
  chains: [mainnet],
  connectors: [injected({ shimDisconnect: true })],
  transports: {
    [mainnet.id]: http(rpcUrl, { timeout: 20_000 }),
  },
  ssr: false,
});
