/** Official Blackwater Rats contract. Matches the reveal and mint configuration. */
export const BW_RATS_CONTRACT = "0xB394A57c86317D7678B3f92154edc62648C750a0";

/** Minted supply. Token ids are 1 through this value. */
export const BW_RATS_SUPPLY = 4444;

/** Public collection page. */
export const BW_RATS_OPENSEA_URL = "https://opensea.io/collection/blackwater-rats";

/** Combined wallets in one search. */
export const FLEX_MAX_WALLETS = 5;

/**
 * Rats drawn in one grid. A wallet can hold the whole collection.
 * Anything past a full scan is reported as truncated.
 */
export const FLEX_MAX_RATS = BW_RATS_SUPPLY;

/** Alchemy pages of 100. Enough pages to cover the whole collection. */
export const FLEX_ALCHEMY_PAGE_SIZE = 100;
export const FLEX_ALCHEMY_MAX_PAGES = 50;
