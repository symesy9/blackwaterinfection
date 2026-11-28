import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isIndividualIpfsUri, isIpfsDirectoryUri } from "./cid.ts";
import { MAX_SUPPLY, TOKEN_ID_END, TOKEN_ID_START } from "./constants.ts";
import { parseCsv } from "./csv.ts";
import { applyMetadataOverrides, type OverrideApplication } from "./metadataOverrides.ts";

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

export type ImageMode = "local-file" | "ipfs-file" | "mixed";

export type TraitPopulation = {
  trait_type: string;
  populated: number;
  blank: number;
  uniqueValues: { value: string; count: number }[];
};

export type CsvAudit = {
  columns: string[];
  dataRows: number;
  duplicateTokenIds: number[];
  unexpectedTokenIds: string[];
  missingNames: number[];
  emptyDescriptions: number;
  nonemptyDescriptions: number;
  whitespace: { column: string; raw: string; trimmed: string; count: number }[];
  images: {
    individualFileUris: number;
    directoryPaths: { tokenId: number; value: string }[];
    invalid: { tokenId: number; value: string }[];
    duplicateUris: { uri: string; tokenIds: number[] }[];
    codecs: { prefix: string; count: number }[];
  };
  traits: TraitPopulation[];
  special: {
    hoodies: number;
    masks: number;
    innerEight: { tokenId: number; name: string; value: string }[];
    oneOfOne: { tokenId: number; name: string; value: string }[];
  };
};

export type CollectionImport = {
  status: "PASS" | "FAIL";
  tokens: TokenRecord[];
  imageExtension: string | null;
  imageMode: ImageMode | null;
  issues: ValidationIssue[];
  audit: CsvAudit | null;
  overrides: OverrideApplication;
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

type CsvScan = {
  tokens: Map<number, Omit<TokenRecord, "imageFileName">>;
  audit: CsvAudit;
};

function emptyAudit(columns: string[]): CsvAudit {
  return {
    columns,
    dataRows: 0,
    duplicateTokenIds: [],
    unexpectedTokenIds: [],
    missingNames: [],
    emptyDescriptions: 0,
    nonemptyDescriptions: 0,
    whitespace: [],
    images: {
      individualFileUris: 0,
      directoryPaths: [],
      invalid: [],
      duplicateUris: [],
      codecs: [],
    },
    traits: [],
    special: { hoodies: 0, masks: 0, innerEight: [], oneOfOne: [] },
  };
}

function rememberTrim(
  notes: Map<string, { column: string; raw: string; trimmed: string; count: number }>,
  column: string,
  raw: string,
  trimmed: string,
) {
  if (raw === trimmed) return;
  const key = `${column}\0${raw}`;
  const existing = notes.get(key);
  if (existing) existing.count += 1;
  else notes.set(key, { column, raw, trimmed, count: 1 });
}

function scanCsv(csvPath: string, issues: ValidationIssue[]): CsvScan {
  const found = new Map<number, Omit<TokenRecord, "imageFileName">>();
  const audit = emptyAudit([]);
  let text: string;
  try {
    text = readFileSync(csvPath, "utf8");
  } catch {
    issues.push(issue("missing-csv", `CSV cannot be read: ${csvPath}`));
    return { tokens: found, audit };
  }
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : "CSV parse failed.";
    issues.push(issue("invalid-csv", message));
    return { tokens: found, audit };
  }
  if (rows.length === 0) {
    issues.push(issue("invalid-csv", "CSV is empty."));
    return { tokens: found, audit };
  }
  const headers = rows[0]!;
  audit.columns = headers.map((header) => header.trim());
  const idIndex = headerIndex(headers, ["token_id", "tokenid", "id"]);
  const nameIndex = headerIndex(headers, ["name"]);
  const descriptionIndex = headerIndex(headers, ["description"]);
  const imageIndex = headerIndex(headers, ["image", "image_file"]);
  if (idIndex < 0 || nameIndex < 0) {
    issues.push(issue("invalid-csv", "CSV must include token id and name columns."));
    return { tokens: found, audit };
  }
  const skip = new Set([idIndex, nameIndex, descriptionIndex, imageIndex]);
  const traitColumns = headers
    .map((header, index) => ({ index, trait_type: header.trim() }))
    .filter((column) => !skip.has(column.index) && column.trait_type.length > 0);
  const traitCounts = new Map<string, { populated: number; blank: number; values: Map<string, number> }>();
  for (const column of traitColumns) {
    traitCounts.set(column.trait_type, { populated: 0, blank: 0, values: new Map() });
  }
  const trims = new Map<string, { column: string; raw: string; trimmed: string; count: number }>();
  const imageOwners = new Map<string, number[]>();
  const codecs = new Map<string, number>();
  audit.dataRows = rows.length - 1;

  for (const row of rows.slice(1)) {
    const rawId = row[idIndex] ?? "";
    const id = parseTokenId(rawId.trim());
    if (rawId !== rawId.trim()) rememberTrim(trims, "id", rawId, rawId.trim());
    if (id === null || id < TOKEN_ID_START || id > TOKEN_ID_END) {
      audit.unexpectedTokenIds.push(rawId.trim());
      issues.push(issue("unexpected-id", `CSV row has unexpected token id ${rawId}.`, id ?? undefined));
      continue;
    }
    if (found.has(id)) {
      audit.duplicateTokenIds.push(id);
      issues.push(issue("duplicate-record", `CSV repeats token ${id}.`, id));
      continue;
    }
    const rawName = row[nameIndex] ?? "";
    const name = rawName.trim();
    rememberTrim(trims, "name", rawName, name);
    if (!name) {
      audit.missingNames.push(id);
      issues.push(issue("missing-name", `CSV token ${id} has no name.`, id));
      continue;
    }
    const rawDescription = descriptionIndex >= 0 ? (row[descriptionIndex] ?? "") : "";
    const description = rawDescription.trim();
    if (descriptionIndex >= 0) {
      rememberTrim(trims, "description", rawDescription, description);
      if (description) audit.nonemptyDescriptions += 1;
      else audit.emptyDescriptions += 1;
    }

    const attributes: TraitAttribute[] = [];
    for (const column of traitColumns) {
      const rawValue = row[column.index] ?? "";
      const value = rawValue.trim();
      rememberTrim(trims, column.trait_type, rawValue, value);
      const tally = traitCounts.get(column.trait_type)!;
      if (!value) {
        tally.blank += 1;
        continue;
      }
      tally.populated += 1;
      tally.values.set(value, (tally.values.get(value) ?? 0) + 1);
      attributes.push({ trait_type: column.trait_type, value });
      if (column.trait_type === "Hoodies") audit.special.hoodies += 1;
      if (column.trait_type === "Masks") audit.special.masks += 1;
      if (column.trait_type === "The Inner Eight") {
        audit.special.innerEight.push({ tokenId: id, name, value });
      }
      if (column.trait_type === "1/1") {
        audit.special.oneOfOne.push({ tokenId: id, name, value });
      }
    }

    let sourceImageField: string | null = null;
    if (imageIndex >= 0) {
      const rawImage = row[imageIndex] ?? "";
      const image = rawImage.trim();
      rememberTrim(trims, "image", rawImage, image);
      if (image) {
        if (isIndividualIpfsUri(image)) {
          sourceImageField = image;
          audit.images.individualFileUris += 1;
          const cid = image.slice("ipfs://".length);
          const prefix = cid.slice(0, 7);
          codecs.set(prefix, (codecs.get(prefix) ?? 0) + 1);
          const owners = imageOwners.get(image) ?? [];
          owners.push(id);
          imageOwners.set(image, owners);
          if (owners.length === 2) {
            issues.push(issue("duplicate-image", `Image ${image} is used by more than one token.`, id));
          }
        } else if (isIpfsDirectoryUri(image)) {
          audit.images.directoryPaths.push({ tokenId: id, value: image });
          issues.push(
            issue(
              "ipfs-directory-path",
              `Token ${id} image is a directory path. Bueno rows need one file CID each.`,
              id,
            ),
          );
        } else if (image.startsWith("ipfs://")) {
          audit.images.invalid.push({ tokenId: id, value: image });
          issues.push(issue("invalid-ipfs-image", `Token ${id} image is not a valid IPFS file URI.`, id));
        } else {
          sourceImageField = image;
        }
      }
    }

    found.set(id, {
      tokenId: id,
      name,
      description,
      attributes,
      sourceImageField,
      extra: {},
    });
  }

  for (const [uri, tokenIds] of imageOwners) {
    if (tokenIds.length > 1) audit.images.duplicateUris.push({ uri, tokenIds });
  }
  audit.images.codecs = [...codecs.entries()]
    .map(([prefix, count]) => ({ prefix, count }))
    .sort((a, b) => a.prefix.localeCompare(b.prefix));
  audit.whitespace = [...trims.values()].sort((a, b) => a.column.localeCompare(b.column) || a.raw.localeCompare(b.raw));
  audit.traits = traitColumns.map((column) => {
    const tally = traitCounts.get(column.trait_type)!;
    return {
      trait_type: column.trait_type,
      populated: tally.populated,
      blank: tally.blank,
      uniqueValues: [...tally.values.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value)),
    };
  });
  audit.special.innerEight.sort((a, b) => a.tokenId - b.tokenId);
  audit.special.oneOfOne.sort((a, b) => a.tokenId - b.tokenId);
  audit.duplicateTokenIds.sort((a, b) => a - b);
  return { tokens: found, audit };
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
  imagesDir?: string;
  metadataDir?: string;
  csvPath?: string;
}): CollectionImport {
  const issues: ValidationIssue[] = [];
  if (!options.metadataDir && !options.csvPath) {
    issues.push(issue("missing-metadata", "Provide a metadata directory or a CSV export."));
  }
  const images = options.imagesDir ? scanImages(options.imagesDir, issues) : new Map<number, ImageHit>();
  const json = options.metadataDir ? scanMetadata(options.metadataDir, issues) : new Map<number, MetaHit>();
  const csv = options.csvPath ? scanCsv(options.csvPath, issues) : null;

  const tokens: TokenRecord[] = [];
  const extensions = new Set<string>();
  for (let id = TOKEN_ID_START; id <= TOKEN_ID_END; id += 1) {
    const image = images.get(id);
    const fromJson = json.get(id)?.record;
    const fromCsv = csv?.tokens.get(id);
    if (fromJson && fromCsv && fromJson.name !== fromCsv.name) {
      issues.push(issue("duplicate-record", `Token ${id} JSON and CSV names disagree.`, id));
    }
    const base = fromJson ?? fromCsv;
    if (!base) {
      issues.push(issue("missing-metadata", `Token ${id} has no metadata.`, id));
      continue;
    }
    const csvImage = fromCsv?.sourceImageField ?? null;
    const sourceImageField = typeof csvImage === "string" && isIndividualIpfsUri(csvImage) ? csvImage : base.sourceImageField;
    const record = { ...base, sourceImageField };
    const ipfsImage = isIndividualIpfsUri(sourceImageField);
    if (!image && !ipfsImage) issues.push(issue("missing-image", `Token ${id} has no image file.`, id));
    if (!image && !ipfsImage) continue;
    if (image) {
      extensions.add(image.extension);
      const broken = imageReferenceIssue(record, image);
      if (broken) issues.push(broken);
    }
    tokens.push({ ...record, imageFileName: image?.fileName ?? "" });
  }

  const ipfsTokens = tokens.filter((token) => isIndividualIpfsUri(token.sourceImageField)).length;
  const imageMode: ImageMode | null =
    tokens.length > 0 && ipfsTokens === tokens.length
      ? "ipfs-file"
      : ipfsTokens === 0 && extensions.size > 0
        ? "local-file"
        : ipfsTokens > 0
          ? "mixed"
          : null;
  const fullyAddressed = imageMode === "ipfs-file" && tokens.length === MAX_SUPPLY;
  if (!fullyAddressed && images.size !== MAX_SUPPLY && issues.every((item) => item.code !== "missing-image")) {
    issues.push(issue("missing-image", `Expected ${MAX_SUPPLY} images and found ${images.size}.`));
  }
  if (extensions.size > 1) {
    issues.push(issue("mixed-extensions", `Images use more than one extension: ${[...extensions].sort().join(", ")}.`));
  }

  const corrected = applyMetadataOverrides(tokens.sort((a, b) => a.tokenId - b.tokenId));
  const status = issues.length === 0 ? "PASS" : "FAIL";
  return {
    status,
    tokens: corrected.tokens,
    imageExtension: extensions.size === 1 ? [...extensions][0]! : null,
    imageMode,
    issues,
    audit: csv?.audit ?? null,
    overrides: corrected.application,
  };
}
