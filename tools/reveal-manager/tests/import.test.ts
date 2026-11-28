import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { importCollection } from "../src/importCollection.ts";
import { parseCsv } from "../src/csv.ts";
import { writeCollection } from "./helpers.ts";

const officialCsv = fileURLToPath(new URL("../imports/metadata.csv", import.meta.url));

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
  }, 30_000);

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
  }, 30_000);

  it("reports a broken local image reference without editing the source", () => {
    const dir = temp();
    const paths = writeCollection(dir, (id, meta) => {
      if (id === 4) meta.image = "9.png";
    });
    const before = writeCollection.length;
    const report = importCollection(paths);
    expect(report.issues.some((issue) => issue.code === "broken-reference" && issue.tokenId === 4)).toBe(true);
    expect(before).toBe(writeCollection.length);
  }, 30_000);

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

  it("converts a Bueno row, trims trait whitespace, and keeps blank traits out", () => {
    const dir = temp();
    const csvPath = join(dir, "bueno.csv");
    const csv = [
      "id,name,description,image,Backgrounds,Clothing,Eyes,Factions,Fur,Head,Mouth,Hoodies,Masks,The Inner Eight,1/1",
      '8,"Blackwater Rats  #8","","ipfs://bafybeiaaaaaaaaaaaaaaaaaaaaa","Cyan","Subject ",,"Labs ",,,,"Undertow","First Exposure",,',
      '9,Rat Nine,"","ipfs://not-a-cid","Cyan",,,,,,,,,,,',
      '10,Rat Ten,"","ipfs://bafybeibbbbbbbbbbbbbbbbbbbbb/10.png","Cyan",,,,,,,,,,,',
      '11,,"","ipfs://bafybeiccccccccccccccccccccccccc","Cyan",,,,,,,,,,,',
      '12,Rat Twelve,"","ipfs://bafybeiddddddddddddddddddddddd","Cyan",,,,,,,,,,,',
      '12,Rat Twelve Again,"","ipfs://bafybeieeeeeeeeeeeeeeeeeeeeeee","Cyan",,,,,,,,,,,',
      '13,Rat Thirteen,"","ipfs://bafybeiddddddddddddddddddddddd","Cyan",,,,,,,,,,,',
      '0,Zero,"","ipfs://bafybeifffffffffffffffffffffffff","Cyan",,,,,,,,,,,',
    ].join("\n");
    writeFileSync(csvPath, csv);
    const before = readFileSync(csvPath);
    const report = importCollection({ csvPath });
    expect(readFileSync(csvPath).equals(before)).toBe(true);
    expect(report.status).toBe("FAIL");
    const codes = new Set(report.issues.map((issue) => issue.code));
    expect(codes.has("invalid-ipfs-image")).toBe(true);
    expect(codes.has("ipfs-directory-path")).toBe(true);
    expect(codes.has("missing-name")).toBe(true);
    expect(codes.has("duplicate-record")).toBe(true);
    expect(codes.has("duplicate-image")).toBe(true);
    expect(codes.has("unexpected-id")).toBe(true);
    expect(codes.has("missing-metadata")).toBe(true);
    const token = report.tokens.find((item) => item.tokenId === 8);
    expect(token?.name).toBe("Blackwater Rats  #8");
    expect(token?.description).toBe("");
    expect(token?.sourceImageField).toBe("ipfs://bafybeiaaaaaaaaaaaaaaaaaaaaa");
    expect(token?.attributes).toEqual([
      { trait_type: "Backgrounds", value: "Cyan" },
      { trait_type: "Clothing", value: "Subject" },
      { trait_type: "Factions", value: "Labs" },
      { trait_type: "Hoodies", value: "Undertow" },
      { trait_type: "Masks", value: "First Exposure" },
    ]);
    expect(token?.attributes.some((attribute) => attribute.trait_type === "Eyes")).toBe(false);
    expect(token?.attributes.some((attribute) => attribute.trait_type === "1/1")).toBe(false);
    expect(report.audit?.whitespace).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ column: "Clothing", raw: "Subject ", trimmed: "Subject" }),
        expect.objectContaining({ column: "Factions", raw: "Labs ", trimmed: "Labs" }),
      ]),
    );
  });

  it("imports all 4,444 official Bueno records without changing the CSV", () => {
    const before = readFileSync(officialCsv);
    const report = importCollection({ csvPath: officialCsv });
    expect(readFileSync(officialCsv).equals(before)).toBe(true);
    expect(report.status).toBe("PASS");
    expect(report.issues).toEqual([]);
    expect(report.tokens).toHaveLength(4444);
    expect(report.imageMode).toBe("ipfs-file");
    expect(report.tokens.map((token) => token.tokenId)).toEqual(report.tokens.map((_, index) => index + 1));
    expect(new Set(report.tokens.map((token) => token.sourceImageField)).size).toBe(4444);
    expect(report.tokens.every((token) => token.sourceImageField?.startsWith("ipfs://"))).toBe(true);
    expect(report.tokens.every((token) => !token.sourceImageField?.includes("/ipfs/") && !token.sourceImageField?.slice(7).includes("/"))).toBe(true);

    const standard = report.tokens[0]!;
    expect(standard.name).toBe("Blackwater Rats  #1");
    expect(standard.description).toBe("");
    expect(standard.sourceImageField).toBe("ipfs://bafybeibiqphksl7wccieze5ssidupdmfqrhq64om6twjlvmnojrpqnoh6q");
    expect(standard.attributes.map((attribute) => attribute.trait_type)).toEqual([
      "Backgrounds",
      "Clothing",
      "Eyes",
      "Factions",
      "Fur",
      "Head",
      "Mouth",
    ]);
    expect(standard.attributes.find((attribute) => attribute.trait_type === "Factions")?.value).toBe("Scavengers");

    const hoodie = report.tokens.find((token) => token.tokenId === 7)!;
    expect(hoodie.attributes).toEqual([
      { trait_type: "Backgrounds", value: "Cyan" },
      { trait_type: "Factions", value: "Labs" },
      { trait_type: "Fur", value: "Toxic" },
      { trait_type: "Mouth", value: "Toxic Whistle" },
      { trait_type: "Hoodies", value: "Undertow" },
      { trait_type: "Masks", value: "First Exposure" },
    ]);

    const inner = report.tokens.find((token) => token.tokenId === 178)!;
    expect(inner.name).toBe("Commander Rook");
    expect(inner.attributes).toContainEqual({ trait_type: "The Inner Eight", value: "Commander Rook" });
    expect(inner.attributes).toContainEqual({ trait_type: "Hoodies", value: "Dutybound" });

    const oneOfOne = report.tokens.find((token) => token.tokenId === 327)!;
    expect(oneOfOne.name).toBe("Briarclaw");
    expect(oneOfOne.description).toBe("");
    expect(oneOfOne.sourceImageField).toBe("ipfs://bafkreiascrtpbiijynx2fd4tgcputvha5ygyqz5v6ugedjx22tiuhizkii");
    expect(oneOfOne.attributes).toEqual([{ trait_type: "1/1", value: "Rangers" }]);

    const unnamedOneOfOne = report.tokens.find((token) => token.tokenId === 307)!;
    expect(unnamedOneOfOne.name).toBe("Rotjaw");
    expect(unnamedOneOfOne.description).toBe("");
    expect(unnamedOneOfOne.sourceImageField?.startsWith("ipfs://")).toBe(true);
    expect(unnamedOneOfOne.attributes).toEqual([{ trait_type: "1/1", value: "Scavengers" }]);
    expect(unnamedOneOfOne.attributes.some((attribute) => attribute.trait_type !== "1/1")).toBe(false);

    const scrapjack = report.tokens.find((token) => token.tokenId === 3266)!;
    expect(scrapjack.name).toBe("Scrapjack");
    expect(scrapjack.description).toBe("");
    expect(scrapjack.attributes).toEqual([
      { trait_type: "Backgrounds", value: "Blacksite" },
      { trait_type: "Factions", value: "Scavengers" },
      { trait_type: "Fur", value: "Rainbow Rot" },
      { trait_type: "Mouth", value: "Blackline Bite" },
      { trait_type: "Hoodies", value: "Scrapborn" },
      { trait_type: "Masks", value: "Marked" },
      { trait_type: "The Inner Eight", value: "Scrapjack" },
    ]);
    const innerEight = report.tokens.filter((token) =>
      token.attributes.some((attribute) => attribute.trait_type === "The Inner Eight"),
    );
    expect(innerEight.map((token) => [token.tokenId, token.name, token.attributes.find((attribute) => attribute.trait_type === "The Inner Eight")?.value])).toEqual([
      [178, "Commander Rook", "Commander Rook"],
      [578, "The Marshal", "The Marshal"],
      [1138, "Dr. Voss", "Dr. Voss"],
      [2751, "Morrow", "Morrow"],
      [2870, "Patient Grimm", "Patient Grimm"],
      [3266, "Scrapjack", "Scrapjack"],
      [3375, "The Archivist", "The Archivist"],
      [4320, "Tracker Graves", "Tracker Graves"],
    ]);
    expect(report.tokens.find((token) => token.tokenId === 3375)?.attributes).toContainEqual({
      trait_type: "Hoodies",
      value: "Outbound",
    });
    expect(report.tokens.find((token) => token.tokenId === 11)?.attributes).toContainEqual({
      trait_type: "Backgrounds",
      value: "Mustard",
    });
    expect(report.tokens.find((token) => token.tokenId === 44)?.attributes).toContainEqual({
      trait_type: "Backgrounds",
      value: "Cobalt",
    });
    expect(report.tokens.find((token) => token.tokenId === 2)?.attributes).toContainEqual({
      trait_type: "Clothing",
      value: "Graveyard Coat",
    });
    expect(report.tokens.find((token) => token.tokenId === 2)?.description).toBe("");
    expect(report.tokens.find((token) => token.tokenId === 147)?.attributes).toContainEqual({
      trait_type: "Clothing",
      value: "Sailor Scarf",
    });
    expect(report.tokens.find((token) => token.tokenId === 355)?.attributes).toContainEqual({
      trait_type: "Clothing",
      value: "Frock Coat",
    });
    expect(report.tokens.find((token) => token.tokenId === 101)?.attributes).toContainEqual({
      trait_type: "Clothing",
      value: "Wasteland",
    });
    expect(report.tokens.find((token) => token.tokenId === 160)?.attributes).toContainEqual({
      trait_type: "Head",
      value: "Viking",
    });
    expect(report.tokens.find((token) => token.tokenId === 60)?.attributes).toContainEqual({
      trait_type: "Head",
      value: "Don_",
    });
    expect(report.tokens.find((token) => token.tokenId === 30)?.attributes).toContainEqual({
      trait_type: "Masks",
      value: "Black Order",
    });
    expect(report.tokens.find((token) => token.tokenId === 4)?.attributes).toContainEqual({
      trait_type: "Head",
      value: "Flame Mullet",
    });
    expect(report.tokens.find((token) => token.tokenId === 10)?.attributes).toContainEqual({
      trait_type: "Eyes",
      value: "Hypnosis",
    });
    expect(report.tokens.find((token) => token.tokenId === 40)?.attributes).toContainEqual({
      trait_type: "Fur",
      value: "Cadaver",
    });
    expect(report.tokens.every((token) => token.description === "")).toBe(true);
    expect(report.overrides.unresolvedTokenIds).toEqual([]);
    expect(report.overrides.traitReplacementCounts).toEqual([
      { trait_type: "Backgrounds", from: "Musturd", to: "Mustard", count: 292 },
      { trait_type: "Backgrounds", from: "Cobolt", to: "Cobalt", count: 324 },
      { trait_type: "Clothing", from: "Gravyard Coat", to: "Graveyard Coat", count: 62 },
      { trait_type: "Clothing", from: "Sailer Scarf", to: "Sailor Scarf", count: 90 },
      { trait_type: "Clothing", from: "Frok Coat", to: "Frock Coat", count: 17 },
      { trait_type: "Clothing", from: "Wasteland_", to: "Wasteland", count: 110 },
      { trait_type: "Head", from: "Viking_", to: "Viking", count: 43 },
      { trait_type: "Hoodies", from: "Outhbound", to: "Outbound", count: 1 },
      { trait_type: "Masks", from: "Black order", to: "Black Order", count: 20 },
      { trait_type: "Mouth", from: "Infected jaw", to: "Infected Jaw", count: 57 },
      { trait_type: "Head", from: "Flame mullet", to: "Flame Mullet", count: 120 },
      { trait_type: "Head", from: "Old timer", to: "Old Timer", count: 68 },
      { trait_type: "Eyes", from: "hypnosis", to: "Hypnosis", count: 98 },
      { trait_type: "Fur", from: "cadaver", to: "Cadaver", count: 412 },
      { trait_type: "Hoodies", from: "scrapborn", to: "Scrapborn", count: 1 },
    ]);

    expect(report.audit?.dataRows).toBe(4444);
    expect(report.audit?.duplicateTokenIds).toEqual([]);
    expect(report.audit?.emptyDescriptions).toBe(4444);
    expect(report.audit?.nonemptyDescriptions).toBe(0);
    expect(report.audit?.images.individualFileUris).toBe(4444);
    expect(report.audit?.images.directoryPaths).toEqual([]);
    expect(report.audit?.images.invalid).toEqual([]);
    expect(report.audit?.images.duplicateUris).toEqual([]);
    expect(report.audit?.images.codecs).toEqual([
      { prefix: "bafkrei", count: 2 },
      { prefix: "bafybei", count: 4442 },
    ]);
    expect(report.audit?.special.hoodies).toBe(160);
    expect(report.audit?.special.masks).toBe(160);
    expect(report.audit?.special.innerEight.map((entry) => entry.tokenId)).toEqual([
      178, 578, 1138, 2751, 2870, 3375, 4320,
    ]);
    expect(report.audit?.special.oneOfOne.map((entry) => entry.tokenId)).toEqual([
      307, 327, 1589, 2695, 2713, 2885, 2891, 3995,
    ]);
    expect(report.audit?.whitespace).toEqual(
      expect.arrayContaining([
        { column: "1/1", raw: "Scavengers ", trimmed: "Scavengers", count: 1 },
        { column: "Clothing", raw: "Subject ", trimmed: "Subject", count: 108 },
        { column: "Factions", raw: "Labs ", trimmed: "Labs", count: 492 },
      ]),
    );
  });
});
