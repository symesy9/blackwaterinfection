import { GIFEncoder, applyPalette, quantize } from "gifenc";

function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  if (source instanceof HTMLImageElement) return { width: source.naturalWidth, height: source.naturalHeight };
  if (source instanceof HTMLCanvasElement) return { width: source.width, height: source.height };
  return { width: 0, height: 0 };
}

function drawContain(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  size: number,
) {
  const bounds = sourceSize(source);
  if (bounds.width <= 0 || bounds.height <= 0) return;
  const scale = Math.min(size / bounds.width, size / bounds.height);
  const drawW = bounds.width * scale;
  const drawH = bounds.height * scale;
  ctx.drawImage(source, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
}

/** Square GIF frames. 320px and 128 colours keep a long slideshow a few MB. */
export const GIF_FRAME_SIZE = 320;
const GIF_COLORS = 128;

/** One frame per image, looping. `durationMs` is the full length of one play-through. */
export async function imagesToGif(
  frames: readonly CanvasImageSource[],
  durationMs: number,
  size = GIF_FRAME_SIZE,
): Promise<Blob> {
  if (frames.length === 0) throw new Error("There are no images to animate.");
  const gif = GIFEncoder();
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("The GIF could not be drawn.");
  const delay = Math.max(20, Math.round(durationMs / frames.length));

  for (const frame of frames) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, size, size);
    drawContain(ctx, frame, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    const palette = quantize(pixels, GIF_COLORS);
    const index = applyPalette(pixels, palette);
    gif.writeFrame(index, size, size, { palette, delay });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  gif.finish();
  const bytes = gif.bytes();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: "image/gif" });
}
