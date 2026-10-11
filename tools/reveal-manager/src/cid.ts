const CID_V0 = /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/;
const CID_V1 = /^ba[a-z2-7]{20,}$/;

export function normaliseCid(input: string): string | null {
  const trimmed = input.trim().replace(/^ipfs:\/\//, "").replace(/\/$/, "");
  if (!trimmed || trimmed.startsWith("__")) return null;
  if (CID_V0.test(trimmed) || CID_V1.test(trimmed)) return trimmed;
  return null;
}

export function isSuppliedCid(input: string | null | undefined): input is string {
  return typeof input === "string" && normaliseCid(input) !== null;
}
