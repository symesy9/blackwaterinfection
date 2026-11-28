import { BW_RATS_SUPPLY } from "./limits";

const ARTWORK_PATH = /^\/artwork\/rats\/(\d+)\.webp$/;

export function isRatTokenId(tokenId: number): boolean {
  return Number.isInteger(tokenId) && tokenId >= 1 && tokenId <= BW_RATS_SUPPLY;
}

/**
 * Dev-server route for one production WebP.
 * `/artwork/rats/_trial/1.webp` and non-canonical ids do not match.
 */
export function artworkRequestTokenId(pathname: string): number | null {
  const match = ARTWORK_PATH.exec(pathname);
  if (!match || match[1] !== String(Number(match[1]))) return null;
  const tokenId = Number(match[1]);
  return isRatTokenId(tokenId) ? tokenId : null;
}
