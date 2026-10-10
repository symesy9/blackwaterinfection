import type { DemoScenario } from "../types";

type RevealDemoControlsProps = {
  scenario: DemoScenario;
  onScenarioChange: (scenario: DemoScenario) => void;
  onReset: () => void;
};

const OPTIONS: { value: DemoScenario; label: string }[] = [
  { value: "before_milestone", label: "Before 1,111 mints" },
  { value: "milestone", label: "Milestone reached (1,111)" },
  { value: "sellout", label: "Collection sold out (4,444)" },
];

export default function RevealDemoControls({
  scenario,
  onScenarioChange,
  onReset,
}: RevealDemoControlsProps) {
  return (
    <aside className="rv-dev" aria-label="Demo developer controls">
      <p className="rv-dev__label">DEMO CONTROLS — NOT LIVE DATA</p>
      <div className="rv-dev__row">
        <label className="rv-dev__field">
          <span>Milestone simulation</span>
          <select
            value={scenario}
            onChange={(e) => onScenarioChange(e.target.value as DemoScenario)}
          >
            {OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="rv-btn rv-btn--ghost" onClick={onReset}>
          RESET DEMO
        </button>
      </div>
    </aside>
  );
}
