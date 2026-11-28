export type FlexFormat = "square" | "landscape" | "portrait";
export type FlexSpacing = "none" | "tight" | "balanced" | "wide";
export type FlexBackground = "none" | "charcoal" | "black" | "ember";

/**
 * Pick a column count whose grid is close to the frame, and whose last row
 * is as full as possible. Prime counts still leave a short last row; that
 * row is centered by `rowStartColumn`.
 */
export function autoColumns(count: number, format: FlexFormat): number {
  if (count <= 1) return 1;
  if (count === 2) return format === "portrait" ? 1 : 2;
  if (count === 3) return format === "portrait" ? 1 : 3;

  const target = format === "landscape" ? 1.7 : format === "portrait" ? 0.56 : 1;
  let best = 1;
  let bestScore = Number.POSITIVE_INFINITY;
  const ideal = Math.max(1, Math.round(Math.sqrt(count * target)));
  const maxCols = Math.min(count, Math.max(format === "portrait" ? 4 : 6, ideal));

  for (let columns = 1; columns <= maxCols; columns += 1) {
    const rows = Math.ceil(count / columns);
    const aspect = columns / rows;
    const remainder = count % columns;
    const ragged = remainder === 0 ? 0 : (columns - remainder) / columns;
    const score = Math.abs(Math.log(aspect / target)) + ragged * 0.35;
    if (score <= bestScore) {
      bestScore = score;
      best = columns;
    }
  }

  return best;
}

/** Fractional column where a row begins, so a short last row sits in the centre. */
export function rowStartColumn(count: number, columns: number, row: number): number {
  const start = row * columns;
  const inRow = Math.min(columns, Math.max(0, count - start));
  return (columns - inRow) / 2;
}

export function spacingRatio(spacing: FlexSpacing): number {
  if (spacing === "none") return 0;
  if (spacing === "tight") return 0.012;
  if (spacing === "wide") return 0.07;
  return 0.034;
}
