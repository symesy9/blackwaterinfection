import { flexArtworkBaseUrl, ratArtworkUrl } from "./artwork";

const loaded = new Map<number, HTMLImageElement>();
const inflight = new Map<number, Promise<HTMLImageElement>>();
const CONCURRENCY = 6;

function assignCrossOrigin(image: HTMLImageElement, url: string) {
  try {
    const resolved = new URL(url, window.location.href);
    if (resolved.origin !== window.location.origin) image.crossOrigin = "anonymous";
  } catch {
    image.crossOrigin = "anonymous";
  }
}

function loadUrl(url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    assignCrossOrigin(image, url);
    image.decoding = "async";
    const timer = setTimeout(() => {
      image.src = "";
      reject(new Error("image timed out"));
    }, 12_000);
    const finish = (error?: Error) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
    };
    const onAbort = () => {
      image.src = "";
      finish(new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    image.onload = () => {
      if (signal?.aborted) {
        finish(new Error("aborted"));
        return;
      }
      const probe = document.createElement("canvas");
      probe.width = 1;
      probe.height = 1;
      const context = probe.getContext("2d");
      if (!context) {
        finish(new Error("canvas unavailable"));
        return;
      }
      context.drawImage(image, 0, 0, 1, 1);
      try {
        context.getImageData(0, 0, 1, 1);
      } catch {
        finish(new Error("image is not canvas-safe"));
        return;
      }
      finish();
      resolve(image);
    };
    image.onerror = () => finish(new Error("image failed"));
    image.src = url;
  });
}

async function loadWithRetry(url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  try {
    return await loadUrl(url, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    return loadUrl(url, signal);
  }
}

export async function loadRatArtwork(tokenId: number, signal?: AbortSignal): Promise<HTMLImageElement | null> {
  const cached = loaded.get(tokenId);
  if (cached) return cached;
  const pending = inflight.get(tokenId);
  if (pending) {
    try {
      return await pending;
    } catch {
      return null;
    }
  }

  const url = ratArtworkUrl(tokenId, flexArtworkBaseUrl());
  if (!url) return null;
  const promise = loadWithRetry(url, signal);
  inflight.set(tokenId, promise);
  try {
    const image = await promise;
    loaded.set(tokenId, image);
    return image;
  } catch {
    return null;
  } finally {
    inflight.delete(tokenId);
  }
}

export async function loadRatArtworks(
  tokenIds: readonly number[],
  onProgress: (loadedCount: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Map<number, HTMLImageElement | null>> {
  const images = new Map<number, HTMLImageElement | null>();
  let finished = 0;
  const queue = [...tokenIds];
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (queue.length > 0) {
      if (signal?.aborted) return;
      const tokenId = queue.shift();
      if (tokenId === undefined) return;
      const image = await loadRatArtwork(tokenId, signal);
      images.set(tokenId, image);
      finished += 1;
      onProgress(finished, tokenIds.length);
    }
  });
  await Promise.all(workers);
  return images;
}

export function clearFlexImageCacheForTests(): void {
  loaded.clear();
  inflight.clear();
}
