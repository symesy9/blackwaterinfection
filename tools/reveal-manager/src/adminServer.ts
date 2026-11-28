import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http, parseAbi } from "viem";
import { mainnet } from "viem/chains";
import {
  buildAdminDashboard,
  localProbeStatus,
  parseReleaseManifest,
  presentToken,
  recordedSupply,
  summariseArtwork,
  type AdminDashboard,
  type ParsedRelease,
  type SupplySource,
} from "./adminModel.ts";
import { COLLECTION_CONTRACT, MAX_SUPPLY, REVEAL_STAGES, TOKEN_ID_END, TOKEN_ID_START, stageById } from "./constants.ts";
import { isInside } from "./paths.ts";
import { PREVIEW_HOST } from "./preview.ts";
import { renderAdmin, renderToken, type AdminPage } from "./adminRender.ts";
import {
  applyNotes,
  applyVerification,
  readRecord,
  resolveRecordFile,
  validateNotes,
  writeRecord,
  type ChecklistRecord,
} from "./adminRecords.ts";
import { metadataTargets, verifyDirectory } from "./adminVerify.ts";

const ADMIN_ROOT = fileURLToPath(new URL("../admin/", import.meta.url));
const SUPPLY_ABI = parseAbi(["function totalSupply() view returns (uint256)"]);

export type AdminServer = {
  url: string;
  host: string;
  close: () => Promise<void>;
};

export type AdminServerOptions = {
  repoRoot: string;
  outputDir?: string;
  artworkReportPath?: string;
  probeDir?: string;
  port?: number;
  supply?: { minted: number | null; source: SupplySource; detail: string };
  rpcUrl?: string;
  fetchImpl?: typeof fetch;
};

export async function readLiveTotalSupply(rpcUrl: string): Promise<number | null> {
  try {
    const client = createPublicClient({
      chain: mainnet,
      transport: http(rpcUrl, { timeout: 4_000, retryCount: 0 }),
    });
    const value = await client.readContract({
      address: COLLECTION_CONTRACT,
      abi: SUPPLY_ABI,
      functionName: "totalSupply",
    });
    const minted = Number(value);
    if (!Number.isSafeInteger(minted) || minted < 0 || minted > MAX_SUPPLY) return null;
    return minted;
  } catch {
    return null;
  }
}

export function loadReleaseDirectory(outputDir: string): {
  releases: ParsedRelease[];
  unreadable: { folderName: string; message: string }[];
} {
  if (!existsSync(outputDir)) return { releases: [], unreadable: [] };
  const releases: ParsedRelease[] = [];
  const unreadable: { folderName: string; message: string }[] = [];
  for (const name of readdirSync(outputDir)) {
    if (name.startsWith(".")) continue;
    const folder = join(outputDir, name);
    if (!statSync(folder).isDirectory()) continue;
    const manifestPath = join(folder, "manifest.json");
    if (!existsSync(manifestPath)) continue;
    try {
      const parsed = parseReleaseManifest(JSON.parse(readFileSync(manifestPath, "utf8")) as unknown, name);
      if ("error" in parsed) unreadable.push({ folderName: name, message: parsed.error });
      else releases.push(parsed);
    } catch {
      unreadable.push({ folderName: name, message: "Manifest could not be read." });
    }
  }
  return { releases, unreadable };
}

export function dashboardFromDisk(options: AdminServerOptions, supply: { minted: number | null; source: SupplySource; detail: string }): AdminDashboard {
  const outputDir = options.outputDir ?? join(options.repoRoot, "tools", "reveal-manager", "output");
  const artworkPath = options.artworkReportPath ?? join(outputDir, "ipfs-artwork-sample.json");
  const probeDir = options.probeDir ?? join(options.repoRoot, "tools", "reveal-manager", "fixtures", "ipfs-directory-probe");
  const loaded = loadReleaseDirectory(outputDir);
  let artwork = null;
  if (existsSync(artworkPath)) {
    try {
      artwork = summariseArtwork(JSON.parse(readFileSync(artworkPath, "utf8")) as unknown);
    } catch {
      artwork = null;
    }
  }
  const minted = supply.minted ?? recordedSupply(loaded.releases);
  const source = supply.minted === null && minted !== null ? "recorded-snapshot" : supply.source;
  const detail = supply.minted === null && minted !== null
    ? `Minted supply ${minted} is the recorded snapshot. A live chain read was not available.`
    : supply.detail;
  return buildAdminDashboard({
    mintedSupply: minted,
    supplySource: source,
    supplyDetail: detail,
    releases: loaded.releases,
    unreadable: loaded.unreadable,
    artwork,
    probe: localProbeStatus(existsSync(join(probeDir, "1")) && existsSync(join(probeDir, "2"))),
    records: loadRecords(options.repoRoot, outputDir),
  });
}

export async function startAdminServer(options: AdminServerOptions): Promise<AdminServer> {
  const outputDir = options.outputDir ?? join(options.repoRoot, "tools", "reveal-manager", "output");
  const supply = options.supply ?? await resolveSupply(options);
  const server: Server = createServer((request, response) => {
    void handle(request, response, options, outputDir, supply).catch(() => {
      send(response, 500, "text/plain; charset=utf-8", "The admin could not complete that request.");
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 4180, PREVIEW_HOST, () => resolve());
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    host: PREVIEW_HOST,
    url: `http://${PREVIEW_HOST}:${port}/`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function resolveSupply(options: AdminServerOptions): Promise<{ minted: number | null; source: SupplySource; detail: string }> {
  const rpcUrl = options.rpcUrl ?? (process.env.ETHEREUM_RPC_URL?.trim() || "https://ethereum.publicnode.com");
  const live = await readLiveTotalSupply(rpcUrl);
  if (live !== null) {
    return { minted: live, source: "live-chain", detail: `Minted supply ${live} was read from Ethereum mainnet when this page opened.` };
  }
  return { minted: null, source: "unknown", detail: "A live chain read was not available." };
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  options: AdminServerOptions,
  outputDir: string,
  supply: { minted: number | null; source: SupplySource; detail: string },
): Promise<void> {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/admin.css") {
    send(response, 200, "text/css; charset=utf-8", readFileSync(join(ADMIN_ROOT, "admin.css")));
    return;
  }
  if (url.pathname === "/brand/blackwater-logo.png") {
    const assetsDir = join(options.repoRoot, "public", "assets");
    const logo = join(assetsDir, "blackwater-logo.png");
    if (!isInside(assetsDir, logo) || !existsSync(logo)) {
      send(response, 404, "text/plain; charset=utf-8", "Not found.");
      return;
    }
    send(response, 200, "image/png", readFileSync(logo));
    return;
  }
  if (url.pathname === "/api/dashboard") {
    send(response, 200, "application/json; charset=utf-8", JSON.stringify(dashboardFromDisk(options, supply)));
    return;
  }
  const loaded = loadReleaseDirectory(outputDir);
  const release = pickRelease(loaded.releases, url.searchParams.get("milestone"));
  if (url.pathname === "/token") {
    const preview = tokenFromRequest(url.searchParams.get("id"), release, outputDir);
    if (!preview) {
      send(response, 400, "text/plain; charset=utf-8", "Token id must be from 1 to 4444.");
      return;
    }
    send(response, 200, "text/html; charset=utf-8", renderToken(preview));
    return;
  }
  const tokenMatch = /^\/api\/tokens\/(\d+)$/.exec(url.pathname);
  if (tokenMatch) {
    const preview = tokenFromRequest(tokenMatch[1] ?? "", release, outputDir);
    if (!preview) {
      send(response, 400, "application/json; charset=utf-8", JSON.stringify({ error: "Token id must be from 1 to 4444." }));
      return;
    }
    send(response, 200, "application/json; charset=utf-8", JSON.stringify(preview));
    return;
  }
  if (request.method === "POST" && (url.pathname === "/checklist/notes" || url.pathname === "/checklist/verify")) {
    redirect(response, await handleChecklistPost(request, url.pathname, options, outputDir));
    return;
  }
  const page = pageFor(url.pathname);
  if (page) {
    send(response, 200, "text/html; charset=utf-8", renderAdmin(dashboardFromDisk(options, supply), {
      page,
      notice: url.searchParams.get("notice"),
      milestoneId: url.searchParams.get("milestone"),
    }));
    return;
  }
  send(response, 404, "text/plain; charset=utf-8", "Not found.");
}

function pickRelease(releases: ParsedRelease[], milestone: string | null): ParsedRelease | null {
  const production = releases.filter((release) => !release.historical);
  const wanted = milestone && stageById(milestone) ? milestone : REVEAL_STAGES[0].id;
  const matches = production.filter((release) => release.milestoneId === wanted);
  return [...matches].sort((left, right) => left.releasedAt.localeCompare(right.releasedAt)).at(-1) ?? null;
}

function tokenFromRequest(raw: string | null, release: ParsedRelease | null, outputDir: string): ReturnType<typeof presentToken> | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const tokenId = Number(raw);
  if (!Number.isInteger(tokenId) || tokenId < TOKEN_ID_START || tokenId > TOKEN_ID_END) return null;
  if (!release) return presentToken({ tokenId, release: null, metadata: null });
  const metadataDir = join(outputDir, release.folderName, "metadata");
  const filePath = join(metadataDir, String(tokenId));
  if (!isInside(metadataDir, filePath) || extname(filePath) !== "") return null;
  let metadata: unknown = null;
  if (existsSync(filePath)) {
    try {
      metadata = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
    } catch {
      metadata = null;
    }
  }
  return presentToken({ tokenId, release, metadata });
}

function loadRecords(repoRoot: string, outputDir: string): ChecklistRecord[] {
  const records: ChecklistRecord[] = [];
  for (const stage of REVEAL_STAGES) {
    try {
      records.push(readRecord(resolveRecordFile(repoRoot, outputDir, stage.id), stage.id));
    } catch {
      continue;
    }
  }
  return records;
}

async function handleChecklistPost(
  request: IncomingMessage,
  pathname: string,
  options: AdminServerOptions,
  outputDir: string,
): Promise<string> {
  const form = await readForm(request);
  if ("error" in form) return "/?notice=invalid";
  const milestone = form.get("milestone") ?? "";
  const stage = stageById(milestone);
  const next = form.get("next");
  if (!stage) return "/?notice=invalid";
  let filePath: string;
  try {
    filePath = resolveRecordFile(options.repoRoot, outputDir, stage.id);
  } catch {
    return "/?notice=invalid";
  }
  const record = readRecord(filePath, stage.id);
  if (pathname === "/checklist/notes") {
    const notes = validateNotes(Object.fromEntries(form.entries()) as Record<string, string>);
    if ("error" in notes) return returnTo(next, stage.id, "invalid", null);
    writeRecord(filePath, applyNotes(record, notes.notes, new Date().toISOString()));
    return returnTo(next, stage.id, "saved", null);
  }
  const kind = form.get("kind") === "probe" ? "probe" : "metadata";
  const release = pickRelease(loadReleaseDirectory(outputDir).releases, milestone);
  const cid = kind === "probe" ? record.notes.probeDirectoryCid : record.notes.metadataDirectoryCid || release?.metadataDirectoryCid || "";
  if (!cid) return returnTo(next, stage.id, "no-cid", kind);
  if (kind === "metadata" && !release) return returnTo(next, stage.id, "no-release", kind);
  const probeDir = options.probeDir ?? join(options.repoRoot, "tools", "reveal-manager", "fixtures", "ipfs-directory-probe");
  const metadataDir = release ? join(outputDir, release.folderName, "metadata") : probeDir;
  const targets = kind === "probe"
    ? [
        { tokenId: 1, role: "probe file", filePath: join(probeDir, "1") },
        { tokenId: 2, role: "probe file", filePath: join(probeDir, "2") },
      ]
    : metadataTargets({
        metadataDir,
        revealedIds: release?.revealedIds ?? new Set<number>(),
        sealedIds: release?.sampleSealedId ? [release.sampleSealedId] : [],
      });
  const result = await verifyDirectory({
    cid,
    gateway: record.notes.gatewayUrl,
    targets,
    parentDir: kind === "probe" ? probeDir : metadataDir,
    fetchImpl: options.fetchImpl,
  });
  writeRecord(filePath, applyVerification(record, kind === "probe" ? "probe-check" : "metadata-check", result));
  return returnTo(next, stage.id, "verified", kind);
}

function pageFor(pathname: string): AdminPage | null {
  if (pathname === "/") return "overview";
  if (pathname === "/releases") return "releases";
  if (pathname === "/metadata") return "metadata";
  if (pathname === "/ipfs") return "ipfs";
  if (pathname === "/activity") return "activity";
  return null;
}

function returnTo(next: string | null, milestone: string, notice: string, kind: "metadata" | "probe" | null): string {
  const query = `milestone=${encodeURIComponent(milestone)}&notice=${encodeURIComponent(notice)}`;
  if (next === "ipfs") return `/ipfs?${query}#${kind === "probe" ? "probe" : "metadata"}`;
  if (next === "activity") return `/activity?notice=${encodeURIComponent(notice)}`;
  const anchor = notice === "saved" || notice === "invalid" ? "notes" : "checklist";
  return `/releases?${query}#${anchor}`;
}

async function readForm(request: IncomingMessage): Promise<URLSearchParams | { error: string }> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 16_384) return { error: "too-large" };
    chunks.push(buffer);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

function redirect(response: ServerResponse, location: string): void {
  response.writeHead(303, { location, "cache-control": "no-store" });
  response.end();
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer): void {
  response.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "x-robots-tag": "noindex, nofollow",
  });
  response.end(body);
}
