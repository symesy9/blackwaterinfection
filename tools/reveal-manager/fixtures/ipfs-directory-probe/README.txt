IPFS directory probe

These two files are a harmless upload test. They are not Blackwater Rats metadata.

What they are
- `1` and `2` are extensionless JSON files.
- The text is fictional. There is no artwork, no Rat name, and no trait.

Why they are safe to upload
- Nothing in the files comes from the collection.
- Uploading them does not change the NFT contract.
- A successful upload only proves that a provider can serve a small folder.

How to upload
1. Upload this folder itself, so the two files are at the top of the directory.
2. Do not upload the parent folder. Do not zip the files first unless the provider unpacks the zip into a directory CID.
3. Do not rename the files to `1.json` or `2.json`.
4. Copy the directory CID the provider returns. A file CID for one of the two files is the wrong kind of CID.

Why the directory CID matters
The contract serves `ipfs://<directory-cid>/<token-id>` only when the base URI ends with `/`.
For this test, the public paths are `/1` and `/2`.

How to check the result
- Open `https://<gateway>/ipfs/<directory-cid>/1`
- Open `https://<gateway>/ipfs/<directory-cid>/2`
- Each response must be the same JSON as the local file.
- If `/1` fails and `/ipfs-directory-probe/1` works, the CID points at the parent folder. Upload again from inside this folder.
- If the gateway adds `.json`, or only `/1.json` works, the provider renamed the files. Do not use that result for the collection.
- A timeout, a 429, or a 5xx means the gateway was slow or busy. Wait and try the same path on a second public gateway. That is not proof the file is missing.
- A 404 that persists on two gateways means the CID or the path is wrong.

What not to upload
- Do not upload `tools/reveal-manager/output/`.
- Do not upload the Bueno CSV or any real Rat metadata in this test.
- This folder's `README.txt` can ride along in the test directory. It must not be added to the real 4,444-file metadata folder.

How to record a successful test
Save the directory CID, the two gateway URLs, the time, and a copy of the JSON you received. The local Reveal Admin can store the CID as a note. A note is not proof until the gateway bodies match these files.

What this test does not prove
A passing dummy check does not prove that the 4,444 Rat images are pinned, fast, or still available. Artwork checks are separate. Pinata is the intended account for this test. The same folder check works on another pinning service.
