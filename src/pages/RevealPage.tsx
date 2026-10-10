import RevealPageContent from "../features/reveal/RevealPageContent";
import RevealWagmiProvider from "../features/reveal/wallet/RevealWagmiProvider";

export default function RevealPage() {
  return (
    <RevealWagmiProvider>
      <RevealPageContent />
    </RevealWagmiProvider>
  );
}
