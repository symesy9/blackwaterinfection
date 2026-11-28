import { REVEAL_STAGES, type StageId } from "./constants.ts";
import type { ChecklistRecord, VerificationResult } from "./adminRecords.ts";
import { emptyRecord } from "./adminRecords.ts";

export type ChecklistState = "complete" | "pending" | "blocked" | "not-applicable";

export type ChecklistGroup = "completed" | "awaiting-symesy" | "verification" | "not-performed";

export type ChecklistStep = {
  id: string;
  title: string;
  state: ChecklistState;
  stateLabel: "Complete" | "Pending" | "Blocked" | "Not applicable";
  group: ChecklistGroup;
  detail: string;
};

export type MilestoneChecklist = {
  milestoneId: StageId;
  label: string;
  mintedAtLeast: number;
  steps: ChecklistStep[];
  token307Blocked: boolean;
  notes: ChecklistRecord["notes"];
  history: ChecklistRecord["history"];
};

type ReleaseEvidence = {
  blockNumber: number;
  blockHash: string;
  eligibleCount: number;
  fileCount: number;
  approved: boolean;
  checks: readonly { id: string; pass: boolean }[];
  unresolvedTokenIds: readonly number[];
};

type ArtworkEvidence = {
  verified: number;
  temporaryFailures: number;
  invalidImageData: number;
  untested: number;
} | null;

const STATE_LABEL: Record<ChecklistState, ChecklistStep["stateLabel"]> = {
  complete: "Complete",
  pending: "Pending",
  blocked: "Blocked",
  "not-applicable": "Not applicable",
};

export function buildMilestoneChecklist(args: {
  milestoneId: StageId;
  mintedSupply: number | null;
  release: ReleaseEvidence | null;
  artwork: ArtworkEvidence;
  record: ChecklistRecord;
}): MilestoneChecklist {
  const stage = REVEAL_STAGES.find((item) => item.id === args.milestoneId);
  if (!stage) throw new Error("Unknown milestone.");
  const reached = args.mintedSupply !== null && args.mintedSupply >= stage.mintedAtLeast;
  const token307Blocked = Boolean(args.release && checkFailed(args.release, "unresolved-token-307"));
  const dormant = !reached && !args.release;
  const steps = dormant
    ? dormantSteps(stage.mintedAtLeast)
    : activeSteps(stage.mintedAtLeast, args.release, args.artwork, args.record, token307Blocked);
  return {
    milestoneId: stage.id,
    label: stage.label,
    mintedAtLeast: stage.mintedAtLeast,
    steps,
    token307Blocked,
    notes: args.record.notes,
    history: args.record.history,
  };
}

function dormantSteps(mintedAtLeast: number): ChecklistStep[] {
  const detail = `Not applicable until minted supply reaches ${mintedAtLeast}.`;
  return TITLES.map((item) => step(item.id, item.title, "not-applicable", "not-performed", detail));
}

function activeSteps(
  mintedAtLeast: number,
  release: ReleaseEvidence | null,
  artwork: ArtworkEvidence,
  record: ChecklistRecord,
  token307Blocked: boolean,
): ChecklistStep[] {
  const snapshotPass = release ? checkPassed(release, "verified-snapshot") : false;
  const milestonePass = release ? checkPassed(release, "correct-milestone") : false;
  const hashOk = Boolean(release && release.blockNumber > 0 && /^0x[0-9a-fA-F]{64}$/.test(release.blockHash));
  const correctionsBlocked = token307Blocked;
  const validationBlocked = release ? failedSafety(release) : false;
  return [
    step(
      "snapshot",
      "Historical mint snapshot verified",
      !release ? "pending" : hashOk && snapshotPass ? "complete" : snapshotPass ? "pending" : "blocked",
      "verification",
      !release
        ? "No snapshot has been recorded for this milestone."
        : hashOk && snapshotPass
          ? `Snapshot block ${release.blockNumber} is recorded and the snapshot check passed.`
          : "The snapshot check has not passed.",
    ),
    step(
      "eligible-ids",
      "Eligible token IDs verified",
      !release ? "pending" : snapshotPass && milestonePass && release.eligibleCount >= mintedAtLeast ? "complete" : "blocked",
      "verification",
      !release
        ? "Eligible token ids have not been verified."
        : snapshotPass && milestonePass && release.eligibleCount >= mintedAtLeast
          ? `${release.eligibleCount} minted token ids meet this milestone.`
          : "The minted token list does not satisfy this milestone.",
    ),
    step(
      "corrections",
      "Metadata corrections confirmed",
      !release ? "pending" : correctionsBlocked ? "blocked" : checkPassed(release, "unresolved-token-307") || !hasCheck(release, "unresolved-token-307") ? "complete" : "pending",
      correctionsBlocked ? "awaiting-symesy" : "verification",
      correctionsBlocked
        ? "Token 307 still has no confirmed traits. Enter them through the metadata override file, then regenerate the release."
        : "Token 307 is not blocking this release.",
    ),
    step(
      "generated",
      "Metadata generated",
      !release ? "pending" : release.fileCount === 4444 ? "complete" : "blocked",
      "verification",
      !release ? "No metadata directory has been generated." : release.fileCount === 4444 ? "4,444 metadata files are recorded." : `${release.fileCount} files are recorded. 4,444 are required.`,
    ),
    step(
      "validation",
      "Metadata validation passed",
      !release ? "pending" : validationBlocked ? "blocked" : "complete",
      validationBlocked && token307Blocked ? "awaiting-symesy" : "verification",
      !release
        ? "Validation has not been run."
        : validationBlocked
          ? "A safety check is still failing. A note cannot mark this complete."
          : "The metadata safety checks passed.",
    ),
    artworkStep(artwork),
    verificationStep(
      "probe",
      "IPFS directory probe verified",
      record.probeCheck,
      "The local probe files are not an upload. A gateway check has not passed.",
    ),
    step(
      "uploaded",
      "Final metadata uploaded to IPFS",
      record.metadataCheck?.outcome === "passed" ? "complete" : "pending",
      "not-performed",
      record.metadataCheck?.outcome === "passed"
        ? "Gateway bytes matched the local metadata files."
        : record.notes.metadataDirectoryCid
          ? "A directory CID is recorded. Recording it does not prove the upload."
          : "The metadata directory has not been uploaded from this admin.",
    ),
    verificationStep(
      "uploaded-verified",
      "Uploaded metadata verified",
      record.metadataCheck,
      "No gateway comparison has been completed.",
    ),
    step(
      "approval",
      "Owner approval recorded",
      release?.approved ? "complete" : "pending",
      "not-performed",
      release?.approved
        ? "Approval is recorded on the release manifest."
        : "Approval has not been recorded. This screen cannot approve a release.",
    ),
    step(
      "transaction",
      "Contract transaction confirmed",
      "pending",
      "not-performed",
      record.notes.transactionHash
        ? "A transaction hash is recorded. It has not been confirmed on-chain."
        : "No contract transaction has been confirmed.",
    ),
    step(
      "on-chain",
      "On-chain metadata verified",
      "pending",
      "verification",
      "Token URI has not been read back from Ethereum after a base URI change.",
    ),
    step(
      "marketplace",
      "Marketplace metadata checked",
      "not-applicable",
      "not-performed",
      "Marketplace checks apply after on-chain metadata is verified.",
    ),
  ];
}

function artworkStep(artwork: ArtworkEvidence): ChecklistStep {
  if (artwork && artwork.invalidImageData > 0) {
    return step("artwork", "Artwork availability confirmed", "blocked", "verification", "A sampled image was returned but was not valid image data.");
  }
  if (artwork && artwork.untested === 0 && artwork.temporaryFailures === 0 && artwork.verified > 0) {
    return step("artwork", "Artwork availability confirmed", "complete", "verification", "The recorded artwork sample has no remaining timeouts or untested files.");
  }
  const detail = artwork
    ? `${artwork.verified} images verified, ${artwork.temporaryFailures} gateway timeouts, ${artwork.untested.toLocaleString("en-US")} untested. A timeout is not proof an image is missing.`
    : "No artwork sample has been recorded.";
  return step("artwork", "Artwork availability confirmed", "pending", "verification", detail);
}

function verificationStep(
  id: string,
  title: string,
  result: VerificationResult | null,
  pendingDetail: string,
): ChecklistStep {
  if (!result) return step(id, title, "pending", "verification", pendingDetail);
  if (result.outcome === "passed") return step(id, title, "complete", "completed", result.summary);
  if (result.outcome === "failed") return step(id, title, "blocked", "verification", result.summary);
  return step(id, title, "pending", "verification", result.summary);
}

function step(
  id: string,
  title: string,
  state: ChecklistState,
  group: ChecklistGroup,
  detail: string,
): ChecklistStep {
  const resolvedGroup: ChecklistGroup = state === "complete" ? "completed" : state === "not-applicable" ? "not-performed" : group;
  return { id, title, state, stateLabel: STATE_LABEL[state], group: resolvedGroup, detail };
}

const TITLES: { id: string; title: string }[] = [
  { id: "snapshot", title: "Historical mint snapshot verified" },
  { id: "eligible-ids", title: "Eligible token IDs verified" },
  { id: "corrections", title: "Metadata corrections confirmed" },
  { id: "generated", title: "Metadata generated" },
  { id: "validation", title: "Metadata validation passed" },
  { id: "artwork", title: "Artwork availability confirmed" },
  { id: "probe", title: "IPFS directory probe verified" },
  { id: "uploaded", title: "Final metadata uploaded to IPFS" },
  { id: "uploaded-verified", title: "Uploaded metadata verified" },
  { id: "approval", title: "Owner approval recorded" },
  { id: "transaction", title: "Contract transaction confirmed" },
  { id: "on-chain", title: "On-chain metadata verified" },
  { id: "marketplace", title: "Marketplace metadata checked" },
];

function checkPassed(release: ReleaseEvidence, id: string): boolean {
  return release.checks.some((check) => check.id === id && check.pass);
}

function checkFailed(release: ReleaseEvidence, id: string): boolean {
  return release.checks.some((check) => check.id === id && !check.pass);
}

function hasCheck(release: ReleaseEvidence, id: string): boolean {
  return release.checks.some((check) => check.id === id);
}

function failedSafety(release: ReleaseEvidence): boolean {
  return release.checks.some((check) => !check.pass && check.id !== "owner-approval" && check.id !== "metadata-url-resolution");
}

export function checklistForStages(args: {
  mintedSupply: number | null;
  releases: ReadonlyMap<StageId, ReleaseEvidence | null>;
  artwork: ArtworkEvidence;
  records: ReadonlyMap<StageId, ChecklistRecord>;
}): MilestoneChecklist[] {
  return REVEAL_STAGES.map((stage) => buildMilestoneChecklist({
    milestoneId: stage.id,
    mintedSupply: args.mintedSupply,
    release: args.releases.get(stage.id) ?? null,
    artwork: args.artwork,
    record: args.records.get(stage.id) ?? emptyRecord(stage.id),
  }));
}
