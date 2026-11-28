import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildMilestoneChecklist } from "../src/adminChecklist.ts";
import { attentionItems } from "../src/adminRender.ts";
import {
  applyNotes,
  applyVerification,
  emptyRecord,
  readRecord,
  resolveRecordFile,
  validateNotes,
  writeRecord,
} from "../src/adminRecords.ts";
import { verifyDirectory } from "../src/adminVerify.ts";
import { deriveMilestoneStatus, parseReleaseManifest, type ParsedRelease } from "../src/adminModel.ts";
import { startAdminServer } from "../src/adminServer.ts";

const repoRoot = join(import.meta.dirname, "../../..");
const CID = "bafkreigi64aihhmvyb73sc7h3x3itl2ud47flvn2xcb5a76iytlt7kiofy";
const TX = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const HASH = "0xc6a0b64488d05ae21d88e57bd3877ab47dea176a298b6f3170dd60abdc2eef49";

const servers: { close: () => Promise<void> }[] = [];
const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function passingChecks(token307: boolean): { id: string; pass: boolean }[] {
  return [
    { id: "verified-snapshot", pass: true },
    { id: "correct-milestone", pass: true },
    { id: "unresolved-token-307", pass: !token307 },
    { id: "owner-approval", pass: false },
    { id: "metadata-url-resolution", pass: false },
  ];
}

function evidence(token307: boolean) {
  return {
    blockNumber: 26_139_436,
    blockHash: HASH,
    eligibleCount: 600,
    fileCount: 4444,
    approved: false,
    checks: passingChecks(token307),
    unresolvedTokenIds: token307 ? [307] : [],
  };
}

describe("release checklist", () => {
  it("derives checklist status from release evidence", () => {
    const record = applyNotes(emptyRecord("milestone-600"), {
      ...emptyRecord("milestone-600").notes,
      ipfsProvider: "Pinata",
      metadataDirectoryCid: CID,
      transactionHash: TX,
      ownerApprovalReference: "message from Symesy",
    }, "2026-10-11T15:00:00.000Z");
    const list = buildMilestoneChecklist({
      milestoneId: "milestone-600",
      mintedSupply: 527,
      release: evidence(true),
      artwork: { verified: 5, temporaryFailures: 8, invalidImageData: 0, untested: 4431 },
      record,
    });
    const state = (id: string) => list.steps.find((step) => step.id === id);
    expect(state("snapshot")?.state).toBe("complete");
    expect(state("eligible-ids")?.state).toBe("complete");
    expect(state("corrections")?.state).toBe("blocked");
    expect(state("corrections")?.group).toBe("awaiting-symesy");
    expect(state("generated")?.state).toBe("complete");
    expect(state("validation")?.state).toBe("blocked");
    expect(state("artwork")?.state).toBe("pending");
    expect(state("probe")?.state).toBe("pending");
    expect(state("uploaded")?.state).toBe("pending");
    expect(state("uploaded")?.detail).toContain("does not prove the upload");
    expect(state("uploaded-verified")?.state).toBe("pending");
    expect(state("approval")?.state).toBe("pending");
    expect(state("transaction")?.state).toBe("pending");
    expect(state("transaction")?.detail).toContain("has not been confirmed");
    expect(state("on-chain")?.state).toBe("pending");
    expect(state("marketplace")?.state).toBe("not-applicable");
    expect(list.token307Blocked).toBe(true);
    expect(attentionItems(list).map((item) => item.title)).toEqual([
      "Confirm Rat #307's traits",
      "Verify artwork hosting",
      "Test the IPFS directory",
    ]);
    expect(attentionItems(list).map((item) => item.href)).toEqual(["/metadata", "/ipfs#artwork", "/ipfs#probe"]);

    const later = buildMilestoneChecklist({
      milestoneId: "milestone-1111",
      mintedSupply: 527,
      release: null,
      artwork: null,
      record: emptyRecord("milestone-1111"),
    });
    expect(later.steps.every((step) => step.state === "not-applicable")).toBe(true);
  });

  it("keeps an audit history and does not let notes clear a verification", () => {
    const verified = applyVerification(emptyRecord("milestone-600"), "metadata-check", {
      outcome: "failed",
      checkedAt: "2026-10-11T15:01:00.000Z",
      cid: CID,
      gateway: "https://gateway.pinata.cloud/ipfs",
      summary: "At least one gateway file did not match the local metadata. Nothing was uploaded.",
      targets: [],
    });
    const saved = applyNotes(verified, {
      ...verified.notes,
      generalNote: "Checked the Pinata directory.",
    }, "2026-10-11T15:02:00.000Z");
    const again = applyNotes(saved, saved.notes, "2026-10-11T15:03:00.000Z");
    expect(again.history.map((entry) => entry.action)).toEqual(["metadata-check", "notes", "notes"]);
    expect(again.metadataCheck?.outcome).toBe("failed");
    expect(again.notes.generalNote).toBe("Checked the Pinata directory.");
  });

  it("rejects an invalid CID, transaction hash, and markup", () => {
    expect("error" in validateNotes({ metadataDirectoryCid: "not-a-cid" })).toBe(true);
    expect("error" in validateNotes({ probeDirectoryCid: "ipfs://not-a-cid" })).toBe(true);
    expect("error" in validateNotes({ transactionHash: "0xabc" })).toBe(true);
    expect("error" in validateNotes({ gatewayUrl: "https://user:secret@gateway.pinata.cloud/ipfs" })).toBe(true);
    expect("error" in validateNotes({ generalNote: "<script>alert(1)</script>" })).toBe(true);
    const valid = validateNotes({
      ipfsProvider: "Pinata",
      metadataDirectoryCid: `ipfs://${CID}`,
      transactionHash: TX.toUpperCase(),
      gatewayUrl: "https://gateway.pinata.cloud/ipfs/",
    });
    expect("notes" in valid && valid.notes.metadataDirectoryCid).toBe(CID);
    expect("notes" in valid && valid.notes.transactionHash).toBe(TX);
  });

  it("reports a failed gateway comparison without echoing metadata", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bw-verify-"));
    dirs.push(dir);
    const local = { name: "Local file", description: "" };
    writeFileSync(join(dir, "1"), `${JSON.stringify(local)}\n`);
    const result = await verifyDirectory({
      cid: CID,
      gateway: "https://gateway.pinata.cloud/ipfs",
      targets: [{ tokenId: 1, role: "revealed token", filePath: join(dir, "1") }],
      parentDir: dir,
      now: "2026-10-11T15:04:00.000Z",
      fetchImpl: async () => new Response(JSON.stringify({
        name: "Local file",
        attributes: [{ trait_type: "Eyes", value: "SecretTraitValue" }],
      }), { status: 200 }),
    });
    expect(result.outcome).toBe("failed");
    expect(JSON.stringify(result)).not.toContain("SecretTraitValue");
    expect(result.summary).toContain("Nothing was uploaded");

    const unavailable = await verifyDirectory({
      cid: CID,
      gateway: "https://gateway.pinata.cloud/ipfs",
      targets: [{ tokenId: 1, role: "revealed token", filePath: join(dir, "1") }],
      parentDir: dir,
      fetchImpl: async () => {
        throw new Error("timeout");
      },
    });
    expect(unavailable.outcome).toBe("could-not-complete");
  });

  it("keeps token 307 and a publication flag from making the release production-ready", () => {
    const release = evidence(true);
    const list = buildMilestoneChecklist({
      milestoneId: "milestone-600",
      mintedSupply: 527,
      release,
      artwork: null,
      record: {
        ...emptyRecord("milestone-600"),
        notes: { ...emptyRecord("milestone-600").notes, transactionHash: TX, ownerApprovalReference: "approved" },
        metadataCheck: {
          outcome: "passed",
          checkedAt: "2026-10-11T15:05:00.000Z",
          cid: CID,
          gateway: "https://gateway.pinata.cloud/ipfs",
          summary: "Gateway JSON matched 4 local files. Nothing was uploaded.",
          targets: [],
        },
      },
    });
    expect(list.steps.find((step) => step.id === "validation")?.state).toBe("blocked");
    expect(list.steps.find((step) => step.id === "corrections")?.state).toBe("blocked");
    expect(list.steps.find((step) => step.id === "transaction")?.state).toBe("pending");
    expect(list.steps.find((step) => step.id === "on-chain")?.state).toBe("pending");
    expect(deriveMilestoneStatus({
      mintedAtLeast: 527,
      mintedSupply: 527,
      release: { productionReady: false, publishedVerified: true, checks: release.checks.map((check) => ({ ...check, detail: "recorded" })) },
    })).toBe("blocked");

    const parsed = parseReleaseManifest({
      milestone: { id: "milestone-600", label: "Milestone 527", mintedAtLeast: 527 },
      snapshot: { blockNumber: 26_139_436, blockHash: HASH },
      eligibleTokenIds: [1],
      revealedTokenIds: [1],
      sealedTokenIds: [2],
      contentHash: "abc",
      releasedAt: "2026-10-11T14:00:00.000Z",
      productionReady: true,
      publication: { verified: true, baseUri: `ipfs://${CID}/` },
      ownerApproval: { approved: true },
      metadataChecksums: { "1": "aa", "2": "bb" },
      warnings: [],
      safety: { status: "PASS", checks: passingChecks(true).map((check) => ({ ...check, pass: true, detail: "ok" })) },
    }, "milestone-600-draft");
    expect("error" in parsed).toBe(false);
    const ready = parsed as ParsedRelease;
    expect(ready.publishedVerified).toBe(true);
    expect(ready.productionReady).toBe(true);
    expect(ready.historical).toBe(false);
    expect(deriveMilestoneStatus({ mintedAtLeast: 600, mintedSupply: 600, release: ready })).toBe("ready-for-review");

    const historical = parseReleaseManifest({
      milestone: { id: "milestone-527", label: "Milestone 527", mintedAtLeast: 527 },
      snapshot: { blockNumber: 26_139_436, blockHash: HASH },
      eligibleTokenIds: [1],
      revealedTokenIds: [1],
      sealedTokenIds: [2],
      contentHash: "abc",
      releasedAt: "2026-10-11T14:00:00.000Z",
      productionReady: true,
      publication: { verified: true, baseUri: `ipfs://${CID}/` },
      ownerApproval: { approved: true },
      metadataChecksums: { "1": "aa", "2": "bb" },
      warnings: [],
      safety: { status: "PASS", checks: passingChecks(false).map((check) => ({ ...check, pass: true, detail: "ok" })) },
    }, "milestone-527-draft");
    expect("error" in historical).toBe(false);
    const old = historical as ParsedRelease;
    expect(old.historical).toBe(true);
    expect(old.productionReady).toBe(false);
    expect(old.publishedVerified).toBe(false);
    expect(old.approved).toBe(false);
    expect(old.releaseStatus).toBe("draft");
  });

  it("refuses record files outside the local output directory", () => {
    expect(() => resolveRecordFile(repoRoot, join(repoRoot, "public"), "milestone-600")).toThrow(/public/);
    expect(() => resolveRecordFile(repoRoot, join(repoRoot, "dist"), "milestone-600")).toThrow(/dist/);
    expect(() => resolveRecordFile(repoRoot, join(repoRoot, "assets"), "milestone-600")).toThrow(/assets/);
    const output = mkdtempSync(join(tmpdir(), "bw-records-"));
    dirs.push(output);
    expect(() => resolveRecordFile(repoRoot, output, "../public/milestone-600")).toThrow(/Unknown milestone/);
    expect(() => resolveRecordFile(repoRoot, output, "milestone-527")).toThrow(/Unknown milestone/);
  });

  it("saves notes locally and records a failed metadata check without publishing", async () => {
    const outputDir = mkdtempSync(join(tmpdir(), "bw-checklist-"));
    dirs.push(outputDir);
    const releaseDir = join(outputDir, "milestone-600-draft");
    mkdirSync(join(releaseDir, "metadata"), { recursive: true });
    const manifest = {
      milestone: { id: "milestone-600", label: "Milestone 527", mintedAtLeast: 527 },
      snapshot: { blockNumber: 26_139_436, blockHash: HASH },
      eligibleTokenIds: [1, 2, 4444],
      revealedTokenIds: [1],
      sealedTokenIds: [2, 4444],
      contentHash: "abc",
      releasedAt: "2026-10-11T14:00:00.000Z",
      productionReady: false,
      ownerApproval: null,
      metadataDirectoryCid: null,
      metadataChecksums: { "1": "aa", "2": "bb", "4444": "cc" },
      warnings: ["Token 307 is included in this reveal and still has no confirmed standard traits."],
      safety: {
        status: "FAIL",
        checks: passingChecks(true).map((check) => ({ ...check, detail: "recorded" })),
      },
    };
    const manifestPath = join(releaseDir, "manifest.json");
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const local = { name: "Local file", description: "" };
    for (const id of ["1", "2", "4444"]) writeFileSync(join(releaseDir, "metadata", id), `${JSON.stringify(local)}\n`);
    const before = readFileSync(manifestPath, "utf8");
    const recordPath = join(outputDir, "admin-records", "milestone-600.json");

    const server = await startAdminServer({
      repoRoot,
      outputDir,
      port: 0,
      supply: { minted: 527, source: "recorded-snapshot", detail: "Recorded snapshot supply is 527." },
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith("/1")) {
          return new Response(JSON.stringify({
            name: "Local file",
            attributes: [{ trait_type: "Eyes", value: "SecretTraitValue" }],
          }), { status: 200 });
        }
        return new Response(JSON.stringify(local), { status: 200 });
      },
    });
    servers.push(server);

    const superseded = await fetch(`${server.url}checklist/notes`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ milestone: "milestone-527", generalNote: "approve the old draft" }).toString(),
      redirect: "manual",
    });
    expect(superseded.status).toBe(303);
    expect(superseded.headers.get("location")).toContain("notice=invalid");
    expect(existsSync(join(outputDir, "admin-records", "milestone-527.json"))).toBe(false);

    const rejected = await fetch(`${server.url}checklist/notes`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ milestone: "milestone-600", metadataDirectoryCid: "not-a-cid", transactionHash: "0xabc" }).toString(),
      redirect: "manual",
    });
    expect(rejected.status).toBe(303);
    expect(rejected.headers.get("location")).toContain("notice=invalid");
    expect(existsSync(recordPath)).toBe(false);

    const saved = await fetch(`${server.url}checklist/notes`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        milestone: "milestone-600",
        ipfsProvider: "Pinata",
        metadataDirectoryCid: CID,
        transactionHash: TX,
        ownerApprovalReference: "desk note",
        generalNote: "Waiting on Symesy for token 307.",
        metadataCheck: "passed",
      }).toString(),
      redirect: "manual",
    });
    expect(saved.headers.get("location")).toContain("notice=saved");
    const first = readRecord(recordPath, "milestone-600");
    expect(first.notes.metadataDirectoryCid).toBe(CID);
    expect(first.notes.transactionHash).toBe(TX);
    expect(first.metadataCheck).toBeNull();
    expect(first.history).toHaveLength(1);
    const bytes = readFileSync(recordPath);

    const unchanged = await fetch(`${server.url}checklist/notes`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ milestone: "milestone-600", generalNote: "<script>" }).toString(),
      redirect: "manual",
    });
    expect(unchanged.headers.get("location")).toContain("notice=invalid");
    expect(readFileSync(recordPath).equals(bytes)).toBe(true);

    const second = await fetch(`${server.url}checklist/notes`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        milestone: "milestone-600",
        ipfsProvider: "Pinata",
        metadataDirectoryCid: CID,
        transactionHash: TX,
        generalNote: "Second note.",
      }).toString(),
      redirect: "manual",
    });
    expect(second.headers.get("location")).toContain("notice=saved");
    expect(readRecord(recordPath, "milestone-600").history).toHaveLength(2);

    const checked = await fetch(`${server.url}checklist/verify`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ milestone: "milestone-600", kind: "metadata" }).toString(),
      redirect: "manual",
    });
    expect(checked.headers.get("location")).toContain("notice=verified");
    const after = readRecord(recordPath, "milestone-600");
    expect(after.metadataCheck?.outcome).toBe("failed");
    expect(JSON.stringify(after)).not.toContain("SecretTraitValue");
    expect(after.history.map((entry) => entry.action)).toEqual(["notes", "notes", "metadata-check"]);
    expect(readFileSync(manifestPath, "utf8")).toBe(before);
    expect(JSON.parse(before).productionReady).toBe(false);

    const page = await (await fetch(`${server.url}releases?milestone=milestone-600&notice=verified`)).text();
    expect(page).toContain("Token 307 is unresolved");
    expect(page).toContain("Waiting on Symesy");
    expect(page).toContain("Work completed");
    expect(page).toContain("does not prove the upload");
    expect(page).toContain("DRAFT — NOT PRODUCTION READY");
    expect(page).not.toContain("Published and verified");
    expect(page).not.toContain("SecretTraitValue");
    const outside = join(repoRoot, "public", "admin-records");
    expect(existsSync(outside)).toBe(false);
    writeRecord(recordPath, after);
    expect(recordPath.startsWith(outputDir)).toBe(true);
  });
});
