import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { revealWagmiConfig } from "./wagmiConfig";

const queryClient = new QueryClient();

type RevealWagmiProviderProps = {
  children: ReactNode;
};

export default function RevealWagmiProvider({ children }: RevealWagmiProviderProps) {
  return (
    <WagmiProvider config={revealWagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
