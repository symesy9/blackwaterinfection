import { isAbsolute, relative, resolve } from "node:path";

const FORBIDDEN_DIR_NAMES = ["public", "assets", "dist"] as const;

export function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** Releases must stay off the deployed website tree. */
export function assertLocalOutputPath(repoRoot: string, outDir: string): void {
  const resolved = resolve(outDir);
  for (const name of FORBIDDEN_DIR_NAMES) {
    const forbidden = resolve(repoRoot, name);
    if (isInside(forbidden, resolved)) {
      throw new Error(
        `Refusing to write reveal output into ${name}/. Choose a local directory outside the website.`,
      );
    }
  }
}
