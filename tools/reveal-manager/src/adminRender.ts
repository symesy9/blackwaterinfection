import type { AdminDashboard, CheckGroups, MilestoneStatus, MilestoneView, ReleaseView, TokenPreview } from "./adminModel.ts";
import { classifyChecks } from "./adminModel.ts";
import type { ChecklistStep, MilestoneChecklist } from "./adminChecklist.ts";
import { stageById } from "./constants.ts";
import { confirmedTokenIdentity } from "./metadataOverrides.ts";
import type { SafetyCheck } from "./safety.ts";

export type AdminPage = "overview" | "releases" | "metadata" | "ipfs" | "activity";

export type AttentionItem = {
  title: string;
  waiting: string;
  detail: string;
  href: string;
  where: string;
  tone: "warn" | "bad";
};

const NAV: { page: AdminPage; href: string; label: string; icon: string }[] = [
  { page: "overview", href: "/", label: "Overview", icon: icon("M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z") },
  { page: "releases", href: "/releases", label: "Releases", icon: icon("M12 3 3 8l9 5 9-5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5") },
  { page: "metadata", href: "/metadata", label: "Metadata", icon: icon("M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15zM16.5 16.5 21 21") },
  { page: "ipfs", href: "/ipfs", label: "IPFS & Verification", icon: icon("M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2") },
  { page: "activity", href: "/activity", label: "Activity", icon: icon("M12 8v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z") },
];

const PHASES: { id: string; title: string; intro: string; ids: string[] }[] = [
  { id: "prepare", title: "Prepare", intro: "The Rat list and the metadata files.", ids: ["snapshot", "eligible-ids", "corrections", "generated"] },
  { id: "verify", title: "Verify", intro: "Check the files, the artwork, and a small test upload.", ids: ["validation", "artwork", "probe"] },
  { id: "publish", title: "Publish", intro: "Upload and approval happen outside this screen.", ids: ["uploaded", "uploaded-verified", "approval"] },
  { id: "confirm", title: "Confirm", intro: "Check Ethereum, then the marketplace.", ids: ["transaction", "on-chain", "marketplace"] },
];

export function friendlyMilestoneStatus(status: MilestoneStatus): string {
  if (status === "not-reached") return "Upcoming";
  if (status === "eligible") return "Ready to prepare";
  if (status === "draft-prepared") return "Draft";
  if (status === "blocked") return "Blocked";
  if (status === "ready-for-review") return "Ready for review";
  return "Published and verified";
}

export function attentionItems(list: MilestoneChecklist | null): AttentionItem[] {
  if (!list) return [];
  const steps = new Map(list.steps.map((step) => [step.id, step]));
  const generated = steps.get("generated");
  const hasRelease = generated?.state === "complete" || generated?.state === "blocked";
  if (!hasRelease) {
    if (list.steps.every((step) => step.state === "not-applicable")) return [];
    return [{
      title: `Prepare the ${list.label} release`,
      waiting: "Waiting on local preparation",
      detail: "Enough Rats have minted for this stage, and no release has been prepared yet.",
      href: `/releases?milestone=${list.milestoneId}`,
      where: "Releases",
      tone: "warn",
    }];
  }
  const items: AttentionItem[] = [];
  if (list.token307Blocked) {
    items.push({
      title: "Confirm Rat #307's traits",
      waiting: "Waiting on Symesy",
      detail: "Token 307 still needs confirmed traits. This screen cannot enter them.",
      href: "/metadata",
      where: "Metadata",
      tone: "warn",
    });
  }
  const validation = steps.get("validation");
  if (validation?.state === "blocked" && !list.token307Blocked) {
    items.push({
      title: "Metadata validation still needs attention",
      waiting: "Waiting on technical verification",
      detail: validation.detail,
      href: `/releases?milestone=${list.milestoneId}#checklist`,
      where: "Releases",
      tone: "bad",
    });
  }
  const artwork = steps.get("artwork");
  if (artwork && artwork.state !== "complete" && artwork.state !== "not-applicable") {
    items.push({
      title: "Verify artwork hosting",
      waiting: artwork.state === "blocked" ? "A check failed" : "Technical check",
      detail: "Some images still need a check. A timeout does not mean an image is missing.",
      href: "/ipfs#artwork",
      where: "IPFS & Verification",
      tone: artwork.state === "blocked" ? "bad" : "warn",
    });
  }
  const probe = steps.get("probe");
  if (probe && probe.state !== "complete" && probe.state !== "not-applicable") {
    items.push({
      title: "Test the IPFS directory",
      waiting: probe.state === "blocked" ? "The test failed" : "Not started",
      detail: "The practice folder has not been confirmed yet. It is not the real Rat metadata.",
      href: "/ipfs#probe",
      where: "IPFS & Verification",
      tone: probe.state === "blocked" ? "bad" : "warn",
    });
  }
  const uploaded = steps.get("uploaded-verified");
  if (uploaded?.state === "blocked" || uploaded?.state === "pending" && steps.get("uploaded")?.state === "complete") {
    items.push({
      title: "Uploaded metadata still needs a check",
      waiting: uploaded.state === "blocked" ? "The files did not match" : "Waiting on technical verification",
      detail: "The uploaded metadata has not yet been checked against the local release files.",
      href: "/ipfs#metadata",
      where: "IPFS & Verification",
      tone: uploaded.state === "blocked" ? "bad" : "warn",
    });
  }
  return items;
}

export function renderAdmin(
  dashboard: AdminDashboard,
  options: { page?: AdminPage; notice?: string | null; milestoneId?: string | null } = {},
): string {
  const page = options.page ?? "overview";
  const notice = options.notice ? `<p class="notice">${escapeHtml(noticeText(options.notice))}</p>` : "";
  const body = page === "releases"
    ? releasesPage(dashboard, options.milestoneId ?? null, options.notice === "saved" || options.notice === "invalid")
    : page === "metadata"
      ? metadataPage(dashboard)
      : page === "ipfs"
        ? ipfsPage(dashboard, options.milestoneId ?? null)
        : page === "activity"
          ? activityPage(dashboard)
          : overviewPage(dashboard);
  return layout(pageTitle(page), page, `${notice}${body}`);
}

export function renderDashboard(dashboard: AdminDashboard, notice?: string | null): string {
  return renderAdmin(dashboard, { page: "overview", notice });
}

export function renderToken(preview: TokenPreview): string {
  const unresolved = preview.validation.startsWith("Unresolved");
  const attributes = preview.attributes
    ? `<ul class="traits">${preview.attributes.map((trait) => `<li><span>${escapeHtml(trait.trait_type)}</span><strong>${escapeHtml(trait.value)}</strong></li>`).join("")}</ul>`
    : `<p class="empty">No traits are shown for this Rat.</p>`;
  const artwork = preview.showArtwork && preview.image
    ? `<figure class="art"><img src="${escapeHtml(gatewayUrl(preview.image))}" alt="Artwork for Rat ${preview.tokenId}" /><figcaption>Revealed artwork</figcaption></figure>`
    : preview.revealStatus === "confirmed"
      ? ""
      : `<div class="sealed-plate"><span>Sealed</span><strong>${escapeHtml(preview.name)}</strong></div>`;
  return layout("Metadata", "metadata", `
    <p class="crumb"><a href="/metadata">Back to Metadata</a></p>
    <h1>Rat ${preview.tokenId.toLocaleString("en-US")}</h1>
    <p class="status" data-status="${preview.revealStatus}">${escapeHtml(revealLabel(preview.revealStatus))}</p>
    ${unresolved ? `<p class="callout" data-tone="warn">Token 307 still needs confirmed traits from Symesy. Add them in the metadata override file, then regenerate the release. This screen cannot add those traits.</p>` : ""}
    ${artwork}
    <dl class="facts">
      ${fact("Rat number", String(preview.tokenId))}
      ${fact("Status", revealLabel(preview.revealStatus))}
      ${fact("Name", preview.name)}
      ${fact("Metadata", preview.validation)}
      ${fact("Description", preview.description === "" ? "Empty, on purpose" : preview.description)}
    </dl>
    <h2>Traits</h2>
    ${attributes}
    ${lookupForm(preview.tokenId)}
  `);
}

function overviewPage(dashboard: AdminDashboard): string {
  const current = dashboard.currentMilestone;
  const first = dashboard.milestones[0] ?? null;
  const attention = attentionItems(current ? checklistFor(dashboard, current.id) : null);
  const minted = dashboard.mintedSupply === null ? "Unknown" : dashboard.mintedSupply.toLocaleString("en-US");
  const reveals = `${dashboard.progress.publishedMilestones} / ${dashboard.progress.milestoneCount}`;
  const remaining = first && dashboard.mintedSupply !== null
    ? Math.max(0, first.mintedAtLeast - dashboard.mintedSupply)
    : null;
  const production = productionStatus(dashboard);
  const waiting = first && remaining !== null && remaining > 0
    ? `Waiting for the collection to reach ${first.mintedAtLeast.toLocaleString("en-US")} minted Rats.`
    : null;
  return `
    <h1>Overview</h1>
    <div class="summary">
      <article>
        <p class="kicker">Minted</p>
        <p class="figure">${escapeHtml(minted)} <span>/ ${dashboard.maxSupply.toLocaleString("en-US")}</span></p>
        ${meter(dashboard.progress.minted, dashboard.progress.maxSupply)}
      </article>
      <article>
        <p class="kicker">Reveals completed</p>
        <p class="figure">${escapeHtml(reveals)}</p>
      </article>
      <article ${first ? `data-status="${first.status}" data-current="true"` : ""}>
        <p class="kicker">First reveal</p>
        <p class="figure">${first ? first.mintedAtLeast.toLocaleString("en-US") : "None"}</p>
        <p class="status">${remaining !== null && remaining > 0 ? `${remaining.toLocaleString("en-US")} mints until the first reveal` : escapeHtml(production)}</p>
      </article>
    </div>
    <p class="quiet">Current production release: ${escapeHtml(production)}</p>
    <section>
      <h2>Reveal stages</h2>
      <ol class="tracker">
        ${dashboard.milestones.map((stage) => trackerItem(stage, stage.id === current?.id)).join("")}
      </ol>
    </section>
    <section id="attention">
      <h2>What needs doing</h2>
      ${attention.length === 0
        ? `<p class="empty">${waiting ?? (current ? "Nothing is waiting on this reveal." : "No reveal stage has been reached.")}</p>`
        : `<div class="attention">${attention.map(attentionCard).join("")}</div>`}
    </section>
  `;
}

function releasesPage(dashboard: AdminDashboard, requested: string | null, notesOpen = false): string {
  const selected = selectedMilestone(dashboard, requested);
  const release = dashboard.releases.find((item) => item.milestoneId === selected.id) ?? null;
  const list = checklistFor(dashboard, selected.id);
  return `
    <h1>Releases</h1>
    <p class="lede">Eight staged reveals. Open a stage to see its summary and checklist.</p>
    <ol class="tracker" aria-label="Reveal stages">
      ${dashboard.milestones.map((stage) => trackerItem(stage, stage.id === dashboard.currentMilestone?.id, stage.id === selected.id)).join("")}
    </ol>
    ${releaseDetail(dashboard, selected, release, list, notesOpen)}
  `;
}

function releaseDetail(
  dashboard: AdminDashboard,
  stage: MilestoneView,
  release: ReleaseView | null,
  list: MilestoneChecklist | null,
  notesOpen = false,
): string {
  if (!release || !list) {
    return `
      <section id="summary" class="panel">
        <h2>Reveal ${stage.mintedAtLeast.toLocaleString("en-US")}</h2>
        <p class="status" data-status="${stage.status}">${escapeHtml(friendlyMilestoneStatus(stage.status))}</p>
        <p class="empty">${stage.status === "not-reached"
          ? `Waiting for the collection to reach ${stage.mintedAtLeast.toLocaleString("en-US")} minted Rats.`
          : "This reveal has not been prepared yet."}</p>
      </section>
      ${list ? checklistBlock(list, false) : ""}
    `;
  }
  const groups = classifyChecks(release.checks);
  const blocker = list.steps.find((step) => step.state === "blocked");
  const next = list.steps.find((step) => step.state === "pending");
  return `
    <section id="summary" class="panel">
      <p class="kicker">${escapeHtml(stage.label)}</p>
      <h2>Reveal ${stage.mintedAtLeast.toLocaleString("en-US")}</h2>
      ${release.productionReady ? "" : `<p class="status-line">DRAFT — NOT PRODUCTION READY</p>`}
      <p class="status" data-status="${stage.status}">${escapeHtml(friendlyMilestoneStatus(stage.status))}</p>
      <dl class="facts">
        ${fact("Rats in this reveal", release.eligibleCount.toLocaleString("en-US"))}
        ${fact("Revealed", release.revealedCount.toLocaleString("en-US"))}
        ${fact("Still sealed", release.sealedCount.toLocaleString("en-US"))}
        ${fact("Approval", release.approved ? "Recorded" : "Not recorded")}
      </dl>
      ${phaseStrip(list)}
      ${blocker ? `<p class="block-line">Blocked by ${escapeHtml(blocker.title)}.</p>` : ""}
      ${next ? `<p class="quiet">Next: ${escapeHtml(next.title)}.</p>` : ""}
    </section>
    ${checklistBlock(list, true)}
    ${checklistForms(list, "releases", notesOpen)}
    <details id="technical" class="panel">
      <summary>Technical details</summary>
      <dl class="facts">
        ${fact("Contract", dashboard.contract)}
        ${fact("Chain", dashboard.chainLabel)}
        ${fact("Snapshot block", String(release.blockNumber))}
        ${fact("Block hash", release.blockHash)}
        ${fact("Metadata hash", release.contentHash)}
        ${fact("Local folder", release.folderName)}
        ${fact("Metadata directory", release.metadataDirectoryCid ?? "Not recorded")}
        ${fact("Prepared", formatWhen(release.releasedAt))}
        ${fact("Token span", release.eligibleSpan)}
        ${fact("Files", release.fileCount.toLocaleString("en-US"))}
        ${fact("On Ethereum", "Not checked yet")}
      </dl>
      ${release.publishedVerified ? `<p class="quiet">A publication flag was found on the manifest. It is not treated as proof that Ethereum was updated.</p>` : ""}
      ${release.evidenceNote ? `<p class="quiet">${escapeHtml(release.evidenceNote)}</p>` : ""}
      ${validationBlock(groups, null)}
      ${release.warnings.length === 0 ? "" : `<h3>Recorded warnings</h3><ul class="plain">${release.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>`}
    </details>
  `;
}

function metadataPage(dashboard: AdminDashboard): string {
  const blocked = dashboard.checklists.find((list) => list.token307Blocked);
  const rotjaw = confirmedTokenIdentity(307);
  return `
    <h1>Metadata</h1>
    <p class="lede">Look up one Rat. Sealed Rats stay hidden.</p>
    ${lookupForm(null)}
    <section>
      <h2>${blocked ? "Needs confirmation" : "Confirmed identity"}</h2>
      ${blocked
        ? `<article class="attention-item" data-tone="warn">
            <h3>Confirm Rat #307's traits</h3>
            <p class="waiting">Waiting on Symesy</p>
            <p>Token 307 is unresolved. Traits have to be added in the override file, then the release is regenerated.</p>
            <a href="/token?id=307">Open Rat 307</a>
          </article>`
        : rotjaw
          ? `<article class="attention-item">
              <h3>${escapeHtml(rotjaw.name)}</h3>
              <p class="waiting">Rat 307 · ${escapeHtml(rotjaw.classification ? `${rotjaw.classification.trait_type} ${rotjaw.classification.value}` : "Confirmed")}</p>
              <p>Symesy confirmed this name and 1/1 classification. Artwork stays hidden until a production release includes this Rat.</p>
              <a href="/token?id=307">Open Rat 307</a>
            </article>`
          : `<p class="empty">No Rat is waiting on confirmed traits.</p>`}
    </section>
  `;
}

function ipfsPage(dashboard: AdminDashboard, requested: string | null): string {
  const stage = selectedMilestone(dashboard, requested);
  const list = checklistFor(dashboard, stage.id);
  const artwork = dashboard.ipfs.artwork;
  const verifiedStep = list?.steps.find((step) => step.id === "uploaded-verified");
  const metadataCopy = metadataCheckCopy(verifiedStep, dashboard.ipfs.metadataCid);
  const rows = artwork
    ? artwork.rows.map((row) => `<li><span>Rat ${row.tokenId}</span> ${escapeHtml(rowLabel(row.verdict))}${row.kind ? ` · ${escapeHtml(row.kind)}` : ""}${row.bytes ? ` · ${row.bytes.toLocaleString("en-US")} bytes` : ""}</li>`).join("")
    : "";
  return `
    <h1>IPFS & Verification</h1>
    <p class="lede">Checks only. Nothing is uploaded from here.</p>
    <section id="artwork" class="panel">
      <h2>Artwork hosting</h2>
      <p>${artwork ? "Are the images available where they are hosted?" : "No artwork check has been recorded yet."}</p>
      ${artwork ? `<dl class="facts">
        ${fact("Confirmed", String(artwork.verified))}
        ${fact("Try again", String(artwork.temporaryFailures))}
        ${fact("Invalid", String(artwork.invalidImageData))}
        ${fact("Not tested", artwork.untested.toLocaleString("en-US"))}
      </dl>${artwork.invalidImageData > 0 ? `<p class="callout" data-tone="bad">At least one sampled file was not a valid image.</p>` : ""}
      <details><summary>Images already checked</summary><ul class="plain">${rows}</ul></details>` : `<p class="empty">No sample has been recorded.</p>`}
    </section>
    <section id="probe" class="panel">
      <h2>Test upload</h2>
      <p>Directory test. ${escapeHtml(probeCopy(dashboard.ipfs.probe.ready))}</p>
      ${list && !list.steps.every((step) => step.state === "not-applicable") ? verifyForm(list, "probe", "Run the directory test") : `<p class="empty">This opens once a reveal stage has been reached.</p>`}
    </section>
    <section id="metadata" class="panel">
      <h2>Reveal metadata</h2>
      <p>${escapeHtml(metadataCopy)}</p>
      ${list && !list.steps.every((step) => step.state === "not-applicable") ? verifyForm(list, "metadata", "Check the uploaded files") : ""}
    </section>
    ${list && !list.steps.every((step) => step.state === "not-applicable") ? `<details class="panel"><summary>Provider, directory code, and gateway</summary>${checklistForms(list, "ipfs")}</details>` : ""}
  `;
}

function activityPage(dashboard: AdminDashboard): string {
  const events = activityEvents(dashboard);
  return `
    <h1>Activity</h1>
    <p class="lede">Most recent first.</p>
    ${events.length === 0
      ? `<p class="empty">Nothing has been recorded yet.</p>`
      : `<ol class="activity">${events.map(activityCard).join("")}</ol>`}
  `;
}

function checklistBlock(list: MilestoneChecklist, open: boolean): string {
  const phases = PHASES.map((phase) => ({
    ...phase,
    steps: phase.ids.flatMap((id) => {
      const step = list.steps.find((item) => item.id === id);
      return step ? [step] : [];
    }),
  }));
  const known = new Set(PHASES.flatMap((phase) => phase.ids));
  const extra = list.steps.filter((step) => !known.has(step.id));
  const body = `
    ${list.token307Blocked ? `<p class="callout" data-tone="warn">Token 307 is unresolved. Confirmed traits have to be added through the metadata override file, then the release must be regenerated and validated. This screen cannot bypass that.</p>` : ""}
    <ul class="legend">
      <li data-group="completed">Work completed</li>
      <li data-group="awaiting-symesy">Waiting on Symesy</li>
      <li data-group="verification">Technical verification still required</li>
      <li data-group="not-performed">Not performed yet</li>
    </ul>
    ${phases.map((phase) => `<section id="${phase.id}"><h3>${escapeHtml(phase.title)}</h3><p class="quiet">${escapeHtml(phase.intro)}</p><ol class="steps">${phase.steps.map(stepItem).join("")}</ol></section>`).join("")}
    ${extra.length === 0 ? "" : `<section><h3>Other</h3><ol class="steps">${extra.map(stepItem).join("")}</ol></section>`}
  `;
  if (open) {
    return `<section id="checklist"><h2>Checklist</h2><p class="quiet">${escapeHtml(countStates(list))}</p>${body}</section>`;
  }
  return `<details id="checklist"><summary>Checklist — not started</summary>${body}</details>`;
}

function checklistForms(list: MilestoneChecklist, next = "releases", notesOpen = false): string {
  if (list.steps.every((step) => step.state === "not-applicable")) {
    return `<p class="quiet">Notes open once this reveal is reached.</p>`;
  }
  const form = `<form class="record-form" method="post" action="/checklist/notes">
      <input type="hidden" name="milestone" value="${escapeHtml(list.milestoneId)}" />
      <input type="hidden" name="next" value="${escapeHtml(next)}" />
      <p class="quiet">Saved on this computer only. A typed code is a note, not proof.</p>
      <label>IPFS provider<input name="ipfsProvider" maxlength="80" value="${escapeHtml(list.notes.ipfsProvider)}" /></label>
      <label>Metadata directory<input name="metadataDirectoryCid" spellcheck="false" autocomplete="off" value="${escapeHtml(list.notes.metadataDirectoryCid)}" /></label>
      <label>Test directory<input name="probeDirectoryCid" spellcheck="false" autocomplete="off" value="${escapeHtml(list.notes.probeDirectoryCid)}" /></label>
      <label>Gateway<input name="gatewayUrl" placeholder="https://gateway.pinata.cloud/ipfs" spellcheck="false" value="${escapeHtml(list.notes.gatewayUrl)}" /></label>
      <label>Approval reference<input name="ownerApprovalReference" maxlength="200" value="${escapeHtml(list.notes.ownerApprovalReference)}" /></label>
      <label>Transaction<input name="transactionHash" spellcheck="false" autocomplete="off" value="${escapeHtml(list.notes.transactionHash)}" /></label>
      <label>Marketplace notes<textarea name="marketplaceNotes" maxlength="1000">${escapeHtml(list.notes.marketplaceNotes)}</textarea></label>
      <label>Note<textarea name="generalNote" maxlength="1000">${escapeHtml(list.notes.generalNote)}</textarea></label>
      <button type="submit">Save notes</button>
    </form>`;
  if (next !== "releases") return form;
  return `<details id="notes" class="panel" ${notesOpen ? "open" : ""}><summary>Notes</summary>${form}</details>`;
}

function verifyForm(list: MilestoneChecklist, kind: "metadata" | "probe", label: string): string {
  return `<form method="post" action="/checklist/verify">
    <input type="hidden" name="milestone" value="${escapeHtml(list.milestoneId)}" />
    <input type="hidden" name="kind" value="${kind}" />
    <input type="hidden" name="next" value="ipfs" />
    <button type="submit">${escapeHtml(label)}</button>
  </form>`;
}

function validationBlock(groups: CheckGroups, note: string | null): string {
  return `<h3>Validation checks</h3>
    ${note ? `<p class="quiet">${escapeHtml(note)}</p>` : ""}
    ${checkList("Passed", groups.passed, "ok")}
    ${checkList("Still open", groups.warnings, "warn")}
    ${checkList("Blocking the release", groups.blockers, "bad")}`;
}

function checkList(title: string, checks: SafetyCheck[], tone: string): string {
  if (checks.length === 0) return `<h3>${escapeHtml(title)}</h3><p class="empty">None.</p>`;
  return `<h3>${escapeHtml(title)}</h3><ul class="checks" data-tone="${tone}">${checks.map((check) => `<li><strong>${escapeHtml(check.detail)}</strong></li>`).join("")}</ul>`;
}

function activityEvents(dashboard: AdminDashboard): { at: string | null; title: string; detail: string; technical: string | null }[] {
  const events: { at: string | null; title: string; detail: string; technical: string | null }[] = [];
  for (const entry of dashboard.history) {
    if (!entry.readable) {
      events.push({ at: null, title: "A release record could not be read", detail: entry.message, technical: entry.folderName });
      continue;
    }
    events.push({
      at: entry.releasedAt,
      title: entry.historical ? `${entry.label} historical test` : `${entry.label} prepared`,
      detail: entry.historical
        ? "SUPERSEDED — HISTORICAL TEST ONLY. This draft is not a production release and is not counted as published."
        : entry.releaseStatus === "draft"
          ? `A local draft was saved. Approval is ${entry.approved ? "recorded" : "not recorded"}. On Ethereum: ${entry.onChain}.`
          : `Safety checks passed. Approval is ${entry.approved ? "recorded" : "not recorded"}. On Ethereum: ${entry.onChain}.`,
      technical: `Folder ${entry.folderName}. Block ${entry.blockNumber}. Metadata hash ${entry.contentHash}.`,
    });
  }
  for (const list of dashboard.checklists) {
    for (const item of list.history) {
      const title = item.action === "notes"
        ? `Notes saved for ${list.label}`
        : item.action === "metadata-check"
          ? `Metadata check for ${list.label}`
          : `Directory test for ${list.label}`;
      events.push({ at: item.at, title, detail: item.summary, technical: null });
    }
  }
  return events.sort((left, right) => {
    if (left.at && right.at) return right.at.localeCompare(left.at);
    if (left.at) return -1;
    if (right.at) return 1;
    return 0;
  });
}

function activityCard(event: { at: string | null; title: string; detail: string; technical: string | null }): string {
  return `<li>
    <p class="when">${event.at ? escapeHtml(formatWhen(event.at)) : "Time not recorded"}</p>
    <h3>${escapeHtml(event.title)}</h3>
    <p>${escapeHtml(event.detail)}</p>
    ${event.technical ? `<details><summary>Technical details</summary><p class="mono">${escapeHtml(event.technical)}</p></details>` : ""}
  </li>`;
}

function attentionCard(item: AttentionItem): string {
  return `<article class="attention-item" data-tone="${item.tone}">
    <h3>${escapeHtml(item.title)}</h3>
    <p class="waiting">${escapeHtml(item.waiting)}</p>
    <p>${escapeHtml(item.detail)}</p>
    <a href="${escapeHtml(item.href)}">Open ${escapeHtml(item.where)}</a>
  </article>`;
}

function trackerItem(stage: MilestoneView, current: boolean, selected = false): string {
  const progress = stage.status === "published-verified" ? "done" : current ? "current" : "upcoming";
  return `<li data-status="${stage.status}" data-progress="${progress}" ${current ? `data-current="true"` : ""}>
    <a href="/releases?milestone=${escapeHtml(stage.id)}" ${selected ? `aria-current="page"` : ""}>
      <span class="count">${stage.mintedAtLeast.toLocaleString("en-US")}</span>
      <span class="visually-hidden">${escapeHtml(stage.label)}</span>
      <span class="status">${escapeHtml(friendlyMilestoneStatus(stage.status))}</span>
    </a>
  </li>`;
}

function phaseStrip(list: MilestoneChecklist): string {
  const phases = PHASES.map((phase) => {
    const steps = phase.ids.flatMap((id) => {
      const step = list.steps.find((item) => item.id === id);
      return step ? [step] : [];
    });
    return { ...phase, tone: phaseTone(steps) };
  });
  const firstOpen = phases.findIndex((phase) => phase.tone !== "done");
  const shown = phases.map((phase, index) => ({
    ...phase,
    tone: phase.tone === "waiting" && index === firstOpen ? "current" as const : phase.tone,
  }));
  const working = shown.find((phase) => phase.tone === "attention" || phase.tone === "current");
  const toneLabel = { done: "Done", attention: "Needs attention", current: "In progress", waiting: "Not started" };
  return `<p class="quiet">${working ? `Working on ${working.title}.` : "Every stage is complete."}</p>
    <ol class="phase-strip">${shown.map((phase) => `<li data-tone="${phase.tone}"><a href="#${phase.id}"><strong>${escapeHtml(phase.title)}</strong><span>${toneLabel[phase.tone]}</span></a></li>`).join("")}</ol>`;
}

function phaseTone(steps: ChecklistStep[]): "done" | "attention" | "current" | "waiting" {
  if (steps.length === 0 || steps.every((step) => step.state === "complete" || step.state === "not-applicable")) return "done";
  if (steps.some((step) => step.state === "blocked")) return "attention";
  if (steps.some((step) => step.state === "complete")) return "current";
  return "waiting";
}

function icon(markup: string): string {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${markup}"/></svg>`;
}

function stepItem(item: ChecklistStep): string {
  return `<li data-state="${item.state}" data-group="${item.group}" data-tone="${stepTone(item)}">
    <span class="state">${escapeHtml(item.stateLabel)}</span>
    <div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.detail)}</p></div>
  </li>`;
}

function lookupForm(current: number | null): string {
  return `<form class="lookup" action="/token" method="get">
    <label for="token-id">Enter Rat number
      <input id="token-id" name="id" type="number" min="1" max="4444" required inputmode="numeric" placeholder="1–4444" ${current ? `value="${current}"` : ""} />
    </label>
    <button type="submit">Look up</button>
  </form>`;
}

function layout(title: string, page: AdminPage, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)} — Blackwater Reveal</title>
  <link rel="icon" href="/brand/blackwater-logo.png" type="image/png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700&amp;family=Share+Tech+Mono&amp;display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/admin.css" />
</head>
<body>
  <div class="app">
    <input id="nav-toggle" class="nav-toggle" type="checkbox" />
    <header class="topbar">
      <label class="menu-button" for="nav-toggle">Menu</label>
      <a href="/">Reveal Manager</a>
    </header>
    <aside>
      <a class="brand-lockup" href="/">
        <img class="brand-logo" src="/brand/blackwater-logo.png" alt="" width="44" height="44" />
        <span>
          <span class="brand-name">Blackwater</span>
          <span class="brand-title">Reveal Manager</span>
        </span>
      </a>
      <nav class="primary" aria-label="Sections">
        ${NAV.map((item) => `<a href="${item.href}" ${item.page === page ? `aria-current="page"` : ""}>${item.icon}<span>${escapeHtml(item.label)}</span></a>`).join("")}
      </nav>
    </aside>
    <main>${body}</main>
  </div>
</body>
</html>`;
}

function pageTitle(page: AdminPage): string {
  return NAV.find((item) => item.page === page)?.label ?? "Overview";
}

function selectedMilestone(dashboard: AdminDashboard, requested: string | null): MilestoneView {
  const stage = requested ? stageById(requested) : null;
  const wanted = stage?.id ?? dashboard.currentMilestone?.id ?? dashboard.milestones[0]?.id;
  return dashboard.milestones.find((item) => item.id === wanted) ?? dashboard.milestones[0]!;
}

function checklistFor(dashboard: AdminDashboard, id: string): MilestoneChecklist | null {
  return dashboard.checklists.find((list) => list.milestoneId === id) ?? null;
}

function metadataCheckCopy(step: ChecklistStep | undefined, cid: string | null): string {
  if (step?.state === "complete") return "The uploaded files match this release. Nothing was uploaded from this screen.";
  if (step?.state === "blocked") return "The uploaded files do not match the local release. Nothing was uploaded from this screen.";
  if (step && /could not/i.test(step.detail)) return "The gateway check could not be completed. Nothing was uploaded from this screen.";
  if (!cid) return "The uploaded metadata has not yet been checked against the local release files. No directory CID is recorded on the release.";
  return "The uploaded metadata has not yet been checked against the local release files.";
}

function probeCopy(ready: boolean): string {
  return ready
    ? "The practice files are on this computer. They have not been treated as an upload."
    : "The practice files were not found on this computer. Nothing has been uploaded.";
}

function stepTone(item: ChecklistStep): string {
  if (item.state === "complete") return "ok";
  if (item.state === "blocked" && item.group === "verification") return "bad";
  if (item.state === "blocked" || item.state === "pending") return "warn";
  return "muted";
}

function countStates(list: MilestoneChecklist): string {
  const count = (state: string) => list.steps.filter((step) => step.state === state).length;
  return `${count("complete")} complete · ${count("blocked")} blocked · ${count("pending")} pending · ${count("not-applicable")} not applicable`;
}

function revealLabel(status: TokenPreview["revealStatus"]): string {
  if (status === "revealed") return "Revealed in this draft";
  if (status === "sealed") return "Sealed";
  if (status === "confirmed") return "Confirmed identity";
  return "No release to read";
}

function productionStatus(dashboard: AdminDashboard): string {
  const first = dashboard.milestones[0];
  if (!first) return "No reveal is configured.";
  if (!dashboard.firstReveal && first.status === "not-reached") {
    return `Waiting for the collection to reach ${first.mintedAtLeast.toLocaleString("en-US")} minted Rats.`;
  }
  if (!dashboard.firstReveal && first.status === "eligible") {
    return `Minted supply has reached ${first.mintedAtLeast.toLocaleString("en-US")}. The release has not been prepared.`;
  }
  return friendlyMilestoneStatus(first.status);
}

function fact(label: string, value: string): string {
  return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function meter(minted: number | null, maxSupply: number): string {
  const width = minted === null || maxSupply === 0 ? 0 : Math.max(0, Math.min(100, (minted / maxSupply) * 100));
  return `<div class="meter" aria-hidden="true"><span style="width:${width.toFixed(2)}%"></span></div>`;
}

function rowLabel(verdict: "verified" | "temporary-failure" | "invalid-image"): string {
  if (verdict === "verified") return "Image confirmed";
  if (verdict === "invalid-image") return "Invalid image";
  return "Gateway timed out or blocked the request";
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC`;
}

function noticeText(code: string): string {
  const messages: Record<string, string> = {
    saved: "Notes saved on this computer. They are not proof of an upload, approval, or transaction.",
    invalid: "The note was not saved. Check the CID, gateway address, and transaction hash.",
    verified: "The gateway check finished. The result is shown below.",
    "no-release": "There is no local release to compare.",
    "no-cid": "Save a directory CID before running that check.",
  };
  return messages[code] ?? "The request was received.";
}

function gatewayUrl(image: string): string {
  if (!image.startsWith("ipfs://")) return image;
  return `https://gateway.pinata.cloud/ipfs/${image.slice("ipfs://".length)}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
