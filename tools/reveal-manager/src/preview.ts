import { createServer, type Server } from "node:http";
import type { ReleaseManifest } from "./release.ts";

export const PREVIEW_HOST = "127.0.0.1";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function buildPreviewHtml(manifest: ReleaseManifest, samples: { sealed: string; revealed: string }): string {
  const rows = manifest.safety.checks
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.id)}</td><td>${item.pass ? "PASS" : "FAIL"}</td><td>${escapeHtml(item.detail)}</td></tr>`,
    )
    .join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Blackwater reveal preview — ${escapeHtml(manifest.milestone.label)}</title>
  <style>
    body { margin: 2rem; font: 14px/1.45 ui-monospace, monospace; background: #111; color: #e8e4d8; }
    h1 { font-size: 1.1rem; }
    .fail { color: #ff8b7a; }
    .pass { color: #b6f2a0; }
    pre { white-space: pre-wrap; background: #1b1b1b; padding: 1rem; }
    td { vertical-align: top; padding: 0.35rem 0.8rem 0.35rem 0; }
  </style>
</head>
<body>
  <p>Local preparation preview. This page is not the public website and does not publish metadata.</p>
  <h1>${escapeHtml(manifest.milestone.label)} — ${manifest.productionReady ? "READY" : "NOT READY"}</h1>
  <p>Contract ${escapeHtml(manifest.collectionContract)} on chain ${manifest.chainId}.</p>
  <p>Block ${manifest.snapshot.blockNumber} ${escapeHtml(manifest.snapshot.blockHash)}</p>
  <p>Revealed ${manifest.revealedTokenIds.length}. Sealed ${manifest.sealedTokenIds.length}. Eligible mints ${manifest.eligibleTokenIds.length}.</p>
  <p class="${manifest.safety.status === "PASS" ? "pass" : "fail"}">Safety ${manifest.safety.status}</p>
  <table>${rows}</table>
  <h2>Sealed sample</h2>
  <pre>${escapeHtml(samples.sealed)}</pre>
  <h2>Revealed sample</h2>
  <pre>${escapeHtml(samples.revealed)}</pre>
</body>
</html>
`;
}

export function startPreviewServer(html: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, PREVIEW_HOST, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://${PREVIEW_HOST}:${port}/`,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });
  });
}
