import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalJson } from "./canonicalJson.ts";
import { normaliseCid } from "./cid.ts";
import {
  COLLECTION_CONTRACT,
  CHAIN_ID,
  MAX_SUPPLY,
  REVEALED_ART_CID_PLACEHOLDER,
  SEALED_DESCRIPTION,
  SEALED_IMAGE_CID_PLACEHOLDER,
  SEALED_NAME,
  allTokenIds,
  previousStage,
  stageById,
  type StageId,
} from "./constants.ts";
import { releaseContentHash, sha256 } from "./hash.ts";
import { importCollection, type CollectionImport, type ValidationIssue } from "./importCollection.ts";
import { assertLocalOutputPath } from "./paths.ts";
import { evaluateSafety, type SafetyReport } from "./safety.ts";
import { parseMintSnapshot, type MintSnapshot } from "./snapshot.ts";
import { revealedImageUri, sealedImageUri } from "./tokenUri.ts";

export type PriorRelease = {
  milestoneId: StageId;
  revealedTokenIds: number[];
  contentHash: string;
};

export type ReleaseManifest = {
  version: 1;
  collectionContract: string;
  chainId: number;
  milestone: { id: StageId; label: string; mintedAtLeast: number };
  snapshot: {
    source: MintSnapshot["source"];
    blockNumber: number;
    blockHash: string;
  };
  eligibleTokenIds: number[];
  revealedTokenIds: number[];
  sealedTokenIds: number[];
  metadataDirectory: "metadata";
  metadataChecksums: Record<string, string>;
  contentHash: string;
  priorReleaseContentHash: string | null;
  priorMilestoneId: StageId | null;
  priorRevealedTokenIds: number[];
  artwork: {
    sealedImageCid: string | null;
    revealedArtCid: string | null;
    revealedArtExtension: string | null;
  };
  metadataDirectoryCid: string | null;
  tokenUri: {
    rule: string;
    expectedBaseUriShape: "ipfs://<metadata-directory-cid>/";
  };
  releasedAt: string;
  ownerApproval: { approved: true } | null;
  /** Present on manifests written when only the 527 release asked for approval. */
  initialApproval?: { approved: true } | null;
  validation: { status: "PASS" | "FAIL"; issues: ValidationIssue[] };
  safety: SafetyReport;
  productionReady: boolean;
};

export type ReleaseOutcome = {
  status: "PASS" | "FAIL";
  productionReady: boolean;
  outDir: string;
  manifest: ReleaseManifest | null;
  message: string;
};

const TOKEN_URI_RULE =
  "ERC721SeaDrop: if baseURI ends with /, tokenURI is baseURI plus the decimal token id and no .json suffix. Otherwise every existing token returns the baseURI unchanged.";

const RELEASED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export function unionTokenIds(groups: readonly (readonly number[])[]): number[] {
  const ids = new Set<number>();
  for (const group of groups) {
    for (const id of group) ids.add(id);
  }
  return [...ids].sort((a, b) => a - b);
}

export function readPriorRelease(filePath: string): { prior: PriorRelease | null; message: string | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  } catch {
    return { prior: null, message: `Previous release manifest cannot be read: ${filePath}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { prior: null, message: "Previous release manifest is not an object." };
  }
  const record = parsed as Partial<ReleaseManifest>;
  const milestoneId = record.milestone?.id;
  const stage = milestoneId ? stageById(milestoneId) : null;
  if (!stage || !Array.isArray(record.revealedTokenIds) || typeof record.contentHash !== "string") {
    return { prior: null, message: "Previous release manifest is missing milestone, reveals, or content hash." };
  }
  if (record.collectionContract !== COLLECTION_CONTRACT || record.chainId !== CHAIN_ID) {
    return { prior: null, message: "Previous release is for a different contract or chain." };
  }
  return {
    prior: {
      milestoneId: stage.id,
      revealedTokenIds: [...record.revealedTokenIds].sort((a, b) => a - b),
      contentHash: record.contentHash,
    },
    message: null,
  };
}

function sealedDocument(imageCid: string): Record<string, unknown> {
  return {
    name: SEALED_NAME,
    description: SEALED_DESCRIPTION,
    image: sealedImageUri(imageCid),
  };
}

function revealedDocument(token: CollectionImport["tokens"][number], artCid: string, extension: string): Record<string, unknown> {
  return {
    name: token.name,
    description: token.description,
    image: revealedImageUri(artCid, token.tokenId, extension),
    attributes: token.attributes,
    ...token.extra,
  };
}

function writeRejection(outDir: string, message: string, issues: ValidationIssue[]): ReleaseOutcome {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, "rejected.json"),
    canonicalJson({ status: "FAIL", message, issues }),
  );
  return { status: "FAIL", productionReady: false, outDir, manifest: null, message };
}

export function createRelease(options: {
  repoRoot: string;
  outDir: string;
  stageId: string;
  snapshot: unknown;
  imagesDir: string;
  metadataDir?: string;
  csvPath?: string;
  priorManifestPath?: string;
  approve?: boolean;
  sealedImageCid?: string;
  revealedArtCid?: string;
  metadataDirectoryCid?: string;
  releasedAt: string;
}): ReleaseOutcome {
  assertLocalOutputPath(options.repoRoot, options.outDir);
  if (!RELEASED_AT.test(options.releasedAt)) {
    return writeRejection(options.outDir, "releasedAt must be an ISO timestamp ending in Z.", []);
  }
  const stage = stageById(options.stageId);
  if (!stage) {
    return writeRejection(options.outDir, `Unknown stage ${options.stageId}.`, []);
  }
  const parsed = parseMintSnapshot(options.snapshot);
  if (!parsed.snapshot) {
    return writeRejection(
      options.outDir,
      parsed.issues.map((item) => item.message).join(" "),
      parsed.issues.map((item) => ({ code: item.code, message: item.message })),
    );
  }
  const snapshot = parsed.snapshot;
  if (snapshot.mintedTokenIds.length < stage.mintedAtLeast) {
    return writeRejection(
      options.outDir,
      `${snapshot.mintedTokenIds.length} minted tokens do not reach ${stage.label} (${stage.mintedAtLeast}).`,
      [],
    );
  }

  let prior: PriorRelease | null = null;
  const expectedPrior = previousStage(stage.id);
  if (options.priorManifestPath) {
    const loaded = readPriorRelease(options.priorManifestPath);
    if (!loaded.prior) return writeRejection(options.outDir, loaded.message ?? "Invalid previous release.", []);
    prior = loaded.prior;
  }
  if (expectedPrior === null && prior) {
    return writeRejection(options.outDir, "The initial release cannot follow an earlier reveal.", []);
  }
  if (expectedPrior && prior?.milestoneId !== expectedPrior.id) {
    return writeRejection(
      options.outDir,
      `Stage ${stage.id} must follow ${expectedPrior.id}.`,
      [],
    );
  }

  const collection = importCollection({
    imagesDir: options.imagesDir,
    metadataDir: options.metadataDir,
    csvPath: options.csvPath,
  });
  if (collection.status !== "PASS" || !collection.imageExtension) {
    return writeRejection(options.outDir, "Collection import failed. Original files were not modified.", collection.issues);
  }

  const revealedTokenIds = unionTokenIds([snapshot.mintedTokenIds, prior?.revealedTokenIds ?? []]);
  const revealed = new Set(revealedTokenIds);
  const sealedTokenIds = allTokenIds().filter((id) => !revealed.has(id));
  const sealedCid = options.sealedImageCid ? normaliseCid(options.sealedImageCid) : null;
  const artCid = options.revealedArtCid ? normaliseCid(options.revealedArtCid) : null;
  const metadataCid = options.metadataDirectoryCid ? normaliseCid(options.metadataDirectoryCid) : null;
  const byId = new Map(collection.tokens.map((token) => [token.tokenId, token]));

  const metadataDir = join(options.outDir, "metadata");
  mkdirSync(metadataDir, { recursive: true });
  const checksums: Record<string, string> = {};
  for (const id of allTokenIds()) {
    const token = byId.get(id);
    if (!token) {
      return writeRejection(options.outDir, `Token ${id} disappeared after a passing import.`, []);
    }
    const document = revealed.has(id)
      ? revealedDocument(token, artCid ?? REVEALED_ART_CID_PLACEHOLDER, collection.imageExtension)
      : sealedDocument(sealedCid ?? SEALED_IMAGE_CID_PLACEHOLDER);
    const text = canonicalJson(document);
    writeFileSync(join(metadataDir, String(id)), text);
    checksums[String(id)] = sha256(text);
  }

  const safety = evaluateSafety({
    stage,
    snapshot,
    prior,
    revealedIds: revealedTokenIds,
    sealedIds: sealedTokenIds,
    metadataDir,
    collection,
    approve: options.approve === true,
    sealedImageCid: sealedCid,
    revealedArtCid: artCid,
    imageExtension: collection.imageExtension,
    metadataDirectoryCid: metadataCid,
  });

  const manifest: ReleaseManifest = {
    version: 1,
    collectionContract: COLLECTION_CONTRACT,
    chainId: CHAIN_ID,
    milestone: { id: stage.id, label: stage.label, mintedAtLeast: stage.mintedAtLeast },
    snapshot: {
      source: snapshot.source,
      blockNumber: snapshot.blockNumber,
      blockHash: snapshot.blockHash,
    },
    eligibleTokenIds: snapshot.mintedTokenIds,
    revealedTokenIds,
    sealedTokenIds,
    metadataDirectory: "metadata",
    metadataChecksums: checksums,
    contentHash: releaseContentHash(checksums),
    priorReleaseContentHash: prior?.contentHash ?? null,
    priorMilestoneId: prior?.milestoneId ?? null,
    priorRevealedTokenIds: prior?.revealedTokenIds ?? [],
    artwork: {
      sealedImageCid: sealedCid,
      revealedArtCid: artCid,
      revealedArtExtension: collection.imageExtension,
    },
    metadataDirectoryCid: metadataCid,
    tokenUri: {
      rule: TOKEN_URI_RULE,
      expectedBaseUriShape: "ipfs://<metadata-directory-cid>/",
    },
    releasedAt: options.releasedAt,
    ownerApproval: stage.requiresApproval && options.approve ? { approved: true } : null,
    validation: { status: "PASS", issues: [] },
    safety,
    productionReady: safety.status === "PASS",
  };
  writeFileSync(join(options.outDir, "manifest.json"), canonicalJson(manifest));
  writeFileSync(join(options.outDir, "safety-report.json"), canonicalJson(safety));
  writeFileSync(
    join(options.outDir, "validation-report.json"),
    canonicalJson({ status: "PASS", tokenCount: MAX_SUPPLY, issues: [] }),
  );

  return {
    status: safety.status,
    productionReady: manifest.productionReady,
    outDir: options.outDir,
    manifest,
    message: manifest.productionReady
      ? `${stage.label} is ready to review. Uploading and setBaseURI stay manual.`
      : `${stage.label} was prepared but is not production-ready. Read safety-report.json.`,
  };
}

export function applyArtworkCids(options: {
  repoRoot: string;
  outDir: string;
  imagesDir: string;
  metadataDir?: string;
  csvPath?: string;
  sealedImageCid?: string;
  revealedArtCid?: string;
  metadataDirectoryCid?: string;
}): ReleaseOutcome {
  assertLocalOutputPath(options.repoRoot, options.outDir);
  const existing = reloadRelease(options.outDir);
  const stage = stageById(existing.milestone.id);
  if (!stage) {
    return { status: "FAIL", productionReady: false, outDir: options.outDir, manifest: null, message: "Release stage is invalid." };
  }
  const collection = importCollection({
    imagesDir: options.imagesDir,
    metadataDir: options.metadataDir,
    csvPath: options.csvPath,
  });
  if (collection.status !== "PASS" || !collection.imageExtension) {
    return writeRejection(options.outDir, "Collection import failed. Release files were left unchanged.", collection.issues);
  }
  if (collection.imageExtension !== existing.artwork.revealedArtExtension) {
    return writeRejection(options.outDir, "Image extension does not match the prepared release.", []);
  }

  const sealedCid = options.sealedImageCid
    ? normaliseCid(options.sealedImageCid)
    : existing.artwork.sealedImageCid;
  const artCid = options.revealedArtCid
    ? normaliseCid(options.revealedArtCid)
    : existing.artwork.revealedArtCid;
  const metadataCid = options.metadataDirectoryCid
    ? normaliseCid(options.metadataDirectoryCid)
    : existing.metadataDirectoryCid;
  if (options.sealedImageCid && !sealedCid) {
    return writeRejection(options.outDir, "Sealed image CID is not a CID. No CID was invented.", []);
  }
  if (options.revealedArtCid && !artCid) {
    return writeRejection(options.outDir, "Revealed artwork CID is not a CID. No CID was invented.", []);
  }
  if (options.metadataDirectoryCid && !metadataCid) {
    return writeRejection(options.outDir, "Metadata directory CID is not a CID. No CID was invented.", []);
  }

  const revealed = new Set(existing.revealedTokenIds);
  const byId = new Map(collection.tokens.map((token) => [token.tokenId, token]));
  const metadataDir = join(options.outDir, "metadata");
  const checksums: Record<string, string> = {};
  for (const id of allTokenIds()) {
    const token = byId.get(id);
    if (!token) {
      return writeRejection(options.outDir, `Token ${id} is missing from the collection import.`, []);
    }
    const document = revealed.has(id)
      ? revealedDocument(token, artCid ?? REVEALED_ART_CID_PLACEHOLDER, collection.imageExtension)
      : sealedDocument(sealedCid ?? SEALED_IMAGE_CID_PLACEHOLDER);
    const text = canonicalJson(document);
    writeFileSync(join(metadataDir, String(id)), text);
    checksums[String(id)] = sha256(text);
  }

  const snapshot: MintSnapshot = {
    version: 1,
    source: existing.snapshot.source,
    contract: existing.collectionContract,
    chainId: existing.chainId,
    blockNumber: existing.snapshot.blockNumber,
    blockHash: existing.snapshot.blockHash,
    mintedTokenIds: existing.eligibleTokenIds,
  };
  const prior = existing.priorMilestoneId
    ? {
        milestoneId: existing.priorMilestoneId,
        revealedTokenIds: existing.priorRevealedTokenIds,
        contentHash: existing.priorReleaseContentHash ?? "",
      }
    : null;
  const safety = evaluateSafety({
    stage,
    snapshot,
    prior,
    revealedIds: existing.revealedTokenIds,
    sealedIds: existing.sealedTokenIds,
    metadataDir,
    collection,
    approve: existing.ownerApproval?.approved === true || existing.initialApproval?.approved === true,
    sealedImageCid: sealedCid,
    revealedArtCid: artCid,
    imageExtension: collection.imageExtension,
    metadataDirectoryCid: metadataCid,
  });
  const manifest: ReleaseManifest = {
    ...existing,
    metadataChecksums: checksums,
    contentHash: releaseContentHash(checksums),
    artwork: {
      sealedImageCid: sealedCid,
      revealedArtCid: artCid,
      revealedArtExtension: collection.imageExtension,
    },
    metadataDirectoryCid: metadataCid,
    safety,
    productionReady: safety.status === "PASS",
  };
  writeFileSync(join(options.outDir, "manifest.json"), canonicalJson(manifest));
  writeFileSync(join(options.outDir, "safety-report.json"), canonicalJson(safety));
  return {
    status: safety.status,
    productionReady: manifest.productionReady,
    outDir: options.outDir,
    manifest,
    message: manifest.productionReady
      ? "Release matches the contract tokenURI format and is ready for manual publication."
      : "CIDs were recorded, but the release is not production-ready.",
  };
}

export function reloadRelease(outDir: string): ReleaseManifest {
  const parsed = JSON.parse(readFileSync(join(outDir, "manifest.json"), "utf8")) as ReleaseManifest;
  return parsed;
}

export function recheckRelease(options: {
  repoRoot: string;
  outDir: string;
  imagesDir: string;
  metadataDir?: string;
  csvPath?: string;
}): ReleaseOutcome {
  assertLocalOutputPath(options.repoRoot, options.outDir);
  const existing = reloadRelease(options.outDir);
  const stage = stageById(existing.milestone.id);
  if (!stage) {
    return {
      status: "FAIL",
      productionReady: false,
      outDir: options.outDir,
      manifest: null,
      message: "Release stage is invalid.",
    };
  }
  const collection = importCollection({
    imagesDir: options.imagesDir,
    metadataDir: options.metadataDir,
    csvPath: options.csvPath,
  });
  const snapshot: MintSnapshot = {
    version: 1,
    source: existing.snapshot.source,
    contract: existing.collectionContract,
    chainId: existing.chainId,
    blockNumber: existing.snapshot.blockNumber,
    blockHash: existing.snapshot.blockHash,
    mintedTokenIds: existing.eligibleTokenIds,
  };
  const prior = existing.priorMilestoneId
    ? {
        milestoneId: existing.priorMilestoneId,
        revealedTokenIds: existing.priorRevealedTokenIds,
        contentHash: existing.priorReleaseContentHash ?? "",
      }
    : null;
  const safety = evaluateSafety({
    stage,
    snapshot,
    prior,
    revealedIds: existing.revealedTokenIds,
    sealedIds: existing.sealedTokenIds,
    metadataDir: join(options.outDir, "metadata"),
    collection,
    approve: existing.ownerApproval?.approved === true || existing.initialApproval?.approved === true,
    sealedImageCid: existing.artwork.sealedImageCid,
    revealedArtCid: existing.artwork.revealedArtCid,
    imageExtension: collection.imageExtension ?? existing.artwork.revealedArtExtension,
    metadataDirectoryCid: existing.metadataDirectoryCid,
  });
  const manifest: ReleaseManifest = {
    ...existing,
    validation: { status: collection.status, issues: collection.issues },
    safety,
    productionReady: safety.status === "PASS",
  };
  writeFileSync(join(options.outDir, "manifest.json"), canonicalJson(manifest));
  writeFileSync(join(options.outDir, "safety-report.json"), canonicalJson(safety));
  return {
    status: safety.status,
    productionReady: manifest.productionReady,
    outDir: options.outDir,
    manifest,
    message: manifest.productionReady ? "Safety PASS" : "Safety FAIL",
  };
}
