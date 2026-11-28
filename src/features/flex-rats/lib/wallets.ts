import { FLEX_MAX_WALLETS } from "./limits";

const ADDRESS = /^0x[a-f0-9]{40}$/;

export type WalletFieldError = {
  index: number;
  message: string;
};

export function normaliseWallet(value: string): string {
  return value.trim().toLowerCase();
}

export function isFlexWallet(value: string): boolean {
  return ADDRESS.test(normaliseWallet(value));
}

/** Drop blank rows, reject bad addresses, and keep the first copy of a wallet. */
export function prepareWalletFields(values: readonly string[]): {
  wallets: string[];
  errors: WalletFieldError[];
} {
  const errors: WalletFieldError[] = [];
  const wallets: string[] = [];
  const seen = new Set<string>();
  let filled = 0;

  values.forEach((value, index) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    filled += 1;
    const wallet = normaliseWallet(trimmed);
    if (!isFlexWallet(wallet)) {
      errors.push({ index, message: "Enter a valid Ethereum address." });
      return;
    }
    if (seen.has(wallet)) {
      errors.push({ index, message: "That wallet is already in the list." });
      return;
    }
    if (wallets.length >= FLEX_MAX_WALLETS) {
      errors.push({ index, message: `A grid can combine up to ${FLEX_MAX_WALLETS} wallets.` });
      return;
    }
    seen.add(wallet);
    wallets.push(wallet);
  });

  if (filled === 0) {
    errors.push({ index: 0, message: "Enter an Ethereum wallet address." });
  }

  return { wallets, errors };
}
