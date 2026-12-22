import * as THREE from "three";

// Shared mutable game state used by every engine module.
export const G = {
  scene: null,
  camera: null,
  renderer: null,
  particles: null,
  audio: null,
  track: null,
  world: null,
  racers: [],
  player: null,
  pads: [],
  projectiles: [],
  spikes: [],
  storms: [],
  effects: [],
  order: [],
  state: "loading", // loading | menu | countdown | racing | paused | finished
  settings: { trackId: "harbor", carId: "comet", difficulty: "pro", quality: "high" },
  difficulty: null,
  raceStartedAt: 0,
  countdownEndsAt: 0,
  cameraShake: 0,
  cameraMode: 0,
  keys: new Set(),
  hud: null, // HUD api (see hud.js)
  stats: { hits: 0, wrecks: 0, drifts: 0, closePasses: 0, bestCombo: 1 },
  style: { score: 0, combo: 1, comboUntil: 0 },
};

export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;
export const rand = THREE.MathUtils.randFloat;
export const nowSeconds = () => performance.now() / 1000;

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "--";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(2).padStart(5, "0")}`;
}

export function raceTime(now) {
  return G.state === "countdown" ? 0 : Math.max(0, now - G.raceStartedAt);
}

export function totalDistance() {
  return G.track.length * G.track.def.laps;
}

export function computeOrder() {
  G.order = [...G.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  G.order.forEach((racer, index) => {
    racer.position = index + 1;
  });
}

export function racerWorldPosition(racer, height = 0.9, out = new THREE.Vector3()) {
  return G.track.point(racer.progress, racer.lateral, height, out);
}

export function loadJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}
