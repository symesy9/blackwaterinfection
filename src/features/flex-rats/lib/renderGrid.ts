import { gridImageBoxes } from "./gridGeometry";
import type { FlexBackground, FlexSpacing } from "./layout";

export type GridRat = {
  tokenId: number;
  image: CanvasImageSource | null;
};

export type GridRenderOptions = {
  rats: readonly GridRat[];
  columns: number;
  spacing: FlexSpacing;
  background: FlexBackground;
  showTokenIds: boolean;
  includeLogo: boolean;
  logo: CanvasImageSource | null;
  cell: number;
  markMissing?: boolean;
};

const BACKGROUND: Record<Exclude<FlexBackground, "none">, string> = {
  charcoal: "#070606",
  black: "#000000",
  ember: "#120e0c",
};

const CREDIT = "POWERED BY LITTLE OLLIE LABS";

function drawCredit(ctx: CanvasRenderingContext2D, box: { x: number; y: number; size: number }) {
  const family = '"Share Tech Mono", monospace';
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.size, box.size);
  ctx.clip();
  ctx.font = `100px ${family}`;
  ctx.letterSpacing = "0px";
  const spare = [...CREDIT].map((char) => {
    const metrics = ctx.measureText(char);
    const ink = (metrics.actualBoundingBoxLeft || 0) + (metrics.actualBoundingBoxRight || 0);
    return Math.max(0, metrics.width - (ink || metrics.width));
  });
  const tighten = Math.min(...spare) * 0.42;
  ctx.letterSpacing = `${-tighten}px`;
  const spaced = ctx.measureText(CREDIT);
  const spacedWidth = spaced.actualBoundingBoxLeft + spaced.actualBoundingBoxRight || spaced.width;
  const pad = box.size * 0.03;
  const size = ((box.size - pad * 2) / Math.max(1, spacedWidth)) * 100;
  ctx.font = `${size}px ${family}`;
  ctx.letterSpacing = `${(-tighten * size) / 100}px`;
  const metrics = ctx.measureText(CREDIT);
  const left = metrics.actualBoundingBoxLeft || 0;
  const ascent = metrics.actualBoundingBoxAscent || size * 0.72;
  const descent = metrics.actualBoundingBoxDescent || 0;
  const drop = box.size * 0.02;
  ctx.fillStyle = "rgba(0, 0, 0, 0.9)";
  ctx.fillRect(box.x, box.y, box.size, drop + ascent + descent);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(CREDIT, box.x + pad + left, box.y + drop + ascent);
  ctx.restore();
}

function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  if (source instanceof HTMLCanvasElement) {
    return { width: source.width, height: source.height };
  }
  if (source instanceof SVGImageElement) {
    return {
      width: source.width.baseVal.value,
      height: source.height.baseVal.value,
    };
  }
  const video = source as HTMLVideoElement;
  return { width: video.videoWidth, height: video.videoHeight };
}

/** The mark's circle fills more of its file than a Rat circle fills its tile. */
const LOGO_DRAW_SCALE = 0.8 / 0.895;

function drawLogoTile(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  box: { x: number; y: number; size: number },
) {
  ctx.fillStyle = "#000000";
  ctx.fillRect(box.x, box.y, box.size, box.size);
  const draw = box.size * LOGO_DRAW_SCALE;
  const offset = (box.size - draw) / 2;
  drawContain(ctx, source, box.x + offset, box.y + offset, draw, draw);
}

function drawContain(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const size = sourceSize(source);
  if (size.width <= 0 || size.height <= 0) return;
  const scale = Math.min(width / size.width, height / size.height);
  const drawW = size.width * scale;
  const drawH = size.height * scale;
  ctx.drawImage(source, x + (width - drawW) / 2, y + (height - drawH) / 2, drawW, drawH);
}

export function renderFlexGrid(options: GridRenderOptions): HTMLCanvasElement {
  const includeLogo = options.includeLogo && options.logo !== null;
  const count = options.rats.length + (includeLogo ? 1 : 0);
  const metrics = gridImageBoxes({
    count,
    columns: options.columns,
    spacing: options.spacing,
    showTokenIds: options.showTokenIds,
    cell: options.cell,
  });
  const canvas = document.createElement("canvas");
  canvas.width = metrics.width;
  canvas.height = metrics.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = options.background === "none" ? "#000000" : BACKGROUND[options.background];
  ctx.fillRect(0, 0, metrics.width, metrics.height);

  const offset = includeLogo ? 1 : 0;
  if (includeLogo && options.logo) {
    const box = metrics.boxes[0];
    if (box) drawLogoTile(ctx, options.logo, box);
  }

  const caption = options.showTokenIds ? 0.14 : 0;
  metrics.boxes.slice(offset).forEach((box) => {
    const rat = options.rats[box.index - offset];
    if (!rat) return;
    if (rat.image) {
      drawContain(ctx, rat.image, box.x, box.y, box.size, box.size);
    } else if (options.markMissing) {
      ctx.fillStyle = "#c9a227";
      ctx.font = `${Math.max(12, Math.round(box.size * 0.06))}px "Share Tech Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("UNAVAILABLE", box.x + box.size / 2, box.y + box.size / 2);
    }

    if (options.showTokenIds) {
      ctx.fillStyle = "#c9a227";
      ctx.font = `${Math.max(12, Math.round(box.size * 0.075))}px "Share Tech Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`#${rat.tokenId}`, box.x + box.size / 2, box.y + box.size + box.size * caption * 0.5);
    }
  });

  const first = metrics.boxes[0];
  if (first) drawCredit(ctx, first);

  return canvas;
}

/** Square opening frame for the GIF, with the credit burned across the top. */
export function renderOpeningFrame(
  source: CanvasImageSource,
  kind: "logo" | "cover",
  size: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const box = { x: 0, y: 0, size };
  if (kind === "logo") drawLogoTile(ctx, source, box);
  else drawContain(ctx, source, 0, 0, size, size);
  drawCredit(ctx, box);
  return canvas;
}

export async function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((value) => resolve(value), "image/png");
  });
  if (!blob) throw new Error("The grid could not be encoded.");
  return blob;
}

/** Share still. JPEG is much smaller than a lossless grid and holds the line art. */
export async function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((value) => resolve(value), "image/jpeg", 0.85);
  });
  if (!blob) throw new Error("The grid could not be encoded.");
  return blob;
}
