import type { RevealPageMode } from "../lib/revealMode";

type RevealModeTabsProps = {
  mode: RevealPageMode;
  onChange: (mode: RevealPageMode) => void;
};

export default function RevealModeTabs({ mode, onChange }: RevealModeTabsProps) {
  return (
    <div className="rv-mode-tabs" role="tablist" aria-label="Reveal terminal mode">
      <button
        type="button"
        role="tab"
        aria-selected={mode === "real"}
        className={`rv-mode-tabs__btn${mode === "real" ? " is-active" : ""}`}
        onClick={() => onChange("real")}
      >
        HOLDER TERMINAL (READ-ONLY)
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "demo"}
        className={`rv-mode-tabs__btn${mode === "demo" ? " is-active" : ""}`}
        onClick={() => onChange("demo")}
      >
        TRAINING DEMO
      </button>
    </div>
  );
}
