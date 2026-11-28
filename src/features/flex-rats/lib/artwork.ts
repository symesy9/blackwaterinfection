import { artworkRequestTokenId, isRatTokenId } from "./artworkPath";

export { artworkRequestTokenId, isRatTokenId };

/**
 * Browser base for the hosted library. Development serves `/artwork/rats`
 * from the local WebP folder. Production uses VITE_RAT_ARTWORK_BASE_URL.
 */
export function flexArtworkBaseUrl(): string {
  const configured = import.meta.env.VITE_RAT_ARTWORK_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (import.meta.env.DEV) return "/artwork/rats";
  return "";
}

/** One Rat image. The id is the filename, so no metadata lookup is involved. */
export function ratArtworkUrl(tokenId: number, baseUrl: string): string | null {
  if (!isRatTokenId(tokenId)) return null;
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!base || base.includes("..") || base.includes("\\")) return null;
  return `${base}/${tokenId}.webp`;
}
