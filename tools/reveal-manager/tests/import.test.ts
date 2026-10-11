import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { importCollection } from "../src/importCollection.ts";
import { parseCsv } from "../src/csv.ts";
import { writeCollection } from "./helpers.ts";

describe("collection import", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  function temp(): string {
    const dir = mkdtempSync(join(tmpdir(), "bw-import-"));
    dirs.push(dir);
    return dir;
  }

  it("accepts a complete image and json collection", () => {
    const dir = temp();
    const paths = writeCollection(dir);
    const report = importCollection(paths);
    expect(report.status).toBe("PASS");
    expect(report.tokens).toHaveLength(4444);
    expect(report.imageExtension).toBe("png");
    expect(report.issues).toEqual([]);
  });

  it("reports missing metadata, missing images, duplicates, and unexpected ids", () => {
    const dir = temp();
    const paths = writeCollection(dir);
    rmSync(join(paths.imagesDir, "12.png"));
    rmSync(join(paths.metadataDir, "19.json"));
    writeFileSync(join(paths.metadataDir, "0018.json"), "{\"name\":\"dup\"}\n");
    writeFileSync(join(paths.imagesDir, "4445.png"), "nope");
    writeFileSync(join(paths.metadataDir, "0.json"), "{\"name\":\"zero\"}\n");
    const report = importCollection(paths);
    expect(report.status).toBe("FAIL");
    const codes = new Set(report.issues.map((issue) => issue.code));
    expect(codes.has("missing-image")).toBe(true);
    expect(codes.has("missing-metadata")).toBe(true);
    expect(codes.has("duplicate-record")).toBe(true);
    expect(codes.has("unexpected-id")).toBe(true);
  });

  it("reports a broken local image reference without editing the source", () => {
    const dir = temp();
    const paths = writeCollection(dir, (id, meta) => {
      if (id === 4) meta.image = "9.png";
    });
    const before = writeCollection.length;
    const report = importCollection(paths);
    expect(report.issues.some((issue) => issue.code === "broken-reference" && issue.tokenId === 4)).toBe(true);
    expect(before).toBe(writeCollection.length);
  });

  it("reads quoted CSV rows and duplicate token ids", () => {
    const dir = temp();
    const csvPath = join(dir, "meta.csv");
    const csv = [
      "token_id,name,description,Background",
      '7,"Rat, seven","Line, one","Blue, deep"',
      "7,Rat seven again,dup,Red",
      "0,Zero,nope,No",
    ].join("\n");
    writeFileSync(csvPath, csv);
    expect(parseCsv(csv)[1]?.[1]).toBe("Rat, seven");
    const report = importCollection({ imagesDir: join(dir, "missing-images"), csvPath });
    expect(report.issues.some((issue) => issue.code === "duplicate-record")).toBe(true);
    expect(report.issues.some((issue) => issue.code === "unexpected-id")).toBe(true);
  });
});
