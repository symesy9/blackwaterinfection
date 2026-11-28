import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildAdminDashboard,
  classifyChecks,
  deriveMilestoneStatus,
  formatIdSpan,
  localProbeStatus,
  parseReleaseManifest,
  presentToken,
  type ParsedRelease,
} from "../src/adminModel.ts";
import { startAdminServer } from "../src/adminServer.ts";
import { run } from "../src/cli.ts";

const repoRoot = join(import.meta.dirname, "../../..");

function releaseManifest(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    milestone: { id: "milestone-527", label: "Milestone 527", mintedAtLeast: 527 },
    snapshot: {
      blockNumber: 26_139_436,
      blockHash: "0xc6a0b64488d05ae21d88e57bd3877ab47dea176a298b6f3170dd60abdc2eef49",
      evidence: { note: "Verified mint scan.", totalSupplyAtBlock: 527 },
    },
    eligibleTokenIds: [1, 2],
    revealedTokenIds: [1],
    sealedTokenIds: [2],
    contentHash: "abc123",
    releasedAt: "2026-10-11T14:00:00.000Z",
    productionReady: false,
    ownerApproval: null,
    metadataDirectoryCid: null,
    metadataChecksums: { "1": "aa", "2": "bb" },
    warnings: ["Token 307 is included in this reveal and still has no confirmed standard traits."],
    safety: {
      status: "FAIL",
      checks: [
        { id: "no-leaked-traits", pass: true, detail: "Sealed metadata has no attributes." },
        { id: "owner-approval", pass: false, detail: "Milestone 527 requires approval before it can be marked ready." },
        { id: "metadata-url-resolution", pass: false, detail: "Metadata directory CID has not been supplied yet." },
        { id: "unresolved-token-307", pass: false, detail: "Token 307 is still a 1/1 with no standard traits." },
      ],
    },
    ...extra,
  };
}

describe("reveal admin", () => {
  const dirs: string[] = [];
  const servers: Array<{ close: () => Promise<void> }> = [];
  afterEach(async () => {
    for (const server of servers) await server.close();
    servers.length = 0;
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  it("derives milestone status without treating a draft as published", () => {
    const parsed = parseReleaseManifest(releaseManifest(), "milestone-527-draft");
    expect("error" in parsed).toBe(false);
    const release = parsed as ParsedRelease;
    expect(release.historical).toBe(true);
    expect(release.productionReady).toBe(false);
    expect(release.publishedVerified).toBe(false);
    expect(deriveMilestoneStatus({ mintedAtLeast: 527, mintedSupply: 527, release })).toBe("blocked");
    expect(deriveMilestoneStatus({ mintedAtLeast: 1111, mintedSupply: 527, release: null })).toBe("not-reached");
    expect(deriveMilestoneStatus({ mintedAtLeast: 527, mintedSupply: 527, release: null })).toBe("eligible");
    expect(deriveMilestoneStatus({
      mintedAtLeast: 527,
      mintedSupply: 527,
      release: { ...release, productionReady: true, checks: release.checks.map((check) => ({ ...check, pass: true })) },
    })).toBe("ready-for-review");
    expect(deriveMilestoneStatus({
      mintedAtLeast: 527,
      mintedSupply: 527,
      release: { ...release, publishedVerified: true, productionReady: true, checks: release.checks.map((check) => ({ ...check, pass: true })) },
    })).toBe("ready-for-review");
    const approvalOnly = parseReleaseManifest(releaseManifest({
      warnings: [],
      safety: {
        status: "FAIL",
        checks: [
          { id: "owner-approval", pass: false, detail: "Approval has not been recorded." },
          { id: "metadata-url-resolution", pass: false, detail: "Metadata directory CID has not been supplied yet." },
        ],
      },
    }), "draft");
    expect(deriveMilestoneStatus({
      mintedAtLeast: 527,
      mintedSupply: 527,
      release: approvalOnly as ParsedRelease,
    })).toBe("draft-prepared");
    expect(formatIdSpan([9, 2, 5])).toBe("3 token ids, not a single range");
    expect(formatIdSpan([1, 2, 3])).toBe("1–3");
    const groups = classifyChecks(release.checks);
    expect(groups.blockers.map((check) => check.id)).toEqual(["unresolved-token-307"]);
    expect(groups.warnings.map((check) => check.id)).toEqual(["owner-approval", "metadata-url-resolution"]);
    expect(groups.passed.map((check) => check.id)).toEqual(["no-leaked-traits"]);
  });

  it("keeps sealed source traits out of the admin preview", () => {
    const release = parseReleaseManifest(releaseManifest(), "milestone-527-draft") as ParsedRelease;
    const sealed = presentToken({
      tokenId: 2,
      release,
      metadata: {
        name: "Scrapjack",
        description: "hidden dossier",
        image: "ipfs://secretcid",
        attributes: [{ trait_type: "The Inner Eight", value: "Scrapjack" }],
      },
    });
    expect(sealed.revealStatus).toBe("sealed");
    expect(sealed.name).toBe("SUBJECT: UNKNOWN");
    expect(sealed.attributes).toBeNull();
    expect(sealed.showArtwork).toBe(false);
    expect(JSON.stringify(sealed)).not.toContain("Scrapjack");
    expect(JSON.stringify(sealed)).not.toContain("secretcid");
    const revealed = presentToken({
      tokenId: 1,
      release,
      metadata: {
        name: "Blackwater Rats  #1",
        description: "",
        image: "ipfs://bafybeiexample",
        attributes: [{ trait_type: "Backgrounds", value: "Mustard" }],
      },
    });
    expect(revealed.revealStatus).toBe("revealed");
    expect(revealed.attributes).toEqual([{ trait_type: "Backgrounds", value: "Mustard" }]);
    expect(localProbeStatus(true).uploaded).toBe(false);
  });

  it("serves the local dashboard without publishing or exposing sealed traits", async () => {
    const outputDir = mkdtempSync(join(tmpdir(), "bw-admin-"));
    dirs.push(outputDir);
    const releaseDir = join(outputDir, "milestone-527-draft");
    mkdirSync(join(releaseDir, "metadata"), { recursive: true });
    writeFileSync(join(releaseDir, "manifest.json"), JSON.stringify(releaseManifest()));
    writeFileSync(join(releaseDir, "metadata", "1"), JSON.stringify({
      name: "Blackwater Rats  #1",
      description: "",
      image: "ipfs://bafybeiexample",
      attributes: [{ trait_type: "Backgrounds", value: "Mustard" }],
    }));
    writeFileSync(join(releaseDir, "metadata", "2"), JSON.stringify({
      name: "Scrapjack",
      description: "hidden dossier",
      image: "ipfs://secretcid",
      attributes: [{ trait_type: "The Inner Eight", value: "Scrapjack" }],
    }));
    const probeDir = join(outputDir, "probe");
    mkdirSync(probeDir);
    writeFileSync(join(probeDir, "1"), "{}\n");
    writeFileSync(join(probeDir, "2"), "{}\n");
    const artworkReportPath = join(outputDir, "artwork.json");
    writeFileSync(artworkReportPath, JSON.stringify({
      counts: { sampled: 2, verified: 1, temporary_gateway_failure: 1, invalid_image_data: 0, untested: 4442 },
      results: [
        { tokenId: 178, verdict: "verified", attempts: [{ outcome: "verified", kind: "png", bytes: 10 }] },
        { tokenId: 1, verdict: "temporary_gateway_failure", attempts: [{ outcome: "temporary_failure" }] },
      ],
    }));
    const server = await startAdminServer({
      repoRoot,
      outputDir,
      artworkReportPath,
      probeDir,
      port: 0,
      supply: { minted: 527, source: "recorded-snapshot", detail: "Recorded snapshot supply is 527." },
    });
    servers.push(server);
    expect(server.url.startsWith("http://127.0.0.1:")).toBe(true);
    expect(server.host).toBe("127.0.0.1");

    const page = await fetch(server.url);
    const html = await page.text();
    expect(html).toContain("Milestone 600");
    expect(html).toContain("Milestone 4444");
    expect(html).toContain("Upcoming");
    expect(html).toContain("73 mints until the first reveal");
    expect(html).toContain("Waiting for the collection to reach 600 minted Rats.");
    expect(html).not.toContain("Milestone 527");
    expect(html).toContain("/brand/blackwater-logo.png");
    expect(html).toContain("What needs doing");
    const logo = await fetch(`${server.url}brand/blackwater-logo.png`);
    expect(logo.status).toBe(200);
    expect(logo.headers.get("content-type")).toContain("image/png");
    expect((await fetch(`${server.url}brand/other.png`)).status).toBe(404);
    expect(html).toContain("0 / 8");
    expect(html).not.toContain("Scrapjack");
    expect(html).not.toContain("metadata.csv");
    expect(html).not.toContain("/Users/");
    expect(html).not.toContain("0xc6a0b644");
    expect(html).not.toContain("Published and verified");

    const releases = await (await fetch(`${server.url}releases?milestone=milestone-600`)).text();
    expect(releases).toContain("Waiting for the collection to reach 600 minted Rats.");
    expect(releases).not.toContain("DRAFT — NOT PRODUCTION READY");
    expect(releases).toContain("Prepare");
    expect(releases).toContain("Verify");
    expect(releases).toContain("Publish");
    expect(releases).toContain("Confirm");
    const metadata = await (await fetch(`${server.url}metadata`)).text();
    expect(metadata).toContain("Rat number");
    expect(metadata).toContain("Rotjaw");
    expect(metadata).toContain("1/1 Scavengers");
    const ipfs = await (await fetch(`${server.url}ipfs`)).text();
    expect(ipfs).toContain("Directory test");
    expect(ipfs).toContain("has not yet been checked against the local release files");
    const activity = await (await fetch(`${server.url}activity`)).text();
    expect(activity).toContain("Milestone 527 historical test");
    expect(activity).toContain("SUPERSEDED — HISTORICAL TEST ONLY");
    expect(activity).not.toContain("Scrapjack");

    const dashboard = await (await fetch(`${server.url}api/dashboard`)).json() as {
      milestones: { mintedAtLeast: number; status: string }[];
      firstReveal: { productionReady: boolean; approved: boolean; fileCount: number; metadataDirectoryCid: string | null };
      progress: { publishedMilestones: number };
      ipfs: { artwork: { verified: number; temporaryFailures: number; untested: number }; probe: { uploaded: boolean } };
    };
    expect(dashboard.milestones.map((stage) => stage.mintedAtLeast)).toEqual([600, 1111, 1550, 2222, 2550, 3333, 3550, 4444]);
    expect(dashboard.milestones[0]?.status).toBe("not-reached");
    expect(dashboard.milestones[1]?.status).toBe("not-reached");
    expect(dashboard.firstReveal).toBeNull();
    expect(dashboard.progress.publishedMilestones).toBe(0);
    expect(dashboard.ipfs.artwork.verified).toBe(1);
    expect(dashboard.ipfs.artwork.temporaryFailures).toBe(1);
    expect(dashboard.ipfs.artwork.untested).toBe(4442);
    expect(dashboard.ipfs.probe.uploaded).toBe(false);
    expect(JSON.stringify(dashboard)).not.toContain("secretcid");

    const sealed = await (await fetch(`${server.url}api/tokens/2`)).json() as { name: string; attributes: unknown; showArtwork: boolean };
    expect(sealed.name).toBe("No release");
    expect(sealed.attributes).toBeNull();
    expect(sealed.showArtwork).toBe(false);
    expect(JSON.stringify(sealed)).not.toContain("Scrapjack");
    const sealedPage = await (await fetch(`${server.url}token?id=2`)).text();
    expect(sealedPage).not.toContain("Scrapjack");
    expect(sealedPage).not.toContain("secretcid");

    const revealed = await (await fetch(`${server.url}api/tokens/1`)).json() as { name: string; showArtwork: boolean };
    expect(revealed.name).toBe("No release");
    expect(revealed.showArtwork).toBe(false);
    const rotjaw = await (await fetch(`${server.url}api/tokens/307`)).json() as {
      name: string;
      showArtwork: boolean;
      image: string | null;
      attributes: { trait_type: string; value: string }[] | null;
    };
    expect(rotjaw.name).toBe("Rotjaw");
    expect(rotjaw.showArtwork).toBe(false);
    expect(rotjaw.image).toBeNull();
    expect(rotjaw.attributes).toEqual([{ trait_type: "1/1", value: "Scavengers" }]);
    expect(await (await fetch(`${server.url}api/tokens/99999`)).status).toBe(400);

    const app = readFileSync(join(repoRoot, "src", "App.tsx"), "utf8");
    const home = readFileSync(join(repoRoot, "index.vite.html"), "utf8");
    expect(app).not.toContain("Reveal Admin");
    expect(home).not.toContain("reveal-admin");
    expect(readFileSync(join(repoRoot, "tools", "reveal-manager", "admin", "admin.css"), "utf8")).toContain("--accent");
    expect(readFileSync(join(repoRoot, "tools", "reveal-manager", "admin", "admin.css"), "utf8")).toContain("overflow-wrap");
  });

  it("does not invent a release when the output directory is empty", () => {
    const dashboard = buildAdminDashboard({
      mintedSupply: 527,
      supplySource: "recorded-snapshot",
      supplyDetail: "Recorded snapshot supply is 527.",
      releases: [],
      artwork: null,
      probe: localProbeStatus(false),
    });
    expect(dashboard.history).toEqual([]);
    expect(dashboard.firstReveal).toBeNull();
    expect(dashboard.lastRecordedRelease).toBeNull();
    expect(dashboard.milestones[0]?.status).toBe("not-reached");
    expect(dashboard.currentMilestone).toBeNull();
    expect(dashboard.nextMilestone?.label).toBe("Milestone 600");
    expect(dashboard.ipfs.metadataCid).toBeNull();
  });

  it("lists the admin command in local help", async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (message?: unknown) => {
      lines.push(String(message));
    };
    try {
      expect(await run(["help"])).toBe(0);
    } finally {
      console.log = original;
    }
    expect(lines.join("\n")).toContain("admin [--port");
    expect(lines.join("\n")).toContain("127.0.0.1");
  });
});
