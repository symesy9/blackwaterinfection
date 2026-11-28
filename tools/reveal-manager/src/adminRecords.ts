import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { normaliseCid } from "./cid.ts";
import { stageById, type StageId } from "./constants.ts";
import { assertLocalOutputPath, isInside } from "./paths.ts";

export type ChecklistNotes = {
  ipfsProvider: string;
  metadataDirectoryCid: string;
  probeDirectoryCid: string;
  gatewayUrl: string;
  ownerApprovalReference: string;
  transactionHash: string;
  marketplaceNotes: string;
  generalNote: string;
};

export type VerificationTarget = {
  tokenId: number;
  role: string;
  outcome: "passed" | "failed" | "could-not-complete";
  detail: string;
};

export type VerificationResult = {
  outcome: "passed" | "failed" | "could-not-complete";
  checkedAt: string;
  cid: string;
  gateway: string;
  summary: string;
  targets: VerificationTarget[];
};

export type AuditEntry = {
  at: string;
  action: "notes" | "metadata-check" | "probe-check";
  summary: string;
};

export type ChecklistRecord = {
  version: 1;
  milestoneId: StageId;
  notes: ChecklistNotes;
  metadataCheck: VerificationResult | null;
  probeCheck: VerificationResult | null;
  history: AuditEntry[];
};

const HISTORY_LIMIT = 50;

export function emptyNotes(): ChecklistNotes {
  return {
    ipfsProvider: "",
    metadataDirectoryCid: "",
    probeDirectoryCid: "",
    gatewayUrl: "",
    ownerApprovalReference: "",
    transactionHash: "",
    marketplaceNotes: "",
    generalNote: "",
  };
}

export function emptyRecord(milestoneId: StageId): ChecklistRecord {
  return {
    version: 1,
    milestoneId,
    notes: emptyNotes(),
    metadataCheck: null,
    probeCheck: null,
    history: [],
  };
}

export function resolveRecordFile(repoRoot: string, outputDir: string, milestoneId: string): string {
  const stage = stageById(milestoneId);
  if (!stage) throw new Error("Unknown milestone.");
  const outputRoot = resolve(outputDir);
  assertLocalOutputPath(repoRoot, outputRoot);
  const recordsDir = resolve(outputRoot, "admin-records");
  const file = resolve(recordsDir, `${stage.id}.json`);
  if (!isInside(recordsDir, file) || !isInside(outputRoot, file)) {
    throw new Error("Rejected record path.");
  }
  return file;
}

export function validateNotes(input: Record<string, string>): { notes: ChecklistNotes } | { error: string } {
  const provider = cleanLine(input.ipfsProvider ?? "", 80);
  if ("error" in provider) return { error: "IPFS provider text is not valid." };
  const approval = cleanLine(input.ownerApprovalReference ?? "", 200);
  if ("error" in approval) return { error: "Approval reference is not valid." };
  const marketplace = cleanText(input.marketplaceNotes ?? "", 1000);
  if ("error" in marketplace) return { error: "Marketplace note is not valid." };
  const general = cleanText(input.generalNote ?? "", 1000);
  if ("error" in general) return { error: "Note text is not valid." };
  const metadataCid = optionalCid(input.metadataDirectoryCid ?? "");
  if (typeof metadataCid !== "string") return { error: "Metadata directory CID is not a CID." };
  const probeCid = optionalCid(input.probeDirectoryCid ?? "");
  if (typeof probeCid !== "string") return { error: "Probe directory CID is not a CID." };
  const gateway = optionalGateway(input.gatewayUrl ?? "");
  if (typeof gateway !== "string") return { error: "Gateway URL must be an https address without a password." };
  const tx = optionalTx(input.transactionHash ?? "");
  if (typeof tx !== "string") return { error: "Transaction hash must be a 32-byte hex hash." };
  return {
    notes: {
      ipfsProvider: provider.value,
      metadataDirectoryCid: metadataCid,
      probeDirectoryCid: probeCid,
      gatewayUrl: gateway,
      ownerApprovalReference: approval.value,
      transactionHash: tx,
      marketplaceNotes: marketplace.value,
      generalNote: general.value,
    },
  };
}

export function applyNotes(record: ChecklistRecord, notes: ChecklistNotes, at: string): ChecklistRecord {
  return {
    version: 1,
    milestoneId: record.milestoneId,
    notes,
    metadataCheck: record.metadataCheck,
    probeCheck: record.probeCheck,
    history: trimHistory([
      ...record.history,
      { at, action: "notes", summary: "Notes updated. Recorded values are not proof of upload, approval, or a transaction." },
    ]),
  };
}

export function applyVerification(
  record: ChecklistRecord,
  kind: "metadata-check" | "probe-check",
  result: VerificationResult,
): ChecklistRecord {
  return {
    version: 1,
    milestoneId: record.milestoneId,
    notes: record.notes,
    metadataCheck: kind === "metadata-check" ? result : record.metadataCheck,
    probeCheck: kind === "probe-check" ? result : record.probeCheck,
    history: trimHistory([
      ...record.history,
      { at: result.checkedAt, action: kind, summary: result.summary },
    ]),
  };
}

export function readRecord(filePath: string, milestoneId: StageId): ChecklistRecord {
  if (!existsSync(filePath)) return emptyRecord(milestoneId);
  try {
    return parseRecord(JSON.parse(readFileSync(filePath, "utf8")) as unknown, milestoneId);
  } catch {
    return emptyRecord(milestoneId);
  }
}

export function writeRecord(filePath: string, record: ChecklistRecord): void {
  const directory = dirname(filePath);
  mkdirSync(directory, { recursive: true });
  const temporary = resolve(directory, `.${record.milestoneId}.json.tmp`);
  if (!isInside(directory, temporary)) throw new Error("Rejected record path.");
  writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(temporary, filePath);
}

function parseRecord(value: unknown, milestoneId: StageId): ChecklistRecord {
  const base = emptyRecord(milestoneId);
  if (!value || typeof value !== "object" || Array.isArray(value)) return base;
  const record = value as Record<string, unknown>;
  if (record.milestoneId !== milestoneId || record.version !== 1) return base;
  const notes = parseNotes(record.notes);
  return {
    version: 1,
    milestoneId,
    notes: notes ?? base.notes,
    metadataCheck: parseVerification(record.metadataCheck),
    probeCheck: parseVerification(record.probeCheck),
    history: parseHistory(record.history),
  };
}

function parseNotes(value: unknown): ChecklistNotes | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const asText = (key: keyof ChecklistNotes): string => (typeof record[key] === "string" ? record[key] : "");
  const validated = validateNotes({
    ipfsProvider: asText("ipfsProvider"),
    metadataDirectoryCid: asText("metadataDirectoryCid"),
    probeDirectoryCid: asText("probeDirectoryCid"),
    gatewayUrl: asText("gatewayUrl"),
    ownerApprovalReference: asText("ownerApprovalReference"),
    transactionHash: asText("transactionHash"),
    marketplaceNotes: asText("marketplaceNotes"),
    generalNote: asText("generalNote"),
  });
  return "error" in validated ? null : validated.notes;
}

function parseVerification(value: unknown): VerificationResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.outcome !== "passed" && record.outcome !== "failed" && record.outcome !== "could-not-complete") return null;
  if (typeof record.checkedAt !== "string" || typeof record.cid !== "string" || typeof record.gateway !== "string") return null;
  if (typeof record.summary !== "string" || !Array.isArray(record.targets)) return null;
  const targets: VerificationTarget[] = [];
  for (const target of record.targets) {
    if (!target || typeof target !== "object") return null;
    const item = target as Record<string, unknown>;
    if (typeof item.tokenId !== "number" || typeof item.role !== "string" || typeof item.detail !== "string") return null;
    if (item.outcome !== "passed" && item.outcome !== "failed" && item.outcome !== "could-not-complete") return null;
    targets.push({ tokenId: item.tokenId, role: item.role, outcome: item.outcome, detail: item.detail });
  }
  return {
    outcome: record.outcome,
    checkedAt: record.checkedAt,
    cid: record.cid,
    gateway: record.gateway,
    summary: record.summary,
    targets,
  };
}

function parseHistory(value: unknown): AuditEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: AuditEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.at !== "string" || typeof entry.summary !== "string") continue;
    if (entry.action !== "notes" && entry.action !== "metadata-check" && entry.action !== "probe-check") continue;
    entries.push({ at: entry.at, action: entry.action, summary: entry.summary });
  }
  return trimHistory(entries);
}

function trimHistory(entries: AuditEntry[]): AuditEntry[] {
  return entries.slice(-HISTORY_LIMIT);
}

function optionalCid(value: string): string | { error: true } {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const cid = normaliseCid(trimmed);
  return cid ?? { error: true };
}

function optionalTx(value: string): string | { error: true } {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^0x[0-9a-fA-F]{64}$/i.test(trimmed) ? trimmed.toLowerCase() : { error: true };
}

function optionalGateway(value: string): string | { error: true } {
  const trimmed = value.trim();
  if (!trimmed) return "";
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { error: true };
  }
  if (url.protocol !== "https:" || url.username || url.password) return { error: true };
  return url.toString().replace(/\/$/, "");
}

function cleanLine(value: string, max: number): { value: string } | { error: true } {
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (cleaned.length > max || /[<>]/.test(cleaned)) return { error: true };
  return { value: cleaned };
}

function cleanText(value: string, max: number): { value: string } | { error: true } {
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (cleaned.length > max || /[<>]/.test(cleaned)) return { error: true };
  return { value: cleaned };
}
