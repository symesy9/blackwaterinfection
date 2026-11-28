import {
  CHAIN_ID,
  COLLECTION_CONTRACT,
  COLLECTION_NAME,
  MAX_SUPPLY,
  REVEAL_STAGES,
  SEALED_DESCRIPTION,
  SEALED_IMAGE_CID,
  SEALED_NAME,
  historicalStageById,
  stageById,
  type HistoricalStageId,
  type StageId,
} from "./constants.ts";
import type { SafetyCheck } from "./safety.ts";
import { sealedImageUri } from "./tokenUri.ts";
import { checklistForStages, type MilestoneChecklist } from "./adminChecklist.ts";
import type { ChecklistRecord } from "./adminRecords.ts";
import { confirmedTokenIdentity } from "./metadataOverrides.ts";

export type MilestoneStatus =
  | "not-reached"
  | "eligible"
  | "draft-prepared"
  | "blocked"
  | "ready-for-review"
  | "published-verified";

export type SupplySource = "live-chain" | "recorded-snapshot" | "unknown";

export type CheckGroups = {
  passed: SafetyCheck[];
  warnings: SafetyCheck[];
  blockers: SafetyCheck[];
};

export type ArtworkRow = {
  tokenId: number;
  verdict: "verified" | "temporary-failure" | "invalid-image";
  kind: string | null;
  bytes: number | null;
};

export type ArtworkSummary = {
  sampled: number;
  verified: number;
  temporaryFailures: number;
  invalidImageData: number;
  untested: number;
  rows: ArtworkRow[];
};

export type ProbeStatus = {
  ready: boolean;
  uploaded: false;
  detail: string;
};

export type ReleaseMilestoneId = StageId | HistoricalStageId;

export type ParsedRelease = {
  folderName: string;
  milestoneId: ReleaseMilestoneId;
  historical: boolean;
  label: string;
  mintedAtLeast: number;
  blockNumber: number;
  blockHash: string;
  evidenceNote: string | null;
  recordedSupply: number | null;
  eligibleCount: number;
  revealedCount: number;
  sealedCount: number;
  eligibleSpan: string;
  fileCount: number;
  contentHash: string;
  releasedAt: string;
  approved: boolean;
  metadataDirectoryCid: string | null;
  productionReady: boolean;
  releaseStatus: "draft" | "production-ready";
  warnings: string[];
  checks: SafetyCheck[];
  publishedVerified: boolean;
  publicationBaseUri: string | null;
  revealedIds: ReadonlySet<number>;
  sampleSealedId: number | null;
  unresolvedTokenIds: number[];
};

export type ReleaseView = Omit<ParsedRelease, "revealedIds">;

export type MilestoneView = {
  id: StageId;
  label: string;
  mintedAtLeast: number;
  status: MilestoneStatus;
  statusLabel: string;
  detail: string;
};

export type HistoryEntry =
  | {
      readable: true;
      folderName: string;
      label: string;
      milestoneId: ReleaseMilestoneId;
      historical: boolean;
      blockNumber: number;
      contentHash: string;
      releasedAt: string;
      approved: boolean;
      metadataDirectoryCid: string | null;
      onChain: "Published and verified" | "Not verified";
      releaseStatus: "draft" | "production-ready";
    }
  | {
      readable: false;
      folderName: string;
      message: string;
    };

export type AdminDashboard = {
  collectionName: string;
  contract: string;
  chainId: number;
  chainLabel: string;
  maxSupply: number;
  mintedSupply: number | null;
  supplySource: SupplySource;
  supplyDetail: string;
  currentMilestone: MilestoneView | null;
  nextMilestone: MilestoneView | null;
  progress: {
    minted: number | null;
    maxSupply: number;
    revealedInRecordedDrafts: number;
    publishedMilestones: number;
    milestoneCount: number;
  };
  lastRecordedRelease: HistoryEntry | null;
  outstanding: string[];
  milestones: MilestoneView[];
  firstReveal: ReleaseView | null;
  validation: CheckGroups;
  validationNote: string | null;
  ipfs: {
    artwork: ArtworkSummary | null;
    artworkDetail: string;
    metadataCid: string | null;
    metadataDetail: string;
    probe: ProbeStatus;
  };
  history: HistoryEntry[];
  checklists: MilestoneChecklist[];
  releases: ReleaseView[];
};

export type TokenPreview = {
  tokenId: number;
  revealStatus: "revealed" | "sealed" | "missing" | "confirmed";
  name: string;
  description: string;
  image: string | null;
  attributes: { trait_type: string; value: string }[] | null;
  validation: string;
  showArtwork: boolean;
};

const STATUS_LABEL: Record<MilestoneStatus, string> = {
  "not-reached": "Not reached",
  eligible: "Eligible",
  "draft-prepared": "Draft prepared",
  blocked: "Blocked",
  "ready-for-review": "Ready for review",
  "published-verified": "Published and verified",
};

const OPERATIONAL_CHECKS = new Set(["owner-approval", "metadata-url-resolution"]);

export function statusLabel(status: MilestoneStatus): string {
  return STATUS_LABEL[status];
}

export function formatIdSpan(ids: readonly number[]): string {
  if (ids.length === 0) return "None";
  const sorted = [...ids].sort((left, right) => left - right);
  const start = sorted[0] ?? 0;
  const contiguous = sorted.every((id, index) => id === start + index);
  if (contiguous) return `${start}–${sorted[sorted.length - 1]}`;
  return `${sorted.length} token ids, not a single range`;
}

export function classifyChecks(checks: readonly SafetyCheck[]): CheckGroups {
  const passed: SafetyCheck[] = [];
  const warnings: SafetyCheck[] = [];
  const blockers: SafetyCheck[] = [];
  for (const check of checks) {
    if (check.pass) {
      passed.push(check);
      continue;
    }
    if (OPERATIONAL_CHECKS.has(check.id) && !isHardCidFailure(check)) warnings.push(check);
    else blockers.push(check);
  }
  return { passed, warnings, blockers };
}

function isHardCidFailure(check: SafetyCheck): boolean {
  if (check.id !== "metadata-url-resolution") return false;
  return !/has not been supplied/i.test(check.detail);
}

export function deriveMilestoneStatus(args: {
  mintedAtLeast: number;
  mintedSupply: number | null;
  release: Pick<ParsedRelease, "productionReady" | "publishedVerified" | "checks"> | null;
}): MilestoneStatus {
  const groups = args.release ? classifyChecks(args.release.checks) : null;
  if (args.release && args.mintedSupply !== null && args.mintedSupply < args.mintedAtLeast) return "blocked";
  if (args.release?.productionReady) return "ready-for-review";
  if (args.release && groups && groups.blockers.length > 0) return "blocked";
  if (args.release) return "draft-prepared";
  if (args.mintedSupply !== null && args.mintedSupply >= args.mintedAtLeast) return "eligible";
  return "not-reached";
}

function milestoneDetail(status: MilestoneStatus, release: ParsedRelease | null, mintedAtLeast: number): string {
  if (status === "published-verified") return "Base URI change was verified on-chain.";
  if (status === "ready-for-review") return "Every safety check passed. Publication has not been verified on-chain.";
  if (status === "blocked" && release) return "A local release is recorded and production checks are still failing.";
  if (status === "draft-prepared") return "A local draft is recorded. Approval or the metadata CID is still open.";
  if (status === "eligible") return `Minted supply has reached ${mintedAtLeast}. No local release is recorded.`;
  return `Waiting for minted supply to reach ${mintedAtLeast}.`;
}

export function parseReleaseManifest(value: unknown, folderName: string): ParsedRelease | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Manifest is not an object." };
  }
  const record = value as Record<string, unknown>;
  const milestone = record.milestone;
  if (!milestone || typeof milestone !== "object" || Array.isArray(milestone)) {
    return { error: "Manifest is missing its milestone." };
  }
  const milestoneId = (milestone as { id?: unknown }).id;
  const stage = typeof milestoneId === "string" ? stageById(milestoneId) : null;
  const historical = typeof milestoneId === "string" ? historicalStageById(milestoneId) : null;
  if (!stage && !historical) return { error: "Manifest milestone is not one of the eight stages." };
  const snapshot = record.snapshot;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return { error: "Manifest is missing its snapshot." };
  }
  const blockNumber = (snapshot as { blockNumber?: unknown }).blockNumber;
  const blockHash = (snapshot as { blockHash?: unknown }).blockHash;
  if (typeof blockNumber !== "number" || typeof blockHash !== "string") {
    return { error: "Manifest snapshot is incomplete." };
  }
  const eligible = numberList(record.eligibleTokenIds);
  const revealed = numberList(record.revealedTokenIds);
  const sealed = numberList(record.sealedTokenIds);
  if (!eligible || !revealed || !sealed) return { error: "Manifest token id lists are incomplete." };
  if (typeof record.contentHash !== "string" || typeof record.releasedAt !== "string") {
    return { error: "Manifest is missing its content hash or preparation time." };
  }
  const checks = parseChecks(record.safety);
  if (!checks) return { error: "Manifest safety checks are missing." };
  const evidence = (snapshot as { evidence?: unknown }).evidence;
  const evidenceRecord = evidence && typeof evidence === "object" && !Array.isArray(evidence)
    ? (evidence as Record<string, unknown>)
    : null;
  const publication = publicationRecord(record.publication);
  const checksums = record.metadataChecksums;
  const fileCount = checksums && typeof checksums === "object" && !Array.isArray(checksums)
    ? Object.keys(checksums).length
    : revealed.length + sealed.length;
  const approved = Boolean(
    record.ownerApproval &&
      typeof record.ownerApproval === "object" &&
      (record.ownerApproval as { approved?: unknown }).approved === true,
  );
  const identity = stage ?? historical;
  if (!identity) return { error: "Manifest milestone is not one of the eight stages." };
  return {
    folderName,
    milestoneId: identity.id,
    historical: historical !== null,
    label: identity.label,
    mintedAtLeast: identity.mintedAtLeast,
    blockNumber,
    blockHash,
    evidenceNote: typeof evidenceRecord?.note === "string" ? evidenceRecord.note : null,
    recordedSupply: typeof evidenceRecord?.totalSupplyAtBlock === "number" ? evidenceRecord.totalSupplyAtBlock : null,
    eligibleCount: eligible.length,
    revealedCount: revealed.length,
    sealedCount: sealed.length,
    eligibleSpan: formatIdSpan(eligible),
    fileCount,
    contentHash: record.contentHash,
    releasedAt: record.releasedAt,
    approved: historical ? false : approved,
    metadataDirectoryCid: typeof record.metadataDirectoryCid === "string" ? record.metadataDirectoryCid : null,
    productionReady: historical ? false : record.productionReady === true,
    releaseStatus: historical || record.productionReady !== true ? "draft" : "production-ready",
    warnings: stringList(record.warnings),
    checks,
    publishedVerified: historical ? false : publication !== null,
    publicationBaseUri: publication?.baseUri ?? null,
    revealedIds: new Set(revealed),
    sampleSealedId: sealed.length > 0 ? Math.min(...sealed) : null,
    unresolvedTokenIds: revealed.filter((id) => id === 307 && checks.some((check) => check.id === "unresolved-token-307" && !check.pass)),
  };
}

function numberList(value: unknown): number[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "number" && Number.isInteger(item))) return null;
  return value;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseChecks(value: unknown): SafetyCheck[] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const checks = (value as { checks?: unknown }).checks;
  if (!Array.isArray(checks)) return null;
  const parsed: SafetyCheck[] = [];
  for (const check of checks) {
    if (!check || typeof check !== "object") return null;
    const item = check as { id?: unknown; pass?: unknown; detail?: unknown };
    if (typeof item.id !== "string" || typeof item.pass !== "boolean" || typeof item.detail !== "string") return null;
    parsed.push({ id: item.id, pass: item.pass, detail: item.detail });
  }
  return parsed;
}

function publicationRecord(value: unknown): { baseUri: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as { verified?: unknown; baseUri?: unknown };
  if (record.verified !== true || typeof record.baseUri !== "string" || !record.baseUri.endsWith("/")) return null;
  return { baseUri: record.baseUri };
}

export function summariseArtwork(value: unknown): ArtworkSummary | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as { counts?: unknown; results?: unknown };
  const counts = record.counts;
  if (!counts || typeof counts !== "object" || Array.isArray(counts)) return null;
  const countRecord = counts as Record<string, unknown>;
  const sampled = countNumber(countRecord.sampled);
  const verified = countNumber(countRecord.verified);
  const temporaryFailures = countNumber(countRecord.temporary_gateway_failure);
  const invalidImageData = countNumber(countRecord.invalid_image_data);
  const untested = countNumber(countRecord.untested);
  if (sampled === null || verified === null || temporaryFailures === null || invalidImageData === null || untested === null) {
    return null;
  }
  const rows: ArtworkRow[] = [];
  if (Array.isArray(record.results)) {
    for (const result of record.results) {
      if (!result || typeof result !== "object") continue;
      const item = result as { tokenId?: unknown; verdict?: unknown; attempts?: unknown };
      if (typeof item.tokenId !== "number") continue;
      const verdict = artworkVerdict(item.verdict);
      if (!verdict) continue;
      const verifiedAttempt = Array.isArray(item.attempts)
        ? item.attempts.find((attempt) => attempt && typeof attempt === "object" && (attempt as { outcome?: unknown }).outcome === "verified")
        : null;
      rows.push({
        tokenId: item.tokenId,
        verdict,
        kind: verifiedAttempt && typeof (verifiedAttempt as { kind?: unknown }).kind === "string"
          ? (verifiedAttempt as { kind: string }).kind
          : null,
        bytes: verifiedAttempt && typeof (verifiedAttempt as { bytes?: unknown }).bytes === "number"
          ? (verifiedAttempt as { bytes: number }).bytes
          : null,
      });
    }
  }
  return { sampled, verified, temporaryFailures, invalidImageData, untested, rows };
}

function countNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function artworkVerdict(value: unknown): ArtworkRow["verdict"] | null {
  if (value === "verified") return "verified";
  if (value === "temporary_gateway_failure" || value === "gateway_blocked") return "temporary-failure";
  if (value === "invalid_image_data") return "invalid-image";
  return null;
}

export function localProbeStatus(ready: boolean): ProbeStatus {
  return ready
    ? {
        ready: true,
        uploaded: false,
        detail: "Local files 1 and 2 are ready. The fixture has not been uploaded.",
      }
    : {
        ready: false,
        uploaded: false,
        detail: "The local directory probe files were not found. Nothing has been uploaded.",
      };
}

export function buildAdminDashboard(args: {
  mintedSupply: number | null;
  supplySource: SupplySource;
  supplyDetail: string;
  releases: readonly ParsedRelease[];
  artwork: ArtworkSummary | null;
  probe: ProbeStatus;
  unreadable?: readonly { folderName: string; message: string }[];
  records?: readonly ChecklistRecord[];
}): AdminDashboard {
  const byStage = new Map<StageId, ParsedRelease>();
  for (const release of args.releases) {
    if (release.historical) continue;
    const stage = stageById(release.milestoneId);
    if (!stage) continue;
    const existing = byStage.get(stage.id);
    if (!existing || release.releasedAt >= existing.releasedAt) byStage.set(stage.id, release);
  }
  const milestones: MilestoneView[] = REVEAL_STAGES.map((stage) => {
    const release = byStage.get(stage.id) ?? null;
    const status = deriveMilestoneStatus({
      mintedAtLeast: stage.mintedAtLeast,
      mintedSupply: args.mintedSupply,
      release,
    });
    return {
      id: stage.id,
      label: stage.label,
      mintedAtLeast: stage.mintedAtLeast,
      status,
      statusLabel: statusLabel(status),
      detail: milestoneDetail(status, release, stage.mintedAtLeast),
    };
  });
  const currentMilestone = milestones.find((stage) => stage.status !== "not-reached" && stage.status !== "published-verified")
    ?? null;
  const currentIndex = currentMilestone ? milestones.findIndex((stage) => stage.id === currentMilestone.id) : -1;
  const nextMilestone = currentIndex >= 0 ? milestones[currentIndex + 1] ?? null : milestones[0] ?? null;
  const first = byStage.get(REVEAL_STAGES[0].id) ?? null;
  const validation = classifyChecks(first?.checks ?? []);
  const history = [
    ...historyEntries(args.releases),
    ...(args.unreadable ?? []).map((entry) => ({
      readable: false as const,
      folderName: entry.folderName,
      message: entry.message,
    })),
  ];
  const lastRecordedRelease = [...history].reverse().find((entry) => entry.readable) ?? history[0] ?? null;
  const outstanding = [
    ...validation.blockers.map((check) => check.detail),
    ...validation.warnings.map((check) => check.detail),
  ];
  const revealedInRecordedDrafts = first?.revealedCount ?? 0;
  return {
    collectionName: COLLECTION_NAME,
    contract: COLLECTION_CONTRACT,
    chainId: CHAIN_ID,
    chainLabel: "Ethereum mainnet",
    maxSupply: MAX_SUPPLY,
    mintedSupply: args.mintedSupply,
    supplySource: args.supplySource,
    supplyDetail: args.supplyDetail,
    currentMilestone,
    nextMilestone: nextMilestone?.id === currentMilestone?.id ? null : nextMilestone,
    progress: {
      minted: args.mintedSupply,
      maxSupply: MAX_SUPPLY,
      revealedInRecordedDrafts,
      publishedMilestones: milestones.filter((stage) => stage.status === "published-verified").length,
      milestoneCount: milestones.length,
    },
    lastRecordedRelease,
    outstanding,
    milestones,
    firstReveal: first ? publicRelease(first) : null,
    validation,
    validationNote: validation.blockers.some((check) => check.id === "unresolved-token-307")
      ? "Token 307 is an unresolved blocker. This release cannot be marked production-ready until Symesy confirms its traits."
      : null,
    ipfs: {
      artwork: args.artwork,
      artworkDetail: args.artwork
        ? "Sample results from a read-only gateway check. A timeout is not proof that an image is missing."
        : "No artwork sample has been recorded.",
      metadataCid: first?.metadataDirectoryCid ?? null,
      metadataDetail: first?.metadataDirectoryCid
        ? "Metadata directory CID is recorded on the local manifest."
        : "Metadata directory CID is not recorded. The folder has not been uploaded.",
      probe: args.probe,
    },
    history,
    releases: REVEAL_STAGES.flatMap((stage) => {
      const release = byStage.get(stage.id);
      return release ? [publicRelease(release)] : [];
    }),
    checklists: checklistForStages({
      mintedSupply: args.mintedSupply,
      releases: new Map(REVEAL_STAGES.map((stage) => [stage.id, byStage.get(stage.id) ?? null])),
      artwork: args.artwork,
      records: new Map((args.records ?? []).map((record) => [record.milestoneId, record])),
    }),
  };
}

function publicRelease(release: ParsedRelease): ReleaseView {
  const { revealedIds, ...view } = release;
  void revealedIds;
  return view;
}

function historyEntries(releases: readonly ParsedRelease[]): HistoryEntry[] {
  return [...releases]
    .sort((left, right) => stageOrder(left.milestoneId) - stageOrder(right.milestoneId) || left.releasedAt.localeCompare(right.releasedAt))
    .map((release) => ({
      readable: true as const,
      folderName: release.folderName,
      label: release.label,
      milestoneId: release.milestoneId,
      historical: release.historical,
      blockNumber: release.blockNumber,
      contentHash: release.contentHash,
      releasedAt: release.releasedAt,
      approved: release.approved,
      metadataDirectoryCid: release.metadataDirectoryCid,
      onChain: "Not verified",
      releaseStatus: release.releaseStatus,
    }));
}

function stageOrder(id: ReleaseMilestoneId): number {
  const index = REVEAL_STAGES.findIndex((stage) => stage.id === id);
  return index < 0 ? -1 : index;
}

export function presentToken(args: {
  tokenId: number;
  release: ParsedRelease | null;
  metadata: unknown;
}): TokenPreview {
  if (!args.release) {
    const confirmed = confirmedTokenIdentity(args.tokenId);
    if (confirmed) {
      return {
        tokenId: args.tokenId,
        revealStatus: "confirmed",
        name: confirmed.name,
        description: "",
        image: null,
        attributes: confirmed.classification ? [confirmed.classification] : null,
        validation: "Confirmed identity. This Rat is not in a production release yet.",
        showArtwork: false,
      };
    }
    return {
      tokenId: args.tokenId,
      revealStatus: "missing",
      name: "No release",
      description: "No local release is available for this token.",
      image: null,
      attributes: null,
      validation: "No metadata file was opened.",
      showArtwork: false,
    };
  }
  const revealed = args.release.revealedIds.has(args.tokenId);
  if (!revealed) {
    return {
      tokenId: args.tokenId,
      revealStatus: "sealed",
      name: SEALED_NAME,
      description: SEALED_DESCRIPTION,
      image: sealedImageUri(SEALED_IMAGE_CID),
      attributes: null,
      validation: "Sealed. Source name, artwork, and traits are not loaded.",
      showArtwork: false,
    };
  }
  const record = args.metadata && typeof args.metadata === "object" && !Array.isArray(args.metadata)
    ? (args.metadata as Record<string, unknown>)
    : null;
  const unresolved = args.release.unresolvedTokenIds.includes(args.tokenId);
  return {
    tokenId: args.tokenId,
    revealStatus: "revealed",
    name: typeof record?.name === "string" ? record.name : "Unreadable metadata",
    description: typeof record?.description === "string" ? record.description : "",
    image: typeof record?.image === "string" ? record.image : null,
    attributes: attributeList(record?.attributes),
    validation: unresolved
      ? "Unresolved metadata. Traits are not confirmed, so this token blocks production readiness."
      : "Revealed in the local draft.",
    showArtwork: typeof record?.image === "string",
  };
}

function attributeList(value: unknown): { trait_type: string; value: string }[] | null {
  if (!Array.isArray(value)) return null;
  const attributes: { trait_type: string; value: string }[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const trait = item as { trait_type?: unknown; value?: unknown };
    if (typeof trait.trait_type !== "string" || typeof trait.value !== "string") continue;
    attributes.push({ trait_type: trait.trait_type, value: trait.value });
  }
  return attributes;
}

export function recordedSupply(releases: readonly ParsedRelease[]): number | null {
  const firstId = REVEAL_STAGES[0]?.id;
  const first = releases.find((release) => !release.historical && release.milestoneId === firstId);
  if (!first) return null;
  return first.recordedSupply ?? first.eligibleCount;
}
