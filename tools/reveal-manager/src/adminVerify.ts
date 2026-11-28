import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalJson } from "./canonicalJson.ts";
import { normaliseCid } from "./cid.ts";
import { TOKEN_ID_END, TOKEN_ID_START } from "./constants.ts";
import { isInside } from "./paths.ts";
import type { VerificationResult, VerificationTarget } from "./adminRecords.ts";

export type VerifyTarget = {
  tokenId: number;
  role: string;
  filePath: string;
};

const DEFAULT_GATEWAY = "https://gateway.pinata.cloud/ipfs";

export function metadataTargets(args: {
  metadataDir: string;
  revealedIds: ReadonlySet<number>;
  sealedIds: readonly number[];
}): VerifyTarget[] {
  const revealed = [...args.revealedIds].sort((left, right) => left - right);
  const sealed = [...args.sealedIds].sort((left, right) => left - right);
  const chosen: { tokenId: number; role: string }[] = [];
  const add = (tokenId: number | undefined, role: string) => {
    if (tokenId === undefined) return;
    const existing = chosen.find((item) => item.tokenId === tokenId);
    if (existing) existing.role = `${existing.role}, ${role}`;
    else chosen.push({ tokenId, role });
  };
  add(revealed[0], "revealed token");
  add(sealed[0], "sealed token");
  add(TOKEN_ID_START, "first token");
  add(TOKEN_ID_END, "last token");
  return chosen.map((item) => ({ ...item, filePath: join(args.metadataDir, String(item.tokenId)) }));
}

export async function verifyDirectory(args: {
  cid: string;
  gateway: string;
  targets: readonly VerifyTarget[];
  parentDir: string;
  fetchImpl?: typeof fetch;
  now?: string;
}): Promise<VerificationResult> {
  const cid = normaliseCid(args.cid);
  const gateway = gatewayBase(args.gateway || DEFAULT_GATEWAY);
  const checkedAt = args.now ?? new Date().toISOString();
  if (!cid || !gateway) {
    return {
      outcome: "could-not-complete",
      checkedAt,
      cid: cid ?? "",
      gateway: gateway ?? "",
      summary: "The CID or gateway URL could not be used. Nothing was uploaded.",
      targets: [],
    };
  }
  const fetcher = args.fetchImpl ?? fetch;
  const targets: VerificationTarget[] = [];
  for (const target of args.targets) {
    if (!isInside(args.parentDir, target.filePath)) {
      targets.push({ tokenId: target.tokenId, role: target.role, outcome: "failed", detail: "Local file path was rejected." });
      continue;
    }
    targets.push(await compareTarget(fetcher, gateway, cid, target));
  }
  const outcome = overall(targets);
  return {
    outcome,
    checkedAt,
    cid,
    gateway,
    summary: summaryFor(outcome, targets),
    targets,
  };
}

async function compareTarget(
  fetcher: typeof fetch,
  gateway: string,
  cid: string,
  target: VerifyTarget,
): Promise<VerificationTarget> {
  let local: unknown;
  try {
    local = JSON.parse(readFileSync(target.filePath, "utf8")) as unknown;
  } catch {
    return { tokenId: target.tokenId, role: target.role, outcome: "failed", detail: "The local metadata file could not be read." };
  }
  const url = `${gateway}/${cid}/${target.tokenId}`;
  try {
    const response = await fetcher(url, { signal: AbortSignal.timeout(12_000), redirect: "follow" });
    if (!response.ok) {
      return {
        tokenId: target.tokenId,
        role: target.role,
        outcome: "could-not-complete",
        detail: `Gateway returned HTTP ${response.status}.`,
      };
    }
    const remote = JSON.parse(await response.text()) as unknown;
    if (canonicalJson(local) !== canonicalJson(remote)) {
      return { tokenId: target.tokenId, role: target.role, outcome: "failed", detail: "Gateway JSON did not match the local file." };
    }
    return { tokenId: target.tokenId, role: target.role, outcome: "passed", detail: "Gateway JSON matched the local file." };
  } catch {
    return { tokenId: target.tokenId, role: target.role, outcome: "could-not-complete", detail: "The gateway request did not complete." };
  }
}

function overall(targets: readonly VerificationTarget[]): VerificationResult["outcome"] {
  if (targets.length === 0) return "could-not-complete";
  if (targets.some((target) => target.outcome === "failed")) return "failed";
  if (targets.some((target) => target.outcome === "could-not-complete")) return "could-not-complete";
  return "passed";
}

function summaryFor(outcome: VerificationResult["outcome"], targets: readonly VerificationTarget[]): string {
  if (outcome === "passed") return `Gateway JSON matched ${targets.length} local files. Nothing was uploaded.`;
  if (outcome === "failed") return "At least one gateway file did not match the local metadata. Nothing was uploaded.";
  return "The gateway check could not be completed. Nothing was uploaded.";
}

function gatewayBase(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}
