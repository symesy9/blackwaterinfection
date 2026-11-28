import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalJson } from "./canonicalJson.ts";
import { isIndividualIpfsUri, isSuppliedCid, normaliseCid } from "./cid.ts";
import {
  CHAIN_ID,
  COLLECTION_CONTRACT,
  MAX_SUPPLY,
  SEALED_DESCRIPTION,
  SEALED_NAME,
  previousStage,
  type RevealStage,
} from "./constants.ts";
import type { CollectionImport, TokenRecord } from "./importCollection.ts";
import { unresolvedTokenIds } from "./metadataOverrides.ts";
import type { MintSnapshot } from "./snapshot.ts";
import {
  contractTokenUri,
  metadataBaseUri,
  metadataFileName,
  revealedImageUri,
  sealedImageUri,
} from "./tokenUri.ts";

export type SafetyCheck = {
  id: string;
  pass: boolean;
  detail: string;
};

export type SafetyReport = {
  status: "PASS" | "FAIL";
  checks: SafetyCheck[];
};

export function safetyReport(checks: SafetyCheck[]): SafetyReport {
  return {
    status: checks.every((check) => check.pass) ? "PASS" : "FAIL",
    checks,
  };
}

function check(id: string, pass: boolean, detail: string): SafetyCheck {
  return { id, pass, detail };
}

/** Names that must not be uploaded beside the extensionless token files. */
export function unexpectedMetadataNames(entries: readonly { name: string; isFile: boolean }[]): string[] {
  const unexpected: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile || !/^[1-9]\d*$/.test(entry.name)) {
      unexpected.push(entry.name);
      continue;
    }
    const id = Number(entry.name);
    if (id < 1 || id > MAX_SUPPLY) unexpected.push(entry.name);
  }
  return unexpected;
}

function leaksSource(sealedText: string, token: TokenRecord, template: string): boolean {
  if (sealedText.includes('"attributes"')) return true;
  const needles = [
    token.name,
    token.description,
    ...token.attributes.flatMap((attribute) => [attribute.trait_type, String(attribute.value)]),
  ];
  for (const needle of needles) {
    if (needle.length < 4) continue;
    if (template.includes(needle)) continue;
    if (sealedText.includes(needle)) return true;
  }
  return false;
}

export function evaluateSafety(args: {
  stage: RevealStage;
  snapshot: MintSnapshot;
  prior: { milestoneId: string; revealedTokenIds: number[] } | null;
  revealedIds: readonly number[];
  sealedIds: readonly number[];
  metadataDir: string;
  collection: CollectionImport;
  approve: boolean;
  sealedImageCid: string | null;
  revealedArtCid: string | null;
  imageExtension: string | null;
  metadataDirectoryCid: string | null;
}): SafetyReport {
  const revealed = new Set(args.revealedIds);
  const sealed = new Set(args.sealedIds);
  const minted = new Set(args.snapshot.mintedTokenIds);
  const byId = new Map(args.collection.tokens.map((token) => [token.tokenId, token]));
  const checks: SafetyCheck[] = [];

  checks.push(
    check(
      "correct-contract",
      args.snapshot.contract === COLLECTION_CONTRACT,
      `Snapshot contract is ${args.snapshot.contract}.`,
    ),
  );
  checks.push(
    check(
      "correct-chain",
      args.snapshot.chainId === CHAIN_ID,
      `Snapshot chain id is ${args.snapshot.chainId}.`,
    ),
  );

  const enoughMints = args.snapshot.mintedTokenIds.length >= args.stage.mintedAtLeast;
  const expectedPrior = previousStage(args.stage.id);
  const priorOk = expectedPrior === null ? args.prior === null : args.prior?.milestoneId === expectedPrior.id;
  const milestoneDetail = !enoughMints
    ? `${args.snapshot.mintedTokenIds.length} minted tokens are below ${args.stage.mintedAtLeast}.`
    : !priorOk
      ? `This stage requires the previous release (${expectedPrior?.id ?? "none"}).`
      : `${args.snapshot.mintedTokenIds.length} minted tokens meet ${args.stage.label} (${args.stage.mintedAtLeast}).`;
  checks.push(check("correct-milestone", enoughMints && priorOk, milestoneDetail));

  const droppedPrior = (args.prior?.revealedTokenIds ?? []).filter((id) => !minted.has(id));
  checks.push(
    check(
      "verified-snapshot",
      args.snapshot.blockNumber > 0 &&
        /^0x[0-9a-f]{64}$/.test(args.snapshot.blockHash) &&
        droppedPrior.length === 0,
      droppedPrior.length === 0
        ? `Snapshot block ${args.snapshot.blockNumber} ${args.snapshot.blockHash} covers every previously revealed token.`
        : `Snapshot is missing previously revealed token ids: ${droppedPrior.join(", ")}.`,
    ),
  );

  const missingFiles: number[] = [];
  const invalidJson: number[] = [];
  const leaked = new Set<number>();
  const resealed: number[] = [];
  const imageMismatches = new Set<number>();
  const sealedCid = args.sealedImageCid ? normaliseCid(args.sealedImageCid) : null;
  const artCid = args.revealedArtCid ? normaliseCid(args.revealedArtCid) : null;
  const extension = args.imageExtension;
  const template = canonicalJson({
    description: SEALED_DESCRIPTION,
    image: sealedImageUri(sealedCid ?? "template"),
    name: SEALED_NAME,
  });

  for (let id = 1; id <= MAX_SUPPLY; id += 1) {
    const fileName = metadataFileName(id);
    let text: string;
    try {
      text = readFileSync(join(args.metadataDir, fileName), "utf8");
    } catch {
      missingFiles.push(id);
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      invalidJson.push(id);
      continue;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      invalidJson.push(id);
      continue;
    }
    const record = parsed as Record<string, unknown>;
    const token = byId.get(id);
    if (sealed.has(id)) {
      if (token && leaksSource(text, token, template)) leaked.add(id);
      if (record.attributes !== undefined) leaked.add(id);
      const expectedImage = sealedCid ? sealedImageUri(sealedCid) : null;
      if (expectedImage && record.image !== expectedImage) imageMismatches.add(id);
    }
    if (revealed.has(id)) {
      if (!token || record.name !== token.name || record.description !== token.description) {
        imageMismatches.add(id);
      } else if (canonicalJson(record.attributes ?? null) !== canonicalJson(token.attributes)) {
        imageMismatches.add(id);
      } else if (isIndividualIpfsUri(token.sourceImageField)) {
        if (record.image !== token.sourceImageField) imageMismatches.add(id);
      } else if (artCid && extension && record.image !== revealedImageUri(artCid, id, extension)) {
        imageMismatches.add(id);
      }
      if (record.attributes === undefined) imageMismatches.add(id);
    }
  }

  let unexpected: string[] = [];
  try {
    unexpected = unexpectedMetadataNames(
      readdirSync(args.metadataDir, { withFileTypes: true }).map((entry) => ({
        name: entry.name,
        isFile: entry.isFile(),
      })),
    );
  } catch {
    unexpected = ["metadata directory"];
  }
  checks.push(
    check(
      "no-unexpected-files",
      unexpected.length === 0,
      unexpected.length === 0
        ? `The metadata directory contains only extensionless token files 1 through ${MAX_SUPPLY}.`
        : `Unexpected metadata entries: ${unexpected.slice(0, 8).join(", ")}. Upload the metadata folder itself, not a parent folder, and do not add .json names.`,
    ),
  );
  checks.push(
    check(
      "no-missing-token-ids",
      missingFiles.length === 0 && args.revealedIds.length + args.sealedIds.length === MAX_SUPPLY,
      missingFiles.length === 0
        ? `All ${MAX_SUPPLY} metadata files are present.`
        : `Missing metadata for ${missingFiles.length} token ids.`,
    ),
  );
  checks.push(
    check(
      "no-missing-images",
      args.collection.status === "PASS" && args.collection.tokens.length === MAX_SUPPLY,
      args.collection.status === "PASS"
        ? "Every token id has one image and one metadata record."
        : `Collection import ${args.collection.status} with ${args.collection.issues.length} issue(s).`,
    ),
  );
  checks.push(
    check(
      "no-invalid-json",
      invalidJson.length === 0,
      invalidJson.length === 0 ? "Every metadata file is JSON." : `Invalid JSON for ${invalidJson.length} token ids.`,
    ),
  );
  checks.push(
    check(
      "no-leaked-traits",
      leaked.size === 0,
      leaked.size === 0
        ? "Sealed metadata has no attributes and does not repeat source trait strings."
        : `Sealed metadata for token ids ${[...leaked].slice(0, 12).join(", ")} includes source trait material.`,
    ),
  );

  for (const id of args.prior?.revealedTokenIds ?? []) {
    if (!revealed.has(id) || sealed.has(id)) resealed.push(id);
  }
  checks.push(
    check(
      "prior-reveals-preserved",
      resealed.length === 0,
      resealed.length === 0
        ? "Every previously revealed token stays revealed."
        : `Previously revealed token ids became sealed: ${resealed.join(", ")}.`,
    ),
  );

  const metadataCid = args.metadataDirectoryCid ? normaliseCid(args.metadataDirectoryCid) : null;
  let resolutionOk = metadataCid !== null && missingFiles.length === 0;
  if (metadataCid) {
    const base = metadataBaseUri(metadataCid);
    const sample = contractTokenUri(base, 1);
    resolutionOk = sample === `${base}1` && !sample.endsWith(".json") && base.endsWith("/");
  }
  checks.push(
    check(
      "metadata-url-resolution",
      resolutionOk && imageMismatches.size === 0,
      metadataCid
        ? `tokenURI base ipfs://${metadataCid}/ resolves to unsuffixed decimal token files.`
        : "Metadata directory CID has not been supplied yet. Upload the metadata folder, then record its CID.",
    ),
  );
  checks.push(
    check(
      "owner-approval",
      !args.stage.requiresApproval || args.approve,
      args.stage.requiresApproval
        ? args.approve
          ? `${args.stage.label} was explicitly approved by the owner.`
          : `${args.stage.label} requires --approve before it can be marked ready.`
        : "This stage does not require separate approval.",
    ),
  );
  const unresolved = unresolvedTokenIds(args.collection.tokens);
  const token307 = args.collection.tokens.find((token) => token.tokenId === 307);
  const rotjaw = Boolean(
    token307
    && token307.name === "Rotjaw"
    && token307.description === ""
    && token307.attributes.length === 1
    && token307.attributes[0]?.trait_type === "1/1"
    && String(token307.attributes[0]?.value) === "Scavengers",
  );
  checks.push(
    check(
      "unresolved-token-307",
      unresolved.length === 0,
      unresolved.length === 0
        ? rotjaw
          ? "Token 307 is Rotjaw, a confirmed Scavengers 1/1. No extra traits were added."
          : "Token 307 is not waiting on missing traits."
        : "Token 307 is still a 1/1 with no standard traits. Symesy must confirm the attributes before this release can be production-ready.",
    ),
  );
  const perTokenImages =
    args.collection.tokens.length === MAX_SUPPLY &&
    args.collection.tokens.every((token) => isIndividualIpfsUri(token.sourceImageField));
  const artworkReady = isSuppliedCid(sealedCid) && (perTokenImages || isSuppliedCid(artCid)) && imageMismatches.size === 0;
  checks.push(
    check(
      "artwork-cids",
      artworkReady,
      perTokenImages && isSuppliedCid(sealedCid)
        ? "Each token already has its own image CID. The sealed image CID is the live placeholder."
        : isSuppliedCid(sealedCid) && isSuppliedCid(artCid)
          ? "Sealed and revealed artwork CIDs were supplied."
          : "Artwork CIDs are missing. Supply them after the images are uploaded. This tool does not invent CIDs.",
    ),
  );

  return safetyReport(checks);
}
