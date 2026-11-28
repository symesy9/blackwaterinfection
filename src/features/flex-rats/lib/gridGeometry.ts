import { rowStartColumn, spacingRatio, type FlexSpacing } from "./layout";

export type GridImageBox = {
  index: number;
  x: number;
  y: number;
  size: number;
};

export type GridMetrics = {
  width: number;
  height: number;
  boxes: GridImageBox[];
};

/** Longest side of the on-screen grid. */
export const PREVIEW_EDGE = 1100;

/** Longest side of a downloaded still. 1600 keeps a share image under about 1 MB. */
export const EXPORT_EDGE = 1600;

export function gridCellSize(
  count: number,
  columns: number,
  spacing: FlexSpacing,
  showTokenIds: boolean,
  maxEdge: number,
): number {
  if (count <= 0) return 1;
  const cols = Math.max(1, Math.min(columns, count));
  const rows = Math.ceil(count / cols);
  const gapRatio = spacingRatio(spacing);
  const caption = showTokenIds ? 1.14 : 1;
  const widthUnits = cols + Math.max(0, cols - 1) * gapRatio;
  const heightUnits = rows * caption + Math.max(0, rows - 1) * gapRatio;
  return Math.max(1, Math.floor(maxEdge / Math.max(widthUnits, heightUnits)));
}

/** Tiles sit flush in the canvas. There is no outer margin. */
export function gridImageBoxes(input: {
  count: number;
  columns: number;
  spacing: FlexSpacing;
  showTokenIds: boolean;
  cell: number;
}): GridMetrics {
  const { count } = input;
  if (count <= 0) return { width: 1, height: 1, boxes: [] };
  const columns = Math.max(1, Math.min(input.columns, count));
  const rows = Math.ceil(count / columns);
  const cell = Math.max(1, Math.floor(input.cell));
  const gap = Math.round(cell * spacingRatio(input.spacing));
  const caption = input.showTokenIds ? 0.14 : 0;
  const cellHeight = cell * (1 + caption);
  const stepX = cell + gap;
  const stepY = cellHeight + gap;
  const width = columns * cell + gap * (columns - 1);
  const height = rows * cellHeight + gap * (rows - 1);

  const boxes = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const shift = rowStartColumn(count, columns, row);
    return {
      index,
      x: Math.round((column + shift) * stepX),
      y: Math.round(row * stepY),
      size: cell,
    };
  });

  return { width: Math.max(1, width), height: Math.max(1, height), boxes };
}

/** Side gaps where a row does not fill the grid, so a short last line can be backed. */
export function openRowRects(metrics: GridMetrics): { x: number; y: number; width: number; height: number }[] {
  const byRow = new Map<number, GridImageBox[]>();
  for (const box of metrics.boxes) {
    const row = byRow.get(box.y);
    if (row) row.push(box);
    else byRow.set(box.y, [box]);
  }
  const rects: { x: number; y: number; width: number; height: number }[] = [];
  for (const row of byRow.values()) {
    const top = row[0]?.y ?? 0;
    const height = row[0]?.size ?? 0;
    const left = Math.min(...row.map((box) => box.x));
    const right = Math.max(...row.map((box) => box.x + box.size));
    if (left > 0) rects.push({ x: 0, y: top, width: left, height });
    if (right < metrics.width) rects.push({ x: right, y: top, width: metrics.width - right, height });
  }
  return rects;
}
