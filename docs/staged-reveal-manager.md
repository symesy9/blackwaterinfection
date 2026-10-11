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
| `milestone-527` | 527 | Previous release is none. `--approve` |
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

1. Upload the sealed image and the revealed images.
2. Upload the generated `metadata/` directory.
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
- A CSV with columns `token_id` (or `tokenId` or `id`), `name`, optional `description`, and one column per trait

`attributes` must be an array of objects with `trait_type` and a string or number `value`.

The importer only reads these files. It does not rename, rewrite, or delete them.

```bash
npm run reveal-manager -- validate \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata \
  --out ~/Blackwater/symesy-drop/validation-report.json
```

Use `--csv` instead of `--metadata` when the export is a spreadsheet. If both are passed, names must agree.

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

Optional `--from-block` overrides the default scan start (`23800000`). No API key is stored. If `ETHEREUM_RPC_URL` is unset, the tool uses a public read-only endpoint. Archive access may be required for old logs.

The snapshot records contract, chain id 1, block number, and block hash. Eligibility is every token id that has a mint (`Transfer` from `0x000…000` or a consecutive mint from that address) at or before that block. Wallet-to-wallet transfers do not add ids. `totalSupply` is not treated as a list of ids.

## Generate a release

```bash
npm run reveal-manager -- release \
  --stage milestone-527 \
  --snapshot tools/reveal-manager/output/snapshot.json \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata \
  --released-at 2026-10-10T00:00:00.000Z \
  --approve \
  --out tools/reveal-manager/output/milestone-527
```

`--released-at` is required so the same command can be repeated and produce the same manifest timestamp.

`--approve` is required before any milestone can be marked ready. It records the owner's decision in the manifest. It does not send a transaction. `--approve-initial` is accepted as the same switch. Later stages also require `--prior` pointing at the previous stage's `manifest.json`.

```bash
npm run reveal-manager -- release \
  --stage milestone-1111 \
  --snapshot tools/reveal-manager/output/snapshot-1111.json \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata \
  --prior tools/reveal-manager/output/milestone-527/manifest.json \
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

Revealed files keep the source name, description, attributes, and any extra JSON fields. Their `image` is an IPFS path. Sealed files are only a collection name, a sealed description, and a sealed image. They have no `attributes` and do not copy source trait strings.

If the snapshot does not reach the milestone, or the collection import fails, no metadata directory is written.

## IPFS upload

Upload outside this tool.

1. Upload one sealed image. Copy its CID.
2. Upload the revealed image directory so files resolve as `<cid>/<tokenId>.png` (or the real extension). Copy that directory CID.
3. Generate or update the release with those CIDs.
4. Upload the `metadata/` directory as a folder. Copy the directory CID. Do not upload `manifest.json` into that folder.
5. Record the metadata CID. The base URI to give the contract is `ipfs://<that-cid>/`.

```bash
npm run reveal-manager -- apply-cids \
  --release tools/reveal-manager/output/milestone-527 \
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
  --release tools/reveal-manager/output/milestone-527 \
  --images ~/Blackwater/symesy-drop/images \
  --metadata ~/Blackwater/symesy-drop/metadata
```

After the owner sets the base URI, read `tokenURI` for a revealed id and a sealed id from a block explorer or a read-only RPC. Revealed URIs must return the trait JSON. Sealed URIs must return JSON with no `attributes`. This tool will not send that transaction.

A local HTML preview is written by:

```bash
npm run reveal-manager -- preview --release tools/reveal-manager/output/milestone-527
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
3. Generate the release. Pass `--approve` only after the project owner has agreed to that milestone. Repeat that approval for every stage, from 527 through 4,444.
4. Read `safety-report.json`. Ready means every check PASSed.
5. Upload images and metadata yourself.
6. Record the CIDs with `apply-cids`.
7. Run `check` again.
8. The owner sets the base URI in OpenSea Studio to `ipfs://<metadata-cid>/` and confirms `tokenURI` on a revealed token and a sealed token.

The approval flag is a local record in the manifest. It is not an on-chain transaction.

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
