/** Lightweight procedural SFX via Web Audio — no external assets. */

let audioCtx: AudioContext | null = null;

function ctx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    try {
      audioCtx = new AudioContext();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

function tone(
  frequency: number,
  durationMs: number,
  type: OscillatorType = "square",
  gain = 0.06,
) {
  const ac = ctx();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  g.gain.value = gain;
  osc.connect(g);
  g.connect(ac.destination);
  const now = ac.currentTime;
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + durationMs / 1000);
  osc.start(now);
  osc.stop(now + durationMs / 1000);
}

export function playAuthorisationSound() {
  tone(220, 80, "sine", 0.05);
  window.setTimeout(() => tone(330, 100, "sine", 0.04), 90);
}

export function playAlarmSound() {
  for (let i = 0; i < 4; i++) {
    window.setTimeout(() => tone(880, 60, "sawtooth", 0.035), i * 140);
  }
}

export function playMechanicalSound() {
  tone(90, 200, "triangle", 0.07);
  window.setTimeout(() => tone(70, 250, "triangle", 0.06), 120);
}

export function playRevealImpactSound(tier: "standard" | "rare" | "unique") {
  const base = tier === "unique" ? 440 : tier === "rare" ? 360 : 280;
  tone(base, 120, "sine", 0.08);
  window.setTimeout(() => tone(base * 1.5, 180, "sine", 0.06), 100);
  if (tier === "unique") {
    window.setTimeout(() => tone(base * 2, 220, "triangle", 0.05), 200);
  }
}

export const REVEAL_SOUND_PREF_KEY = "bw-reveal-sound-enabled";

export function loadSoundEnabled(): boolean {
  if (typeof sessionStorage === "undefined") return false;
  return sessionStorage.getItem(REVEAL_SOUND_PREF_KEY) === "1";
}

export function saveSoundEnabled(enabled: boolean): void {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.setItem(REVEAL_SOUND_PREF_KEY, enabled ? "1" : "0");
}
