import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type TraitAttributeLike = {
  trait_type: string;
  value: string | number;
  display_type?: string;
};

export type OverridableToken = {
  tokenId: number;
  name: string;
  description: string;
  attributes: TraitAttributeLike[];
};

export type TraitReplacement = {
  trait_type: string;
  from: string;
  to: string;
  expectedCount: number;
  reason: string;
};

export type PendingTraitConfirmation = {
  trait_type: string;
  from: string;
  proposed: string | null;
  affectedTokens: number;
  reason: string;
};

export type TokenAttributePatch = {
  tokenId: number;
  matchName: string;
  trait_type: string;
  value: string;
  reason: string;
};

export type TokenNamePatch = {
  tokenId: number;
  matchName: string;
  to: string;
  classification: { trait_type: string; value: string } | null;
  reason: string;
};

export type UnresolvedToken = {
  tokenId: number;
  matchName: string;
  reason: string;
};

export type MetadataOverrides = {
  version: 1;
  note: string;
  traitReplacements: TraitReplacement[];
  pendingConfirmation: PendingTraitConfirmation[];
  tokenNamePatches: TokenNamePatch[];
  tokenAttributePatches: TokenAttributePatch[];
  unresolvedTokens: UnresolvedToken[];
};

export type AppliedOverride = {
  tokenId: number;
  trait_type: string;
  from: string | null;
  to: string;
};

export type OverrideApplication = {
  applied: AppliedOverride[];
  traitReplacementCounts: { trait_type: string; from: string; to: string; count: number }[];
  unresolvedTokenIds: number[];
};

const TRAIT_ORDER = [
  "Backgrounds",
  "Clothing",
  "Eyes",
  "Factions",
  "Fur",
  "Head",
  "Mouth",
  "Hoodies",
  "Masks",
  "The Inner Eight",
  "1/1",
];

const STANDARD_TRAIT_TYPES = new Set(TRAIT_ORDER.filter((trait) => trait !== "1/1"));

const overridePath = fileURLToPath(new URL("../overrides/metadata-overrides.json", import.meta.url));

export function loadMetadataOverrides(): MetadataOverrides {
  return JSON.parse(readFileSync(overridePath, "utf8")) as MetadataOverrides;
}

function traitRank(traitType: string): number {
  const index = TRAIT_ORDER.indexOf(traitType);
  return index < 0 ? TRAIT_ORDER.length : index;
}

function insertAttribute(attributes: TraitAttributeLike[], next: TraitAttributeLike): TraitAttributeLike[] {
  if (attributes.some((attribute) => attribute.trait_type === next.trait_type)) return attributes;
  return [...attributes, next].sort((a, b) => traitRank(a.trait_type) - traitRank(b.trait_type));
}

export function applyMetadataOverrides<T extends OverridableToken>(tokens: readonly T[]): {
  tokens: T[];
  application: OverrideApplication;
} {
  const overrides = loadMetadataOverrides();
  const applied: AppliedOverride[] = [];
  const counts = new Map<string, number>();
  const corrected = tokens.map((token) => {
    let attributes = token.attributes.map((attribute) => ({ ...attribute }));
    for (const replacement of overrides.traitReplacements) {
      attributes = attributes.map((attribute) => {
        if (attribute.trait_type !== replacement.trait_type || attribute.value !== replacement.from) return attribute;
        const key = `${replacement.trait_type}\0${replacement.from}\0${replacement.to}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
        applied.push({
          tokenId: token.tokenId,
          trait_type: replacement.trait_type,
          from: replacement.from,
          to: replacement.to,
        });
        return { ...attribute, value: replacement.to };
      });
    }
    let name = token.name;
    for (const patch of overrides.tokenNamePatches) {
      if (token.tokenId !== patch.tokenId || token.name !== patch.matchName) continue;
      name = patch.to;
      applied.push({
        tokenId: token.tokenId,
        trait_type: "name",
        from: patch.matchName,
        to: patch.to,
      });
    }
    for (const patch of overrides.tokenAttributePatches) {
      if (token.tokenId !== patch.tokenId || name !== patch.matchName) continue;
      const before = attributes.length;
      attributes = insertAttribute(attributes, { trait_type: patch.trait_type, value: patch.value });
      if (attributes.length !== before) {
        applied.push({
          tokenId: token.tokenId,
          trait_type: patch.trait_type,
          from: null,
          to: patch.value,
        });
      }
    }
    return { ...token, name, description: token.description, attributes };
  });
  return {
    tokens: corrected,
    application: {
      applied,
      traitReplacementCounts: overrides.traitReplacements.map((replacement) => ({
        trait_type: replacement.trait_type,
        from: replacement.from,
        to: replacement.to,
        count: counts.get(`${replacement.trait_type}\0${replacement.from}\0${replacement.to}`) ?? 0,
      })),
      unresolvedTokenIds: unresolvedTokenIds(corrected),
    },
  };
}

/** Tokens whose official traits are still unknown. Fixture rows with other trait types do not match. */
export function unresolvedTokenIds(tokens: readonly OverridableToken[]): number[] {
  const overrides = loadMetadataOverrides();
  const ids: number[] = [];
  for (const spec of overrides.unresolvedTokens) {
    const token = tokens.find((item) => item.tokenId === spec.tokenId);
    if (!token || token.name !== spec.matchName) continue;
    const hasOneOfOne = token.attributes.some((attribute) => attribute.trait_type === "1/1");
    const hasStandard = token.attributes.some((attribute) => STANDARD_TRAIT_TYPES.has(attribute.trait_type));
    if (hasOneOfOne && !hasStandard) ids.push(spec.tokenId);
  }
  return ids;
}

/** Confirmed name and classification. This does not include artwork. */
export function confirmedTokenIdentity(tokenId: number): {
  name: string;
  classification: { trait_type: string; value: string } | null;
} | null {
  const patch = loadMetadataOverrides().tokenNamePatches.find((item) => item.tokenId === tokenId);
  if (!patch) return null;
  return { name: patch.to, classification: patch.classification };
}
