/**
 * Mirrors ERC721SeaDrop.tokenURI:
 * - empty base URI → ""
 * - base URI not ending in "/" → the base URI itself (current sealed mode)
 * - base URI ending in "/" → base URI + decimal token id, no ".json"
 */
export function contractTokenUri(baseUri: string, tokenId: number): string {
  if (baseUri.length === 0) return "";
  if (!baseUri.endsWith("/")) return baseUri;
  return `${baseUri}${tokenId}`;
}

export function metadataBaseUri(metadataDirectoryCid: string): string {
  return `ipfs://${metadataDirectoryCid}/`;
}

export function metadataFileName(tokenId: number): string {
  return String(tokenId);
}

export function revealedImageUri(artCid: string, tokenId: number, extension: string): string {
  return `ipfs://${artCid}/${tokenId}.${extension}`;
}

export function sealedImageUri(imageCid: string): string {
  return `ipfs://${imageCid}`;
}
