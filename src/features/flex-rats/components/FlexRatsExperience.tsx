import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { HOME_ASSETS } from "../../../lib/homeAssets";
import { flexArtworkBaseUrl } from "../lib/artwork";
import { searchFlexRats } from "../lib/client";
import { EXPORT_EDGE, PREVIEW_EDGE, gridCellSize, gridImageBoxes } from "../lib/gridGeometry";
import { loadRatArtworks } from "../lib/loadArtwork";
import {
  autoColumns,
  type FlexBackground,
  type FlexFormat,
  type FlexSpacing,
} from "../lib/layout";
import {
  RAT_TRAIT_KEYS,
  RAT_TRAIT_LABELS,
  parseTraitBook,
  reorderVisible,
  sortTokenIds,
  type RatTraitBook,
  type RatTraitKey,
} from "../lib/order";
import { FLEX_MAX_RATS, FLEX_MAX_WALLETS, BW_RATS_OPENSEA_URL } from "../lib/limits";
import { canvasToJpeg, renderFlexGrid, renderOpeningFrame } from "../lib/renderGrid";
import { GIF_FRAME_SIZE, imagesToGif } from "../lib/shareGif";
import type { FlexRatRecord } from "../server/lookup";
import { prepareWalletFields } from "../lib/wallets";

type Phase = "form" | "searching" | "error" | "empty" | "ready";

const LAYOUTS: { value: FlexFormat; label: string }[] = [
  { value: "square", label: "Square" },
  { value: "landscape", label: "Wide" },
  { value: "portrait", label: "Tall" },
];
type SortKey = "custom" | "token" | RatTraitKey;

function shuffleIds(ids: readonly number[]): number[] {
  const next = [...ids];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const current = next[index]!;
    next[index] = next[swap]!;
    next[swap] = current;
  }
  return next;
}

function loadLocalImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export default function FlexRatsExperience() {
  const [fields, setFields] = useState<string[]>([""]);
  const [fieldErrors, setFieldErrors] = useState<Record<number, string>>({});
  const [phase, setPhase] = useState<Phase>("form");
  const [status, setStatus] = useState("");
  const [rats, setRats] = useState<FlexRatRecord[]>([]);
  const [order, setOrder] = useState<number[]>([]);
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [images, setImages] = useState<Map<number, HTMLImageElement | null>>(new Map());
  const [loadedCount, setLoadedCount] = useState(0);
  const [format, setFormat] = useState<FlexFormat>("square");
  const [columns, setColumns] = useState<"auto" | number>("auto");
  const [spacing, setSpacing] = useState<FlexSpacing>("none");
  const [background, setBackground] = useState<FlexBackground>("none");
  const [showLogo, setShowLogo] = useState(true);
  const [gifSeconds, setGifSeconds] = useState(10);
  const [gifLengthOpen, setGifLengthOpen] = useState(false);
  const [showTokenIds, setShowTokenIds] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("token");
  const [traitBook, setTraitBook] = useState<RatTraitBook>(new Map());
  const [traitNote, setTraitNote] = useState("");
  const drag = useRef<{ from: number; over: number } | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [warning, setWarning] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [shareKind, setShareKind] = useState<"image" | "gif" | null>(null);
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const previewObject = useRef("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/flex-rats/traits.json")
      .then((response) => {
        if (!response.ok) throw new Error("traits missing");
        return response.json();
      })
      .then((body: unknown) => {
        if (!cancelled) setTraitBook(parseTraitBook(body));
      })
      .catch(() => {
        if (!cancelled) setTraitNote("Trait order is unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void loadLocalImage(HOME_ASSETS.headerLogo).then(setLogo);
    return () => {
      searchAbort.current?.abort();
      if (previewObject.current) URL.revokeObjectURL(previewObject.current);
    };
  }, []);

  const selected = useMemo(
    () => order.filter((id) => !removed.has(id)),
    [order, removed],
  );
  const artworkReady = rats.length === 0 || loadedCount >= rats.length;
  const missingIds = selected.filter((id) => images.get(id) == null);
  const logoOn = showLogo && logo !== null;
  const itemCount = selected.length + (logoOn ? 1 : 0);
  const columnCount = columns === "auto" ? autoColumns(Math.max(itemCount, 1), format) : columns;
  const previewCell = gridCellSize(itemCount, columnCount, spacing, showTokenIds, PREVIEW_EDGE);
  const previewGrid = gridImageBoxes({
    count: itemCount,
    columns: columnCount,
    spacing,
    showTokenIds,
    cell: previewCell,
  });
  const logoOffset = logoOn ? 1 : 0;

  useEffect(() => {
    if (phase !== "ready" || loadedCount === 0 || selected.length === 0) return;
    let cancelled = false;
    void (async () => {
      await document.fonts.load('16px "Share Tech Mono"').catch(() => undefined);
      const canvas = renderFlexGrid({
        rats: selected.map((id) => ({ tokenId: id, image: images.get(id) ?? null })),
        columns: columnCount,
        spacing,
        background,
        showTokenIds,
        includeLogo: logoOn,
        logo,
        cell: previewCell,
        markMissing: artworkReady,
      });
      const blob = await canvasToJpeg(canvas);
      if (cancelled) return;
      if (previewObject.current) URL.revokeObjectURL(previewObject.current);
      const url = URL.createObjectURL(blob);
      previewObject.current = url;
      setPreviewUrl(url);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    phase,
    artworkReady,
    selected,
    images,
    columnCount,
    spacing,
    background,
    showTokenIds,
    logoOn,
    logo,
    previewCell,
  ]);

  async function loadImages(nextRats: FlexRatRecord[]) {
    const tokenIds = nextRats.map((rat) => rat.tokenId);
    if (!flexArtworkBaseUrl()) {
      setImages(new Map(tokenIds.map((tokenId) => [tokenId, null])));
      setLoadedCount(tokenIds.length);
      setWarning("Rat artwork is not configured on this site yet.");
      return;
    }
    setLoadedCount(0);
    const loaded = await loadRatArtworks(tokenIds, (count) => setLoadedCount(count));
    setImages(loaded);
    setLoadedCount(tokenIds.length);
  }

  async function runSearch() {
    const prepared = prepareWalletFields(fields);
    if (prepared.errors.length > 0) {
      const next: Record<number, string> = {};
      for (const error of prepared.errors) next[error.index] = error.message;
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    setPhase("searching");
    setStatus("Reading Blackwater Rats for these wallets.");
    setWarning("");
    setPreviewUrl("");
    try {
      const result = await searchFlexRats(prepared.wallets, controller.signal);
      if (controller.signal.aborted) return;
      if (result.outcome === "empty") {
        setRats([]);
        setPhase("empty");
        setStatus("");
        return;
      }
      if (result.outcome !== "ok") {
        setPhase("error");
        setStatus(result.message || "The collection search failed. This is not an empty wallet.");
        return;
      }
      setRats(result.rats);
      setOrder(result.rats.map((rat) => rat.tokenId));
      setSortKey("token");
      setRemoved(new Set());
      setStatus(result.message ?? "");
      setPhase("ready");
      await loadImages(result.rats);
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhase("error");
      setStatus(
        error instanceof Error
          ? error.message
          : "The collection search failed. This is not an empty wallet.",
      );
    }
  }

  async function retryImages() {
    const missing = rats.filter((rat) => images.get(rat.tokenId) == null).map((rat) => rat.tokenId);
    if (missing.length === 0) return;
    const loaded = await loadRatArtworks(missing, () => undefined);
    setImages((current) => {
      const next = new Map(current);
      for (const [id, image] of loaded) next.set(id, image);
      return next;
    });
  }

  async function buildExport(): Promise<Blob | null> {
    if (missingIds.length > 0) {
      setWarning(
        `${missingIds.length} selected ${missingIds.length === 1 ? "Rat is" : "Rats are"} still unavailable. Retry the artwork, or remove ${missingIds.length === 1 ? "it" : "them"} before downloading.`,
      );
      return null;
    }
    setWarning("");
    await document.fonts.load('16px "Share Tech Mono"').catch(() => undefined);
    const canvas = renderFlexGrid({
      rats: selected.map((id) => ({ tokenId: id, image: images.get(id) ?? null })),
      columns: columnCount,
      spacing,
      background,
      showTokenIds,
      includeLogo: logoOn,
      logo,
      cell: gridCellSize(itemCount, columnCount, spacing, showTokenIds, EXPORT_EDGE),
      markMissing: true,
    });
    return canvasToJpeg(canvas);
  }

  function saveFile(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function onDownload() {
    if (selected.length === 0 || downloading) return;
    setDownloading(true);
    try {
      const blob = await buildExport();
      if (!blob) return;
      saveFile(blob, "blackwater-rats-grid.jpg");
    } catch {
      setWarning("The grid could not be saved. Try the download again.");
    } finally {
      setDownloading(false);
    }
  }

  async function onShareImage() {
    if (shareKind || selected.length === 0) return;
    setShareKind("image");
    try {
      const blob = await buildExport();
      if (!blob) return;
      saveFile(blob, "blackwater-rats-grid.jpg");
    } catch {
      setWarning("The grid could not be saved. Try the share again.");
    } finally {
      setShareKind(null);
    }
  }

  async function onShareGif() {
    if (shareKind || selected.length === 0) return;
    if (!gifLengthOpen) {
      setGifLengthOpen(true);
      return;
    }
    if (missingIds.length > 0) {
      setWarning(
        `${missingIds.length} selected ${missingIds.length === 1 ? "Rat is" : "Rats are"} still unavailable. Retry the artwork, or remove ${missingIds.length === 1 ? "it" : "them"} before sharing.`,
      );
      return;
    }
    setShareKind("gif");
    setWarning("");
    try {
      await document.fonts.load('16px "Share Tech Mono"').catch(() => undefined);
      const rats = selected.flatMap((id) => {
        const image = images.get(id);
        return image ? [image] : [];
      });
      let mark = logo;
      if (!mark) {
        mark = await loadLocalImage(HOME_ASSETS.headerLogo);
        if (mark) setLogo(mark);
      }
      const frames: CanvasImageSource[] = [];
      if (mark) frames.push(renderOpeningFrame(mark, "logo", GIF_FRAME_SIZE));
      else if (rats[0]) frames.push(renderOpeningFrame(rats[0], "cover", GIF_FRAME_SIZE));
      frames.push(...(mark ? rats : rats.slice(1)));
      saveFile(await imagesToGif(frames, gifSeconds * 1000), "blackwater-rats.gif");
    } catch {
      setWarning("The GIF could not be saved. Try the share again.");
    } finally {
      setShareKind(null);
    }
  }

  function finishDrag() {
    const current = drag.current;
    drag.current = null;
    setDragFrom(null);
    setDragOver(null);
    if (!current || current.from === current.over) return;
    setSortKey("custom");
    setOrder((ids) => reorderVisible(ids, removed, current.from, current.over));
  }

  function onDragStart(index: number, event: PointerEvent<HTMLButtonElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { from: index, over: index };
    setDragFrom(index);
    setDragOver(index);
  }

  function onDragMove(event: PointerEvent<HTMLButtonElement>) {
    if (!drag.current) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-rat-index]");
    const index = hit ? Number(hit.dataset.ratIndex) : drag.current.over;
    if (!Number.isInteger(index) || index === drag.current.over) return;
    drag.current = { from: drag.current.from, over: index };
    setDragOver(index);
  }

  function onSort(value: string) {
    const key = value as SortKey;
    setSortKey(key);
    if (key === "custom") return;
    setOrder((ids) => sortTokenIds(ids, key, traitBook));
  }

  function resetToForm() {
    setPhase("form");
    setStatus("");
    setWarning("");
  }

  return (
    <section className="bw-flex">
      <header className="bw-flex__header">
        <p className="bw-site-page__eyebrow">Blackwater Rats</p>
        <h1 className="bw-flex__title">Flex Your Rats</h1>
        <p className="bw-flex__lead">
          The streets are yours. Enter a wallet and the grid builds itself.
        </p>
      </header>

      {phase === "form" || phase === "searching" ? (
        <form
          className="bw-flex__form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void runSearch();
          }}
        >
          <h2 className="bw-flex__prompt">Show us your Rats.</h2>
          {fields.map((value, index) => (
            <div className="bw-flex__field" key={index}>
              <label className="bw-flex__label" htmlFor={`bw-flex-wallet-${index}`}>
                {index === 0 ? "Ethereum wallet" : `Wallet ${index + 1}`}
              </label>
              <div className="bw-flex__field-row">
                <input
                  id={`bw-flex-wallet-${index}`}
                  className="bw-flex__input"
                  value={value}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Enter your Ethereum wallet address..."
                  aria-invalid={fieldErrors[index] ? true : undefined}
                  onChange={(event) => {
                    const next = [...fields];
                    next[index] = event.target.value;
                    setFields(next);
                  }}
                />
                {index > 0 ? (
                  <button
                    type="button"
                    className="bw-flex__text-btn"
                    onClick={() => setFields(fields.filter((_, item) => item !== index))}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
              {fieldErrors[index] ? (
                <p className="bw-flex__field-error">{fieldErrors[index]}</p>
              ) : null}
            </div>
          ))}

          {fields.length < FLEX_MAX_WALLETS ? (
            <button
              type="button"
              className="bw-flex__text-btn"
              onClick={() => setFields([...fields, ""])}
            >
              + Add another wallet
            </button>
          ) : null}

          <button className="bw-flex__button" type="submit" disabled={phase === "searching"}>
            {phase === "searching" ? "Finding Rats…" : "Find my Rats"}
          </button>
          <p className="bw-flex__note">
            Public addresses only. No wallet connection, signature, or transaction.
            Up to {FLEX_MAX_WALLETS} wallets and {FLEX_MAX_RATS} Rats in one grid.
          </p>
          {phase === "searching" ? (
            <p className="bw-flex__status" role="status">
              {status}
            </p>
          ) : null}
        </form>
      ) : null}

      {phase === "error" ? (
        <div className="bw-flex__panel" role="alert">
          <h2 className="bw-flex__prompt">Search interrupted.</h2>
          <p>{status}</p>
          <div className="bw-flex__row">
            <button type="button" className="bw-flex__button" onClick={resetToForm}>
              Edit wallet
            </button>
            <button type="button" className="bw-flex__button bw-flex__button--ghost" onClick={() => void runSearch()}>
              Try again
            </button>
          </div>
        </div>
      ) : null}

      {phase === "empty" ? (
        <div className="bw-flex__panel">
          <h2 className="bw-flex__prompt">No Rats found.</h2>
          <p>The streets are waiting.</p>
          <div className="bw-flex__row">
            <button type="button" className="bw-flex__button" onClick={resetToForm}>
              Edit wallet
            </button>
            <button
              type="button"
              className="bw-flex__button bw-flex__button--ghost"
              onClick={() => {
                setFields([""]);
                setFieldErrors({});
                setPhase("form");
              }}
            >
              Try another wallet
            </button>
            <a className="bw-flex__button bw-flex__button--ghost" href={BW_RATS_OPENSEA_URL} target="_blank" rel="noopener noreferrer">
              View on OpenSea
            </a>
          </div>
        </div>
      ) : null}

      {phase === "ready" ? (
        <div className="bw-flex__studio">
          <div className="bw-flex__toolbar">
            <button
              type="button"
              className="bw-flex__button bw-flex__button--ghost"
              onClick={() => {
                setSortKey("custom");
                setOrder(shuffleIds(order));
              }}
            >
              Shuffle
            </button>
            <div className="bw-flex__layout" role="group" aria-label="Layout">
              {LAYOUTS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={format === item.value ? "is-on" : undefined}
                  aria-pressed={format === item.value}
                  onClick={() => setFormat(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <label className="bw-flex__order">
              <span>Order</span>
              <select value={sortKey} onChange={(event) => onSort(event.target.value)}>
                <option value="custom">As arranged</option>
                <option value="token">Token number</option>
                {RAT_TRAIT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {RAT_TRAIT_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
            <label className="bw-flex__logo">
              <input
                type="checkbox"
                checked={showLogo}
                onChange={(event) => setShowLogo(event.target.checked)}
              />
              Logo
            </label>
            <button type="button" className="bw-flex__button" onClick={onDownload} disabled={downloading || selected.length === 0 || !artworkReady}>
              {downloading ? "Preparing…" : "Download my grid"}
            </button>
          </div>
          <p className="bw-flex__note">
            Drag a Rat to move it.{showLogo ? " The logo stays in the first cell." : ""} {traitNote}
          </p>

          <details className="bw-flex__customise">
            <summary>Customise</summary>
            <div className="bw-flex__settings">
              <label className="bw-flex__select">
                <span>Columns</span>
                <select
                  value={String(columns)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setColumns(value === "auto" ? "auto" : Number(value));
                  }}
                >
                  <option value="auto">Automatic</option>
                  {[1, 2, 3, 4, 5, 6].map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              </label>
              <label className="bw-flex__select">
                <span>Spacing</span>
                <select value={spacing} onChange={(event) => setSpacing(event.target.value as FlexSpacing)}>
                  <option value="none">None</option>
                  <option value="tight">Tight</option>
                  <option value="balanced">Balanced</option>
                  <option value="wide">Wide</option>
                </select>
              </label>
              <label className="bw-flex__select">
                <span>Background</span>
                <select value={background} onChange={(event) => setBackground(event.target.value as FlexBackground)}>
                  <option value="none">None</option>
                  <option value="charcoal">Charcoal</option>
                  <option value="black">Black</option>
                  <option value="ember">Ember</option>
                </select>
              </label>
              <label className="bw-flex__check">
                <input
                  type="checkbox"
                  checked={showTokenIds}
                  onChange={(event) => setShowTokenIds(event.target.checked)}
                />
                Show token IDs
              </label>
            </div>
            <div className="bw-flex__chips" aria-label="Rats in this grid">
              {order.map((id) => {
                const off = removed.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`bw-flex__chip${off ? " is-off" : ""}`}
                    aria-pressed={!off}
                    onClick={() => {
                      setRemoved((current) => {
                        const next = new Set(current);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        return next;
                      });
                    }}
                  >
                    #{id}
                  </button>
                );
              })}
            </div>
          </details>

          <p className="bw-flex__count">
            {selected.length} {selected.length === 1 ? "Rat" : "Rats"}
            {status ? ` — ${status}` : ""}
          </p>

          {!artworkReady ? (
            <p className="bw-flex__status" role="status">
              Loading artwork {loadedCount} of {rats.length}
            </p>
          ) : null}

          {artworkReady && missingIds.length > 0 ? (
            <div className="bw-flex__warning" role="status">
              <p>
                {missingIds.length} {missingIds.length === 1 ? "image is" : "images are"} unavailable.
                Nothing else has been substituted.
              </p>
              <button type="button" className="bw-flex__text-btn" onClick={() => void retryImages()}>
                Retry artwork
              </button>
            </div>
          ) : null}

          {warning ? <p className="bw-flex__warning">{warning}</p> : null}

          <div className={`bw-flex__stage bw-flex__stage--${format}`}>
            {selected.length === 0 ? (
              <p className="bw-flex__status">Put at least one Rat back into the grid.</p>
            ) : previewUrl ? (
              <div className="bw-flex__frame">
                <img className="bw-flex__preview" src={previewUrl} alt="Your Blackwater Rats grid" />
                <div className="bw-flex__hits">
                  {previewGrid.boxes.map((box) => {
                    const ratIndex = box.index - logoOffset;
                    const id = selected[ratIndex];
                    if (ratIndex < 0 || id === undefined) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`bw-flex__hit${dragFrom === ratIndex ? " is-dragging" : ""}${dragOver === ratIndex && dragFrom !== ratIndex ? " is-over" : ""}`}
                        data-rat-index={ratIndex}
                        aria-label={`Drag Rat ${id}`}
                        style={{
                          left: `${(box.x / previewGrid.width) * 100}%`,
                          top: `${(box.y / previewGrid.height) * 100}%`,
                          width: `${(box.size / previewGrid.width) * 100}%`,
                          height: `${(box.size / previewGrid.height) * 100}%`,
                        }}
                        onPointerDown={(event) => onDragStart(ratIndex, event)}
                        onPointerMove={onDragMove}
                        onPointerUp={finishDrag}
                        onPointerCancel={finishDrag}
                      />
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="bw-flex__status">Composing the grid.</p>
            )}
          </div>

          {gifLengthOpen ? (
            <label className="bw-flex__duration">
              <span>GIF length</span>
              <input
                type="range"
                min={2}
                max={20}
                step={1}
                value={gifSeconds}
                aria-valuemin={2}
                aria-valuemax={20}
                aria-valuenow={gifSeconds}
                aria-valuetext={`${gifSeconds} seconds`}
                onChange={(event) => setGifSeconds(Number(event.target.value))}
              />
              <span>{gifSeconds} seconds</span>
            </label>
          ) : null}
          <div className="bw-flex__row">
            <button
              type="button"
              className="bw-flex__button bw-flex__button--ghost"
              onClick={() => void onShareImage()}
              disabled={shareKind !== null || selected.length === 0 || !artworkReady}
            >
              {shareKind === "image" ? "Preparing…" : "Share image"}
            </button>
            <button
              type="button"
              className="bw-flex__button bw-flex__button--ghost"
              onClick={() => void onShareGif()}
              disabled={shareKind !== null || selected.length === 0 || !artworkReady}
            >
              {shareKind === "gif" ? "Preparing GIF…" : gifLengthOpen ? "Create GIF" : "Share GIF"}
            </button>
            <button type="button" className="bw-flex__text-btn" onClick={resetToForm}>
              Edit wallet
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
