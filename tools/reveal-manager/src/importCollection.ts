import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MAX_SUPPLY, TOKEN_ID_END, TOKEN_ID_START } from "./constants.ts";
import { parseCsv } from "./csv.ts";

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp"]);

export type TraitAttribute = {
  trait_type: string;
  value: string | number;
  display_type?: string;
};

export type TokenRecord = {
  tokenId: number;
  name: string;
  description: string;
  attributes: TraitAttribute[];
  imageFileName: string;
  sourceImageField: string | null;
  extra: Record<string, unknown>;
};

export type ValidationIssue = {
  code: string;
  message: string;
  tokenId?: number;
};

export type CollectionImport = {
  status: "PASS" | "FAIL";
  tokens: TokenRecord[];
  imageExtension: string | null;
  issues: ValidationIssue[];
};

type ImageHit = { tokenId: number; fileName: string; extension: string };
type MetaHit = { tokenId: number; fileName: string; record: Omit<TokenRecord, "imageFileName"> };

function issue(code: string, message: string, tokenId?: number): ValidationIssue {
  return tokenId === undefined ? { code, message } : { code, message, tokenId };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTokenId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  if (!Number.isSafeInteger(id)) return null;
  return id;
}

function readAttributes(value: unknown, tokenId: number, issues: ValidationIssue[]): TraitAttribute[] | null {
  if (!Array.isArray(value)) {
    issues.push(issue("trait-structure", `Token ${tokenId} attributes must be an array.`, tokenId));
    return null;
  }
  const attributes: TraitAttribute[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.trait_type !== "string" || entry.trait_type.length === 0) {
      issues.push(issue("trait-structure", `Token ${tokenId} has an attribute without trait_type.`, tokenId));
      continue;
    }
    if (typeof entry.value !== "string" && typeof entry.value !== "number") {
      issues.push(issue("trait-structure", `Token ${tokenId} attribute ${entry.trait_type} has a non-scalar value.`, tokenId));
      continue;
    }
    const attribute: TraitAttribute = { trait_type: entry.trait_type, value: entry.value };
    if (entry.display_type !== undefined) {
      if (typeof entry.display_type !== "string") {
        issues.push(issue("trait-structure", `Token ${tokenId} display_type must be a string.`, tokenId));
        continue;
      }
      attribute.display_type = entry.display_type;
    }
    attributes.push(attribute);
  }
  return attributes;
}

function tokenFromJson(tokenId: number, value: unknown, issues: ValidationIssue[]): Omit<TokenRecord, "imageFileName"> | null {
  if (!isRecord(value)) {
    issues.push(issue("invalid-json-shape", `Token ${tokenId} metadata is not an object.`, tokenId));
    return null;
  }
  if (typeof value.name !== "string" || value.name.length === 0) {
    issues.push(issue("missing-name", `Token ${tokenId} metadata has no name.`, tokenId));
    return null;
  }
  if (value.description !== undefined && typeof value.description !== "string") {
    issues.push(issue("trait-structure", `Token ${tokenId} description must be a string.`, tokenId));
    return null;
  }
  if (!("attributes" in value)) {
    issues.push(issue("trait-structure", `Token ${tokenId} metadata has no attributes array.`, tokenId));
    return null;
  }
  const attributes = readAttributes(value.attributes, tokenId, issues);
  if (!attributes) return null;
  const sourceImageField = typeof value.image === "string" ? value.image : null;
  if (value.image !== undefined && typeof value.image !== "string") {
    issues.push(issue("broken-reference", `Token ${tokenId} image field is not a string.`, tokenId));
  }
  const extra: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "name" || key === "description" || key === "image" || key === "attributes") continue;
    extra[key] = entry;
  }
  return {
    tokenId,
    name: value.name,
    description: typeof value.description === "string" ? value.description : "",
    attributes,
    sourceImageField,
    extra,
  };
}

function scanImages(imagesDir: string, issues: ValidationIssue[]): Map<number, ImageHit> {
  const found = new Map<number, ImageHit>();
  let names: string[];
  try {
    names = readdirSync(imagesDir);
  } catch {
    issues.push(issue("missing-images-dir", `Image directory cannot be read: ${imagesDir}`));
    return found;
  }
  for (const fileName of names) {
    if (fileName.startsWith(".")) continue;
    const match = /^(\d+)\.([A-Za-z0-9]+)$/.exec(fileName);
    if (!match) {
      issues.push(issue("unexpected-file", `Unexpected image file ${fileName}.`));
      continue;
    }
    const tokenId = parseTokenId(match[1]!);
    const extension = match[2]!.toLowerCase();
    if (tokenId === null || !IMAGE_EXT.has(extension)) {
      issues.push(issue("unexpected-file", `Unexpected image file ${fileName}.`));
      continue;
    }
    if (tokenId < TOKEN_ID_START || tokenId > TOKEN_ID_END) {
      issues.push(issue("unexpected-id", `Image ${fileName} is outside token range.`, tokenId));
      continue;
    }
    const existing = found.get(tokenId);
    if (existing) {
      issues.push(issue("duplicate-record", `Token ${tokenId} has both ${existing.fileName} and ${fileName}.`, tokenId));
      continue;
    }
    found.set(tokenId, { tokenId, fileName, extension });
  }
  return found;
}

function scanMetadata(metadataDir: string, issues: ValidationIssue[]): Map<number, MetaHit> {
  const found = new Map<number, MetaHit>();
  const seen = new Set<number>();
  let names: string[];
  try {
    names = readdirSync(metadataDir);
  } catch {
    issues.push(issue("missing-metadata-dir", `Metadata directory cannot be read: ${metadataDir}`));
    return found;
  }
  for (const fileName of names) {
    if (fileName.startsWith(".")) continue;
    const match = /^(\d+)\.json$/i.exec(fileName);
    if (!match) {
      issues.push(issue("unexpected-file", `Unexpected metadata file ${fileName}.`));
      continue;
    }
    const tokenId = parseTokenId(match[1]!);
    if (tokenId === null || tokenId < TOKEN_ID_START || tokenId > TOKEN_ID_END) {
      issues.push(issue("unexpected-id", `Metadata ${fileName} is outside token range.`, tokenId ?? undefined));
      continue;
    }
    if (seen.has(tokenId)) {
      issues.push(issue("duplicate-record", `Token ${tokenId} has more than one JSON file.`, tokenId));
      continue;
    }
    seen.add(tokenId);
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(join(metadataDir, fileName), "utf8")) as unknown;
    } catch {
      issues.push(issue("invalid-json", `Token ${tokenId} JSON could not be parsed.`, tokenId));
      continue;
    }
    const record = tokenFromJson(tokenId, parsed, issues);
    if (!record) continue;
    found.set(tokenId, { tokenId, fileName, record });
  }
  return found;
}

function headerIndex(headers: string[], names: string[]): number {
  const lowered = headers.map((header) => header.trim().toLowerCase());
  for (const name of names) {
    const index = lowered.indexOf(name);
    if (index >= 0) return index;
  }
  return -1;
}

function scanCsv(csvPath: string, issues: ValidationIssue[]): Map<number, Omit<TokenRecord, "imageFileName">> {
  const found = new Map<number, Omit<TokenRecord, "imageFileName">>();
  let text: string;
  try {
    text = readFileSync(csvPath, "utf8");
  } catch {
    issues.push(issue("missing-csv", `CSV cannot be read: ${csvPath}`));
    return found;
  }
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : "CSV parse failed.";
    issues.push(issue("invalid-csv", message));
    return found;
  }
  if (rows.length === 0) {
    issues.push(issue("invalid-csv", "CSV is empty."));
    return found;
  }
  const headers = rows[0]!;
  const idIndex = headerIndex(headers, ["token_id", "tokenid", "id"]);
  const nameIndex = headerIndex(headers, ["name"]);
  const descriptionIndex = headerIndex(headers, ["description"]);
  if (idIndex < 0 || nameIndex < 0) {
    issues.push(issue("invalid-csv", "CSV must include token id and name columns."));
    return found;
  }
  const skip = new Set([idIndex, nameIndex, descriptionIndex, headerIndex(headers, ["image", "image_file"])]);
  for (const row of rows.slice(1)) {
    const id = parseTokenId((row[idIndex] ?? "").trim());
    if (id === null || id < TOKEN_ID_START || id > TOKEN_ID_END) {
      issues.push(issue("unexpected-id", `CSV row has unexpected token id ${row[idIndex] ?? ""}.`, id ?? undefined));
      continue;
    }
    if (found.has(id)) {
      issues.push(issue("duplicate-record", `CSV repeats token ${id}.`, id));
      continue;
    }
    const name = (row[nameIndex] ?? "").trim();
    if (!name) {
      issues.push(issue("missing-name", `CSV token ${id} has no name.`, id));
      continue;
    }
    const attributes: TraitAttribute[] = [];
    headers.forEach((header, index) => {
      if (skip.has(index)) return;
      const trait = header.trim();
      const value = (row[index] ?? "").trim();
      if (!trait || !value) return;
      attributes.push({ trait_type: trait, value });
    });
    found.set(id, {
      tokenId: id,
      name,
      description: descriptionIndex >= 0 ? (row[descriptionIndex] ?? "").trim() : "",
      attributes,
      sourceImageField: null,
      extra: {},
    });
  }
  return found;
}

function imageReferenceIssue(record: Omit<TokenRecord, "imageFileName">, image: ImageHit): ValidationIssue | null {
  const field = record.sourceImageField;
  if (!field || field.startsWith("ipfs://") || field.startsWith("http://") || field.startsWith("https://")) {
    return null;
  }
  const base = field.split("/").pop() ?? field;
  if (base !== image.fileName) {
    return issue(
      "broken-reference",
      `Token ${record.tokenId} image field ${field} does not match ${image.fileName}.`,
      record.tokenId,
    );
  }
  return null;
}

export function importCollection(options: {
  imagesDir: string;
  metadataDir?: string;
  csvPath?: string;
}): CollectionImport {
  const issues: ValidationIssue[] = [];
  if (!options.metadataDir && !options.csvPath) {
    issues.push(issue("missing-metadata", "Provide a metadata directory or a CSV export."));
  }
  const images = scanImages(options.imagesDir, issues);
  const json = options.metadataDir ? scanMetadata(options.metadataDir, issues) : new Map<number, MetaHit>();
  const csv = options.csvPath ? scanCsv(options.csvPath, issues) : new Map<number, Omit<TokenRecord, "imageFileName">>();

  const tokens: TokenRecord[] = [];
  const extensions = new Set<string>();
  for (let id = TOKEN_ID_START; id <= TOKEN_ID_END; id += 1) {
    const image = images.get(id);
    const fromJson = json.get(id)?.record;
    const fromCsv = csv.get(id);
    if (!image) issues.push(issue("missing-image", `Token ${id} has no image file.`, id));
    if (!fromJson && !fromCsv) issues.push(issue("missing-metadata", `Token ${id} has no metadata.`, id));
    if (fromJson && fromCsv) {
      if (fromJson.name !== fromCsv.name) {
        issues.push(issue("duplicate-record", `Token ${id} JSON and CSV names disagree.`, id));
      }
    }
    const record = fromJson ?? fromCsv;
    if (!image || !record) continue;
    extensions.add(image.extension);
    const broken = imageReferenceIssue(record, image);
    if (broken) issues.push(broken);
    tokens.push({ ...record, imageFileName: image.fileName });
  }

  if (images.size !== MAX_SUPPLY && issues.every((item) => item.code !== "missing-image")) {
    issues.push(issue("missing-image", `Expected ${MAX_SUPPLY} images and found ${images.size}.`));
  }
  if (extensions.size > 1) {
    issues.push(issue("mixed-extensions", `Images use more than one extension: ${[...extensions].sort().join(", ")}.`));
  }

  const status = issues.length === 0 ? "PASS" : "FAIL";
  return {
    status,
    tokens: tokens.sort((a, b) => a.tokenId - b.tokenId),
    imageExtension: extensions.size === 1 ? [...extensions][0]! : null,
    issues,
  };
}
