/**
 * Blackwater Rats staged-reveal preparation.
 * Read from the deployed Ethereum contract. This module never sends transactions.
 *
 * Contract: ERC721SeaDrop clone (OpenSea Studio).
 * Implementation: 0x09a26fC8FCEF18192E267D7A6da9dFb4be81Dd6A
 * `_startTokenId()` is 1. `maxSupply()` is 4,444.
 * `tokenURI` returns baseURI unchanged unless baseURI ends with `/`,
 * in which case it appends the decimal token id and no file extension.
 */

export const COLLECTION_NAME = "Blackwater Rats";

export const COLLECTION_CONTRACT = "0xB394A57c86317D7678B3f92154edc62648C750a0";

export const CHAIN_ID = 1;

export const CHAIN_NAME = "ethereum";

export const MAX_SUPPLY = 4444;

export const TOKEN_ID_START = 1;

export const TOKEN_ID_END = 4444;

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** First block used when scanning mint logs. Override with ETHEREUM_LOG_FROM_BLOCK. */
export const DEFAULT_LOG_FROM_BLOCK = 23_800_000n;

export const LOG_SCAN_CHUNK_SIZE = 9_000n;

/** Live sealed metadata served by the deployed contract. Unrevealed tokens must keep these bytes. */
export const SEALED_NAME = "SUBJECT: UNKNOWN";

export const SEALED_DESCRIPTION =
  "IDENTITY: CLASSIFIED\nFACTION: UNKNOWN\nSTATUS: CONTAINED\n\nReveal pending.";

/** Raw-file CID currently shared by every minted token. */
export const SEALED_IMAGE_CID = "bafkreiehl54s6smdruvwnvgqu2xrtb2ou26zxyhqsdgdefsd5tkgjfrsti";

/** Not a CID. Replaced only after the operator supplies a real artwork CID. */
export const SEALED_IMAGE_CID_PLACEHOLDER = "__SEALED_IMAGE_CID__";

/** Not a CID. Replaced only after the operator supplies a real artwork CID. */
export const REVEALED_ART_CID_PLACEHOLDER = "__REVEALED_ART_CID__";

/**
 * Supply thresholds confirmed by Symesy. Each number is a minted-token count,
 * not a token-id range. Every production release needs explicit owner approval.
 * Reaching a count does not send a transaction.
 *
 * Snapshot policy: the block is the first one whose cumulative mint count
 * reaches or passes the milestone. Every token minted in that block is
 * eligible, even when the count goes past the milestone. Later mints stay
 * sealed. Token ids come from mint events, not from assuming ids 1 through N.
 */
export const REVEAL_STAGES = [
  { id: "milestone-600", label: "Milestone 600", mintedAtLeast: 600, requiresApproval: true },
  { id: "milestone-1111", label: "Milestone 1111", mintedAtLeast: 1111, requiresApproval: true },
  { id: "milestone-1550", label: "Milestone 1550", mintedAtLeast: 1550, requiresApproval: true },
  { id: "milestone-2222", label: "Milestone 2222", mintedAtLeast: 2222, requiresApproval: true },
  { id: "milestone-2550", label: "Milestone 2550", mintedAtLeast: 2550, requiresApproval: true },
  { id: "milestone-3333", label: "Milestone 3333", mintedAtLeast: 3333, requiresApproval: true },
  { id: "milestone-3550", label: "Milestone 3550", mintedAtLeast: 3550, requiresApproval: true },
  { id: "milestone-4444", label: "Milestone 4444", mintedAtLeast: 4444, requiresApproval: true },
] as const;

export type StageId = (typeof REVEAL_STAGES)[number]["id"];

export type RevealStage = (typeof REVEAL_STAGES)[number];

/** The 527 draft is kept as evidence. It is not a production stage. */
export const HISTORICAL_RELEASES = [
  {
    id: "milestone-527",
    label: "Milestone 527",
    mintedAtLeast: 527,
    marker: "SUPERSEDED — HISTORICAL TEST ONLY.",
  },
] as const;

export type HistoricalStageId = (typeof HISTORICAL_RELEASES)[number]["id"];

export type HistoricalRelease = (typeof HISTORICAL_RELEASES)[number];

export function stageById(id: string): RevealStage | null {
  return REVEAL_STAGES.find((stage) => stage.id === id) ?? null;
}

export function historicalStageById(id: string): HistoricalRelease | null {
  return HISTORICAL_RELEASES.find((stage) => stage.id === id) ?? null;
}

export function previousStage(id: StageId): RevealStage | null {
  const index = REVEAL_STAGES.findIndex((stage) => stage.id === id);
  if (index <= 0) return null;
  return REVEAL_STAGES[index - 1] ?? null;
}

export function allTokenIds(): number[] {
  const ids: number[] = [];
  for (let id = TOKEN_ID_START; id <= TOKEN_ID_END; id += 1) ids.push(id);
  return ids;
}
