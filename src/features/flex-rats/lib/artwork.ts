import { artworkRequestTokenId, isRatTokenId } from "./artworkPath";

export { artworkRequestTokenId, isRatTokenId };

/**
 * Browser base for the hosted library. The live site serves `/artwork/rats`.
 * Set VITE_RAT_ARTWORK_BASE_URL only when the pictures move to another host.
 */
export function flexArtworkBaseUrl(): string {
  const configured = import.meta.env.VITE_RAT_ARTWORK_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return "/artwork/rats";
}

/** One Rat image. The id is the filename, so no metadata lookup is involved. */
export function ratArtworkUrl(tokenId: number, baseUrl: string): string | null {
  if (!isRatTokenId(tokenId)) return null;
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!base || base.includes("..") || base.includes("\\")) return null;
  return `${base}/${tokenId}.webp`;
}
