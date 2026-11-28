# Staged reveal manager

Local tool for preparing Blackwater Rats metadata releases. It does not publish them.

The public site still has the `/reveal` demo. That page is not in the main navigation and is not a holder-controlled reveal. Leave it in place. This tool is separate and is not served by the website.

## What this tool does

Blackwater Rats is an OpenSea SeaDrop collection.

- Contract: `0xB394A57c86317D7678B3f92154edc62648C750a0`
- Chain: Ethereum mainnet (chain id 1)
- Supply: 4,444
- Token ids: 1 through 4,444

`tokenURI` follows ERC721SeaDrop:

- If `baseURI` does not end with `/`, every minted token returns that same URI. That is the current sealed mode.
- If `baseURI` ends with `/`, `tokenURI(id)` is `baseURI + id` with no `.json` suffix.

Metadata files in a release are therefore named `1`, `2`, … `4444`, not `1.json`.

Confirmed milestones. Each number is a minted-token count, not a token-id range. At each one, every token minted by the snapshot block reveals. Tokens minted later stay sealed. A token that has revealed stays revealed. Every production release needs explicit owner approval.

| Stage | Minted tokens required | Gate |
| --- | --- | --- |
| `milestone-600` | 600 | Previous release is none. `--approve` |
| `milestone-1111` | 1,111 | Previous release and `--approve` |
| `milestone-1550` | 1,550 | Previous release and `--approve` |
| `milestone-2222` | 2,222 | Previous release and `--approve` |
| `milestone-2550` | 2,550 | Previous release and `--approve` |
| `milestone-3333` | 3,333 | Previous release and `--approve` |
| `milestone-3550` | 3,550 | Previous release and `--approve` |
| `milestone-4444` | 4,444 | Previous release and `--approve` |

Minted ids come from mint events, not from `totalSupply`. SeaDrop mints are `Transfer` from the zero address. Gaps are allowed.

## Preparing a release is not publishing it

Preparing writes a folder on this machine: metadata files, a manifest, and a PASS/FAIL report.

Publishing is a separate manual step the contract owner does later:

1. Confirm the revealed image CIDs already in the metadata CSV are the final files. Upload images only when a CID is not already published.
2. Upload the generated `metadata/` directory. Leave sealed tokens on the live sealed file.
3. In OpenSea Studio, set the base URI to `ipfs://<metadata-directory-cid>/` including the trailing slash.

This tool does not upload, does not invent CIDs, does not call `setBaseURI`, does not change OpenSea settings, does not touch Supabase, and does not deploy.

Omitting the trailing slash makes the contract serve one URI for every token. Do not publish a base URI without it.

## Keep artwork out of the website

Do not put Symesy's final images or metadata in `public/`, `assets/`, or `dist/`.

Keep them outside the site tree, for example:

```text
~/Blackwater/symesy-drop/images/1.png
~/Blackwater/symesy-drop/metadata/1.json
```

Generated releases go in `tools/reveal-manager/output/`, which is gitignored. Do not commit that folder. It contains revealed traits for the tokens included in that stage.

Run the tool from the repo:

```bash
npm run reveal-manager -- help
```

## Import Symesy's files

Supported inputs:

- An image per token: `1.png`, `1.jpg`, `1.jpeg`, `1.gif`, or `1.webp`
- A JSON file per token: `1.json`, using OpenSea fields `name`, `description`, `image`, and `attributes`
- A Bueno CSV with columns `id`, `name`, `description`, `image`, then one column per trait. The official export uses `Backgrounds`, `Clothing`, `Eyes`, `Factions`, `Fur`, `Head`, `Mouth`, `Hoodies`, `Masks`, `The Inner Eight`, and `1/1`.
- A CSV with columns `token_id` (or `tokenId` or `id`), `name`, optional `description`, and one column per trait

Each populated trait cell becomes one `{ "trait_type", "value" }` attribute, in column order. Blank cells are left out. They are not errors. Special-edition rows often leave Clothing, Eyes, and Head empty. 1/1 rows leave the standard trait columns empty. Names keep their internal spacing. Leading and trailing whitespace on trait values is removed. Empty descriptions stay empty. The importer does not invent traits or description text.

An `image` value of `ipfs://<cid>` with no path is that token's final image. The revealed metadata file keeps that URI. A directory path such as `ipfs://<cid>/1.png` is reported and does not pass.

`attributes` in JSON metadata must be an array of objects with `trait_type` and a string or number `value`.

The importer only reads these files. It does not rename, rewrite, or delete them. The official CSV belongs in `tools/reveal-manager/imports/`, which is gitignored. Do not copy it into `public/` or `assets/`.

Approved corrections live in `tools/reveal-manager/overrides/metadata-overrides.json`. Generation applies that file in memory. Empty descriptions stay empty. Values listed under `pendingConfirmation` are not changed. Token 307 stays a 1/1 with no invented traits, and a release that still contains that unresolved fingerprint is not production-ready.

```bash
npm run reveal-manager -- validate \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata \
  --out ~/Blackwater/symesy-drop/validation-report.json
```

Use `--csv` instead of `--metadata` when the export is a spreadsheet. A Bueno CSV that already has an IPFS file CID for every token does not need `--images`. If both JSON and CSV are passed, names must agree.

A passing report means all 4,444 ids are present once, images match, and trait objects are usable. Anything else is FAIL. The report lists missing images, missing metadata, duplicate records, unexpected ids, broken image filenames, and trait-structure problems.

## Minted-token snapshots

A snapshot is the list of token ids minted at one Ethereum block, plus that block's hash.

Offline fixtures are JSON files. Tests use these so they do not need an RPC. Example: `tools/reveal-manager/fixtures/snapshot-nonsequential.json`.

A live snapshot is read-only:

```bash
ETHEREUM_RPC_URL="https://your-archive-rpc" \
npm run reveal-manager -- snapshot \
  --block 21000000 \
  --out tools/reveal-manager/output/snapshot-21000000.json
```

Optional `--from-block` overrides the default scan start (`23800000`). No API key is stored. If `ETHEREUM_RPC_URL` is unset, the tool uses a public read-only endpoint. Archive access may be required for old logs. Free public endpoints often reject log ranges above about 100 blocks. Set `ETHEREUM_LOG_CHUNK_SIZE=100` for those, and `ETHEREUM_LOG_CONCURRENCY` from 1 to 8. A failed chunk is retried and then aborts the snapshot. An empty response is not filled in with guessed token ids.

The snapshot records contract, chain id 1, block number, and block hash. Eligibility is every token id that has a mint (`Transfer` from `0x000…000` or a consecutive mint from that address) at or before that block. Wallet-to-wallet transfers do not add ids. `totalSupply` is not treated as a list of ids.

The snapshot block for a milestone is the first block whose cumulative mint count reaches or passes the threshold. A mint can cross the threshold inside one block. Every token minted in that block is eligible, including tokens that take the count past the threshold. Tokens minted in later blocks stay sealed. Do not assume the count lands on the threshold exactly, and do not assume token ids are 1 through that count.

A chain snapshot records `crossing.supplyBeforeBlock` and `crossing.supplyAtBlock`. If the id count is above the milestone and the count before that block is already at the milestone, `release` refuses to write metadata. That stops a snapshot of today's supply from revealing tokens that should stay sealed. Find the crossing block by reading `totalSupply` at earlier blocks, then snapshot that block. A failed or incomplete log scan aborts. It does not fill in guessed token ids.

The first production milestone is 600. Do not write a 600 snapshot until minted supply has reached 600. The earlier 527 snapshot and draft are historical test evidence, marked superseded, and cannot be approved or published.

The 527 supply point was read on 11 October 2026. Minted supply was 0 at block 26,039,683 and 150 at block 26,039,684 (token ids 1–150). It first reached 527 at block 26,139,436 (`0xc6a0b64488d05ae21d88e57bd3877ab47dea176a298b6f3170dd60abdc2eef49`, 7 October 2026 08:52:47 UTC). The previous block had supply 523. That milestone block minted token ids 524–527. `getMintStats` reported `totalMinted` 527, equal to `totalSupply`, and `ownerOf(528)` reverted. The event scan from block 26,039,684 through 26,139,436 returned token ids 1 through 527 with no gaps and no extras. The saved snapshot is `tools/reveal-manager/fixtures/milestone-527-snapshot.json`.

```bash
ETHEREUM_RPC_URL="https://eth.drpc.org" ETHEREUM_LOG_CHUNK_SIZE=100 \
npm run reveal-manager -- snapshot \
  --block 26139436 \
  --from-block 26039684 \
  --out tools/reveal-manager/output/milestone-527-snapshot.json
```

A second public RPC agreed on the supply readings, the block hash, and those two boundary log ranges. It then rate-limited a full second scan. The draft uses the completed scan because its id count matches the contract's minted counter.

## Generate a release

```bash
npm run reveal-manager -- release \
  --stage milestone-600 \
  --snapshot tools/reveal-manager/output/snapshot-600.json \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata \
  --released-at 2026-10-10T00:00:00.000Z \
  --approve \
  --out tools/reveal-manager/output/milestone-600
```

`--released-at` is required so the same command can be repeated and produce the same manifest timestamp.

`--approve` is required before any milestone can be marked ready. It records the owner's decision in the manifest. It does not send a transaction. `--approve-initial` is accepted as the same switch. Later stages also require `--prior` pointing at the previous stage's `manifest.json`.

```bash
npm run reveal-manager -- release \
  --stage milestone-1111 \
  --snapshot tools/reveal-manager/output/snapshot-1111.json \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata \
  --prior tools/reveal-manager/output/milestone-600/manifest.json \
  --released-at 2026-10-10T00:00:00.000Z \
  --approve \
  --out tools/reveal-manager/output/milestone-1111
```

The folder contains:

```text
metadata/1
metadata/2
…
metadata/4444
manifest.json
safety-report.json
validation-report.json
```

Revealed files keep the source name, description, and attributes. When the CSV image is `ipfs://<file-cid>`, that exact URI is the token `image`. Local image folders still use `ipfs://<art-directory-cid>/<id>.<ext>`.

Sealed files stay on the metadata the contract serves today:

```json
{
  "name": "SUBJECT: UNKNOWN",
  "description": "IDENTITY: CLASSIFIED\nFACTION: UNKNOWN\nSTATUS: CONTAINED\n\nReveal pending.",
  "image": "ipfs://bafkreiehl54s6smdruvwnvgqu2xrtb2ou26zxyhqsdgdefsd5tkgjfrsti"
}
```

They have no `attributes`. A later release must not put revealed traits back into a sealed file.

If the snapshot does not reach the milestone, or the collection import fails, no metadata directory is written.

## IPFS upload

Upload outside this tool.

1. Keep the live sealed image CID `bafkreiehl54s6smdruvwnvgqu2xrtb2ou26zxyhqsdgdefsd5tkgjfrsti`. The tool uses it when `--sealed-image-cid` is omitted.
2. For a Bueno CSV, each revealed `image` is already an individual file CID. Do not replace those with a directory path.
3. Local image folders still need one revealed-art directory CID, with files at `<cid>/<tokenId>.<ext>`.
4. Upload the `metadata/` directory as a folder. Copy the directory CID. Do not upload `manifest.json` into that folder.
5. Record the metadata CID. The base URI to give the contract is `ipfs://<that-cid>/`.

```bash
npm run reveal-manager -- apply-cids \
  --release tools/reveal-manager/output/milestone-600 \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata \
  --sealed-image-cid bafkrei... \
  --revealed-art-cid bafybei... \
  --metadata-cid bafybei...
```

The tool checks that each CID looks like a CID. It does not calculate one. A placeholder is not a CID.

Artwork CIDs can be applied before the metadata directory is uploaded. The metadata directory CID can only be known after that upload, because the CID depends on the file bytes.

## Test metadata resolution

`tokenURI` for a directory base is `ipfs://<metadata-cid>/<tokenId>`.

Locally, file `metadata/12` is what that URL must return. `check` reads the release and prints PASS or FAIL for each safety rule:

```bash
npm run reveal-manager -- check \
  --release tools/reveal-manager/output/milestone-600 \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata
```

After the owner sets the base URI, read `tokenURI` for a revealed id and a sealed id from a block explorer or a read-only RPC. Revealed URIs must return the trait JSON. Sealed URIs must return JSON with no `attributes`. This tool will not send that transaction.

A local HTML preview is written by:

```bash
npm run reveal-manager -- preview --release tools/reveal-manager/output/milestone-600
```

`--serve` binds `127.0.0.1` only. It is not a site route.

## Marketplace compatibility

OpenSea reads `tokenURI`. For this contract, a folder base URI must end with `/`, and each file must be the decimal token id with no extension. JSON needs `name`, `description`, and `image`. Revealed tokens also need `attributes` with `trait_type` and `value`. Image values must be `ipfs://` URIs the marketplace can fetch. Sealed tokens must not include the final traits.

The manifest records the contract, chain, milestone, block number, block hash, eligible ids, revealed ids, sealed ids, sha256 checksum of every metadata file, artwork CIDs, metadata CID, timestamp, and the safety result. The same snapshot, source files, CIDs, and `--released-at` reproduce the same metadata bytes.

## Previous reveal states

Each later release loads the previous manifest and reveals:

- every id in the new minted snapshot
- every id the previous release already revealed

A previously revealed token is not allowed to become sealed. If a new snapshot drops an id that was already revealed, the metadata still keeps it revealed and the safety report FAILs, so the release is not marked ready.

## Manual release with owner approval

1. Validate the Symesy import.
2. Take a snapshot at the milestone block and confirm the minted count.
3. Generate the release. Pass `--approve` only after the project owner has agreed to that milestone. Repeat that approval for every stage, from 600 through 4,444. `milestone-527` is rejected.
4. Read `safety-report.json`. Ready means every check PASSed.
5. Upload images and metadata yourself.
6. Record the CIDs with `apply-cids`.
7. Run `check` again.
8. The owner sets the base URI in OpenSea Studio to `ipfs://<metadata-cid>/` and confirms `tokenURI` on a revealed token and a sealed token.

The approval flag is a local record in the manifest. It is not an on-chain transaction.

## Reveal Admin

The admin is a local operations screen. It is not part of the public website build.

```bash
npm run reveal-admin
```

Open `http://127.0.0.1:4180/`. The server binds to `127.0.0.1` only. Overview, Releases, Metadata, IPFS & Verification, and Activity read the local release files. The checklist and validation checks stay inside each release. Notes stay under `tools/reveal-manager/output/admin-records/`.

It does not approve a release, upload to IPFS, or send a transaction. Sealed token pages show the public placeholder and do not load source traits. A milestone is shown as published only after on-chain metadata has been read back. A CID or transaction hash typed into the notes is not treated as proof.

## Recover from an incorrect release

If a release was only prepared locally, delete that output folder and generate it again. Nothing on chain has changed.

If the wrong base URI was already set by the owner, prepare a corrected metadata folder, upload it, and have the owner point the base URI at the corrected directory CID. Do it from OpenSea Studio. This repository cannot send that transaction. Keep the previous manifest so the next file still includes every token that was already revealed.

If a snapshot used the wrong block, take a new snapshot at the correct block. Do not edit minted ids by hand. If the bad snapshot omitted a token that an earlier manifest revealed, the safety check fails on purpose.

## Safety checks

A release is production-ready only when all of these pass:

- Correct collection contract
- Ethereum mainnet
- Milestone count and previous-stage link
- Snapshot block number, block hash, and coverage of earlier reveals
- All 4,444 metadata files
- Import found every image and metadata record
- Every metadata file is JSON
- Sealed files do not contain `attributes` or source trait strings
- No previously revealed token is sealed
- `tokenURI` shape is `ipfs://<metadata-cid>/<id>` with no `.json`
- Owner approval was recorded for this milestone
- Sealed and revealed artwork CIDs were supplied and match the files
- Token 307 is not still waiting on missing traits

`releaseStatus` is `production-ready` only when that list passes. Any failure leaves `releaseStatus` as `draft` and adds a `warnings` entry. `validation-report.json` counts revealed files, sealed files, unresolved revealed tokens, and blocked safety checks.

## Directory URI fixture

`tools/reveal-manager/fixtures/ipfs-directory-probe/` contains two extensionless files, `1` and `2`. They are dummy JSON for a path test. They are not collection metadata and they are not a reveal.

When an IPFS provider is chosen, upload that folder itself, not a zip and not a parent directory that would add an extra path segment. Do not upload the real metadata directory in the same step. After the provider returns a directory CID, fetch both of these and compare them to the local files:

- `ipfs://<directory-cid>/1`
- `ipfs://<directory-cid>/2`

A gateway URL for the same check is `https://<gateway>/ipfs/<directory-cid>/1`. The path must not gain a `.json` suffix. The response body must match the local file. That is the same path shape the contract uses when `baseURI` is `ipfs://<directory-cid>/`.

The local files and a short upload note are in `tools/reveal-manager/fixtures/ipfs-directory-probe/README.txt`. Verification accepts any `https` gateway. The default shown in the admin is only a placeholder. It does not select a pinning provider.

## Provider checklist

Use this before the first real metadata upload, whichever pinning service is chosen. Do not buy a plan from this checklist alone.

1. The account is owned by the project, not a personal login that can disappear.
2. More than one person can reach the account, and the recovery method is known.
3. The service can upload a folder and return a directory CID, not only a CID for one file.
4. Filenames stay extensionless. `1` must not be renamed to `1.json`.
5. Uploading the `metadata` folder does not wrap it in an extra folder. `…/<cid>/1` must work. `…/<cid>/metadata/1` means the wrong folder was uploaded.
6. A public gateway can read the directory without an API key.
7. The files stay pinned after the browser tab closes. Note the retention period and what happens if a bill goes unpaid.
8. The plan can hold the metadata directory plus the existing image CIDs. Record the storage and bandwidth limits before the 4,444-file upload.
9. Keep a second copy of the local `metadata` folder. The CID can be re-pinned elsewhere because the same bytes produce the same CID.
10. After upload, compare gateway JSON for a revealed token and a sealed token with the local files. A passing two-file probe does not prove the Rat images are available.

## OpenSea indexing

OpenSea Support has said Studio does not block `setBaseURI` while the mint is still active, and that OpenSea will index metadata when the contract emits `BatchMetadataUpdate`, including before sellout. Delays can still happen. This is guidance, not a promise of an instant update. Do not use Studio's Reveal button.

The verified implementation emits `BatchMetadataUpdate(1, _nextTokenId() - 1)` from `setBaseURI` when `totalSupply()` is not zero. With token ids starting at 1, that range is every token minted so far. Tokens minted after the transaction are not inside that event. Their `tokenURI` still uses the new directory base if the base ends with `/`. The contract supports ERC-4906 (`supportsInterface(0x49064906)` is true). The single-token `MetadataUpdate` event is not what this implementation emits.

After the transaction confirms:

1. Read `baseURI` and `tokenURI` for one revealed id and one sealed id.
2. Fetch those two IPFS URLs and compare them with the local files.
3. Wait for OpenSea to index. Then look at the same two tokens on OpenSea.
4. If they stay stale, use OpenSea's refresh endpoint manually for those tokens, then a small sample. Do not refresh all 4,444 in a burst.

The documented endpoint is `POST https://api.opensea.io/api/v2/chain/ethereum/contract/0xB394A57c86317D7678B3f92154edc62648C750a0/nfts/{tokenId}/refresh` with header `X-API-KEY`. It is one token per request. The docs also accept `ignoreCachedItemUrls`. An API key is required. Store it outside the repo and outside the website. The docs describe a token-bucket limit and `429` with `Retry-After`. They do not publish a separate batch-refresh endpoint or a numeric limit for this route. Confirm the key's own limits in the OpenSea developer portal before a large sample. This repository does not call the endpoint.

A custom mint website would not make indexing faster. The reveal transaction is the same `setBaseURI` either way.

## Recovery

A local release folder can be deleted and generated again. Nothing on chain has changed.

If the owner already set a bad base URI, prepare a corrected directory, pin it, and have the owner set `ipfs://<corrected-directory-cid>/`. That requires a new owner signature. It can repair a missing file, a wrong path, or a bad directory CID.

It cannot make an already published file private. Anyone who fetched a revealed image or trait can keep a copy. Do not describe a second `setBaseURI` as undoing disclosure.

If OpenSea is slow but the on-chain URI and IPFS file are correct, wait and then use the refresh endpoint. Do not send another base URI change only because the marketplace is behind.

If the snapshot used a block after the milestone, the release command rejects it before writing metadata. Snapshot the crossing block and generate again.

The beginner steps for the first reveal are in `docs/first-reveal-600.md`.

## Reveal Admin workflow

The local admin is `npm run reveal-admin`, then `http://127.0.0.1:4180/`. Wallet signing and IPFS upload stay outside the tool.

1. Read current minted supply. Call `totalSupply()` and `getMintStats(address)` on the collection with a read-only Ethereum client. `getMintStats` returns `_totalMinted()`, which stays correct if a token is later burned. `totalSupply()` is the unburned count. Compare the two.
2. Identify the eligible milestone. Walk `REVEAL_STAGES` and pick the highest `mintedAtLeast` that the minted count has reached and that does not already have a recorded release. `stageById` and `previousStage` encode that order.
3. Prepare the release. `captureMintSnapshot` reads mint events through the milestone block. `importCollection` reads the Bueno CSV. `applyMetadataOverrides` applies the approved override file in memory. `createRelease` writes the 4,444 metadata files, copying every id from the previous manifest forward.
4. Validate metadata. `evaluateSafety` and `recheckRelease` check file count, sealed content, trait leakage, prior reveals, and the trailing-slash `tokenURI` rule in `contractTokenUri`.
5. Show unresolved blockers. Read `manifest.warnings` and `safety.checks` where `pass` is false. Token 307 is Rotjaw, a confirmed Scavengers 1/1, and is no longer an open trait blocker.
6. Approve the release. A person passes `--approve` to `createRelease` only after the warnings are clear. That writes `ownerApproval` in the manifest. It does not send a transaction. Do not approve while a blocker remains.
7. Upload the metadata directory. Manual. Upload `metadata/` as a folder. Leave `manifest.json` out of that folder. The tool does not upload.
8. Verify IPFS content. Fetch `ipfs://<directory-cid>/<tokenId>` for a revealed id and a sealed id. `contractTokenUri` is the expected string. The directory probe above is the small rehearsal.
9. Prepare the owner-wallet transaction. The owner, in OpenSea Studio, sets the base URI to `ipfs://<directory-cid>/` with the trailing slash. This repository does not build, sign, or send that transaction.
10. Confirm the transaction and record history. After it confirms, read `baseURI` and `tokenURI` for one revealed token and one sealed token. Keep the release folder. The next milestone passes that `manifest.json` as `--prior`, and `readPriorRelease` loads the ids that must stay revealed.
