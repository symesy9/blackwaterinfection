# First reveal checklist — 600 Rats

This is the operator checklist for the first staged reveal. Reaching 600 mints does not send a transaction. Symesy signs the base URI change only after every GO below.

Contract: `0xB394A57c86317D7678B3f92154edc62648C750a0`

Owner: `0xca429Ea57ECB665F6626Fd0Dc0720600D1213E4C`

Production base URI shape: `ipfs://<directory-cid>/`

Wrong shapes: a CID with no trailing slash, or `ipfs://<directory-cid>/metadata/`.

The local admin is `npm run reveal-admin`, then http://127.0.0.1:4180/. It does not publish.

## Stage 1 — Before 600

Who: you, in Cursor. No owner signature.

Check:

- Minted supply is still under 600. The admin reads this from Ethereum. Do not type a guessed number.
- The eight milestones still start at 600. The 527 draft is labelled superseded and cannot be approved.
- The two-file probe in `tools/reveal-manager/fixtures/ipfs-directory-probe/` has been uploaded from the Blackwater Pinata account, and gateway `/1` and `/2` match the local files. Follow that folder's README. Do not upload the real metadata folder in that test.
- A sample of artwork CIDs has been opened. A timeout is retried on a second gateway. A timeout is not a missing image. A file that is not an image is a NO-GO.
- Rotjaw #307, Scrapjack #3266, the Inner Eight, and the approved spelling fixes are still in the override file. `Don_` and `Hunters Focus` stay unchanged. The Bueno CSV is not edited.

Save: the Pinata directory CID, the two gateway URLs, and the artwork sample notes.

**GO:** supply is under 600, the dummy directory test passed, and no safety check was weakened.

**NO-GO:** the dummy CID only works with an extra folder name, files were renamed to `.json`, or real metadata was uploaded early.

## Stage 2 — At 600

Who: you, in Cursor, after supply reaches 600. Still no owner signature.

Check:

- Find the first block whose minted supply is at least 600. Read supply at earlier blocks. Do not snapshot the latest block if more than the crossing set has minted.
- Run the snapshot command against that block with an archive RPC. The log must finish without a failed chunk.
- The printed line must show supply before the block below 600, and supply at the block equal to the id count.
- The id list comes from mint events. It does not have to be 1 through 600. Tokens minted in that same block stay in the set even if the count goes past 600. Tokens minted later stay out.
- If the release command says the snapshot is past the milestone, stop. That block is too late.

Save: the snapshot JSON, including block number, block hash, id count, and the before/at line.

**GO:** the snapshot block is the crossing block, the log completed, and the before/at numbers agree.

**NO-GO:** the scan failed, the tool guessed ids, or the snapshot is today's full supply.

## Stage 3 — Metadata and IPFS

Who: you, locally. Pinata upload is manual. No contract transaction.

Check:

- Generate the release for `milestone-600` with the crossing snapshot and `--approve` only after Symesy has agreed the file is the one to publish. `--approve` writes a local record. It does not sign anything.
- The output `metadata/` folder has exactly the files `1` through `4444`, with no `.json` names, no extra files, and no nested folder.
- `safety-report.json` is PASS. Sealed files use `SUBJECT: UNKNOWN` and have no traits. Revealed files keep their own image CID.
- Upload only that `metadata/` folder to Pinata. Leave `manifest.json` out. Do not upload the parent `milestone-600` folder.
- Fetch `/1` and one revealed id and one sealed id from a public gateway. Compare the JSON with the local files. Retry timeouts on a second gateway.

Save: the directory CID, the gateway responses, and the safety report.

**GO:** 4,444 extensionless files, safety PASS, and the gateway JSON matches.

**NO-GO:** any extra file, a missing id, a failed safety check, or a gateway path that needs `/metadata/1`.

## Stage 4 — Contract update

Who: Symesy, in OpenSea Studio, with the owner wallet. You do not sign.

Before signing, Symesy checks:

- The base URI is exactly `ipfs://<the directory CID from stage 3>/` with the slash.
- It is not the sealed file CID, and it does not contain `/metadata/`.
- Minting can stay active. Studio does not require the drop to be paused for `setBaseURI`.
- The local safety report is PASS and the snapshot block is the one from stage 2.

The contract function is `setBaseURI(string)`. Only the owner can call it. On success, while tokens exist, it emits `BatchMetadataUpdate` for token 1 through the last token minted at that moment.

Save: the transaction hash after it confirms. Do not paste a hash before it is on chain.

**GO:** Symesy has the exact URI and the safety report in front of them.

**NO-GO:** the URI has no trailing slash, the CID is from the two-file test, or the safety report is not PASS. Reaching 600 is not enough.

## Stage 5 — After the reveal

Who: you verify. Symesy is only needed if a corrected base URI must be signed.

Check:

1. The transaction is confirmed.
2. Read `baseURI`. It equals the URI from stage 4.
3. Read `tokenURI` for one revealed token and one sealed token. Each is the base plus the token id, with no `.json`.
4. The IPFS bodies still match the local files.
5. Wait, then open those same tokens on OpenSea.
6. If OpenSea is stale, refresh those tokens with the metadata refresh API. One token per request. Keep the API key off the website and out of git. Stop on `429` and honour `Retry-After`. Do not refresh thousands of tokens at once.
7. Write down any token that is still stale.

A second `setBaseURI` can point the contract at a corrected directory. It cannot hide a file that was already fetched. Use it only for a wrong URI or a bad directory, and only with a new owner signature.

**GO:** on-chain URI, IPFS JSON, and a sample of OpenSea pages agree, or the remaining OpenSea misses are written down and being refreshed one at a time.

**NO-GO:** `tokenURI` is the same for every token. That means the slash was left off. Stop and prepare a corrected URI for Symesy. Do not keep refreshing OpenSea until the chain is right.
