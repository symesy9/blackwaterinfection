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

function noiseBurst(durationMs: number, gain = 0.05) {
  const ac = ctx();
  if (!ac) return;
  const length = Math.max(1, Math.floor(ac.sampleRate * (durationMs / 1000)));
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const fade = 1 - i / length;
    data[i] = (Math.random() * 2 - 1) * fade;
  }
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1600;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter);
  filter.connect(g);
  g.connect(ac.destination);
  src.start();
}

export function playAuthorisationSound() {
  tone(220, 90, "sine", 0.06);
  window.setTimeout(() => tone(330, 110, "sine", 0.05), 80);
  window.setTimeout(() => tone(440, 80, "square", 0.03), 170);
}

export function playAlarmSound() {
  for (let i = 0; i < 8; i++) {
    window.setTimeout(() => {
      tone(i % 2 === 0 ? 620 : 980, 100, "sawtooth", 0.07);
    }, i * 115);
  }
}

export function playMechanicalSound() {
  tone(90, 220, "triangle", 0.08);
  window.setTimeout(() => tone(70, 260, "triangle", 0.07), 100);
  window.setTimeout(() => tone(140, 80, "square", 0.04), 240);
}

/** Rising charge while the seal decrypts. */
export function playChargeSound() {
  const ac = ctx();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = "sawtooth";
  const now = ac.currentTime;
  osc.frequency.setValueAtTime(70, now);
  osc.frequency.exponentialRampToValueAtTime(720, now + 1.5);
  g.gain.setValueAtTime(0.045, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(now);
  osc.stop(now + 1.55);
}

export function playRevealImpactSound(tier: "standard" | "rare" | "unique") {
  const base = tier === "unique" ? 523 : tier === "rare" ? 392 : 330;
  noiseBurst(tier === "unique" ? 260 : 180, tier === "unique" ? 0.09 : 0.055);
  tone(base, 180, "square", 0.08);
  window.setTimeout(() => tone(base * 1.25, 240, "sawtooth", 0.055), 70);
  window.setTimeout(() => tone(base * 1.5, 360, "triangle", 0.07), 150);
  if (tier !== "standard") {
    window.setTimeout(() => tone(base * 2, 420, "sine", 0.06), 230);
  }
  if (tier === "unique") {
    window.setTimeout(() => tone(base * 2.5, 520, "triangle", 0.05), 340);
    window.setTimeout(() => noiseBurst(140, 0.04), 360);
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
