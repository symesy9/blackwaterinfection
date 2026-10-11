import { createHash } from "node:crypto";

export function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

export function releaseContentHash(checksums: Readonly<Record<string, string>>): string {
  const lines = Object.keys(checksums)
    .sort((a, b) => Number(a) - Number(b))
    .map((id) => `${id}:${checksums[id]}`);
  return sha256(lines.join("\n"));
}
