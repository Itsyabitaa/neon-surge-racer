import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { TRACKS, CARS, DIFFICULTIES } from "./tracks.js";
import { AudioEngine } from "./audio.js";
import { Particles } from "./particles.js";
import { Track, buildWorld, animateWorld, disposeObject, makeNameLabel } from "./world.js";
import { makeCar, makeCarEnvironment } from "./cars.js";
import { G, clamp, lerp, rand, computeOrder, totalDistance, loadJSON, saveJSON } from "./state.js";
import { buildPads, updatePads, updateEntities, clearEntities, usePowerup, threatTo, applyBoost } from "./combat.js";
import { updatePlayer, updateAi, updateCollisions, updatePasses, updateCarMeshes, activateOverdrive } from "./drive.js";
import { createHud } from "./hud.js";

const RIVALS = [
  { name: "Vex", color: 0xff2e88, accent: 0xffd166 },
  { name: "Nova", color: 0x7c4dff, accent: 0x00e5ff },
  { name: "Rook", color: 0x1b2130, accent: 0xff334f },
  { name: "Kira", color: 0xff9f1c, accent: 0xffffff },
  { name: "Echo", color: 0x00c853, accent: 0xffd166 },
  { name: "Juno", color: 0xf5f5f5, accent: 0xff2e88 },
  { name: "Onyx", color: 0x263238, accent: 0xb26bff },
];
const PLAYER_LOOK = { name: "You", color: 0x00a8ff, accent: 0x7cffb2 };
const RECORDS_KEY = "neonSurge.records";

export function createGame({ canvas, hudRoot, onFinish, onPauseChange, onReady }) {
  // ---- Renderer ------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 2000);
  camera.position.set(0, 30, -60);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.75, 0.55, 0.6);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const hemi = new THREE.HemisphereLight(0x8fb7ff, 0x17102e, 1.6);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xbdd7ff, 2);
  sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 400 });
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight, sunLight.target);
  const headlight = new THREE.SpotLight(0xbffcff, 90, 85, 0.5, 0.55, 1.3);
  scene.add(headlight, headlight.target);

  const carEnvironment = makeCarEnvironment(renderer);
  const particles = new Particles(6000);
  scene.add(particles.points);
  const audio = new AudioEngine();
  Object.assign(G, { scene, camera, renderer, particles, audio, hud: createHud(hudRoot) });

  let quality = "high";
  function setQuality(q) {
    quality = q;
    const high = q === "high";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 1.75 : 1));
    renderer.shadowMap.enabled = high;
    sunLight.castShadow = high;
    scene.traverse((o) => {
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true));
    });
    resize();
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  }
  window.addEventListener("resize", resize);

  // ---- Track ---------------------------------------------------------------
  let padsGroup = null;
  function loadTrack(trackId) {
    if (G.track?.def.id === trackId && G.world) return;
    const def = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
    if (G.world) {
      scene.remove(G.world);
      disposeObject(G.world);
    }
    if (padsGroup) {
      scene.remove(padsGroup);
      disposeObject(padsGroup);
    }
    clearEntities();
    G.track = new Track(def);
    G.world = buildWorld(G.track);
    scene.add(G.world);
    padsGroup = buildPads();
    scene.add(padsGroup);
    const t = def.theme;
    scene.background = new THREE.Color(t.fog);
    scene.fog = new THREE.FogExp2(t.fog, t.fogDensity);
    hemi.color.setHex(t.hemiSky);
    hemi.groundColor.setHex(t.hemiGround);
    sunLight.color.setHex(t.sun);
    renderer.toneMappingExposure = t.exposure;
    if (!G.racers.length) createRacers();
    setQuality(quality);
  }

  // ---- Racers --------------------------------------------------------------
  function createRacers() {
    for (const r of G.racers) {
      scene.remove(r.mesh);
      disposeObject(r.mesh);
    }
    const playerCar = CARS.find((c) => c.id === G.settings.carId) ?? CARS[0];
    const looks = [...RIVALS.slice(0, 4), PLAYER_LOOK, ...RIVALS.slice(4)];
    G.racers = looks.map((look, index) => {
      const isPlayer = look === PLAYER_LOOK;
      const car = isPlayer ? playerCar : CARS[(index * 2 + 1) % CARS.length];
      const mesh = makeCar(look.color, look.accent, car, { envMap: carEnvironment, number: [7, 21, 3, 44, 1, 88, 12, 9][index] });
      if (!isPlayer) {
        mesh.userData.label = makeNameLabel(look.name, look.accent);
        mesh.add(mesh.userData.label);
      }
      scene.add(mesh);
      return {
        ...look,
        index,
        isPlayer,
        car,
        stats: car,
        mesh,
        maxHealth: car.armor,
        drift: { active: false, charge: 0, dir: 0, tier: -1 },
        ai: { lane: 0, thinkAt: 0, useAt: 0, laneBias: 0, pace: 0, heldSince: 0 },
      };
    });
    G.player = G.racers.find((r) => r.isPlayer);
  }

  function resetRacers(now) {
    G.racers.forEach((r, slot) => {
      Object.assign(r, {
        progress: -10 - Math.floor(slot / 2) * 8,
        lateral: slot % 2 === 0 ? -3.6 : 3.6,
        latVel: 0,
        speed: 0,
        steer: 0,
        slip: 0,
        health: r.maxHealth,
        inventory: [],
        boostUntil: 0,
        boostPower: 0,
        shieldUntil: 0,
        shieldHits: 0,
        spinUntil: 0,
        slowUntil: 0,
        wreckUntil: 0,
        invulnUntil: 0,
        ramUntil: 0,
        overdrive: 0,
        overdriveUntil: 0,
        wallCooldown: 0,
        contactCooldown: 0,
        passCooldown: 0,
        relSign: 0,
        lap: -1,
        lapStart: now,
        lapTimes: [],
        finished: false,
        finishTime: 0,
        position: slot + 1,
        lastAttacker: null,
      });
      r.drift = { active: false, charge: 0, dir: 0, tier: -1 };
      r.ai = { lane: r.lateral, thinkAt: 0, useAt: now + 5 + Math.random() * 4, laneBias: rand(-1.2, 1.2), pace: rand(-1.2, 1.2), heldSince: now };
    });
  }

  // ---- Race flow -----------------------------------------------------------
  let throttleDownAt = 0;

  function start(settings) {
    audio.init();
    audio.startMusic();
    const carChanged = settings.carId !== G.settings.carId;
    G.settings = { ...G.settings, ...settings };
    G.difficulty = DIFFICULTIES[G.settings.difficulty] ?? DIFFICULTIES.pro;
    setQuality(G.settings.quality);
    loadTrack(G.settings.trackId);
    if (carChanged || !G.racers.length) createRacers();
    const now = performance.now() / 1000;
    resetRacers(now);
    clearEntities();
    particles.clear();
    for (const pad of G.pads) {
      pad.active = true;
      pad.group.visible = true;
    }
    G.style = { score: 0, combo: 1, comboUntil: 0 };
    G.stats = { hits: 0, wrecks: 0, drifts: 0, closePasses: 0, bestCombo: 1 };
    G.player.inventory = ["surge"];
    G.state = "countdown";
    G.countdownEndsAt = now + 3.6;
    lastCount = 4;
    computeOrder();
    G.hud.reset();
    G.hud.message("Grab weapons from the pads. F fires, G fires back.", 4);
    for (const lamp of G.world.userData.animated.lamps) lamp.material.color.setHex(0x1a1a2a);
  }

  let lastCount = 4;
  function updateCountdown(now) {
    const remaining = G.countdownEndsAt - now;
    const count = Math.ceil(remaining - 0.6);
    const lamps = G.world.userData.animated.lamps;
    if (count !== lastCount && count >= 1 && count <= 3) {
      lastCount = count;
      G.hud.center(String(count));
      audio.sfx("count");
      const lit = (3 - count + 1) * 2 - 1;
      lamps.forEach((lamp, i) => lamp.material.color.setHex(i < lit ? 0xff2040 : 0x1a1a2a));
    }
    if (remaining <= 0) {
      G.state = "racing";
      G.raceStartedAt = now;
      G.racers.forEach((r) => (r.lapStart = now));
      lamps.forEach((lamp) => lamp.material.color.setHex(0x40ff80));
      G.hud.center("GO!");
      audio.sfx("go");
      window.setTimeout(() => G.state === "racing" && G.hud.center(""), 800);
      const throttle = getInput().throttle > 0;
      const p = G.player;
      if (throttle && now - throttleDownAt < 0.9) {
        applyBoost(p, now, 1.3, 9);
        G.hud.message("PERFECT LAUNCH!");
        audio.sfx("miniBoost");
      } else if (throttle && now - throttleDownAt > 2.2) {
        p.slowUntil = now + 0.8;
        G.hud.message("Wheelspin! Time the throttle on 1.");
      }
      for (const r of G.racers) if (!r.isPlayer && Math.random() < G.difficulty.aggression * 0.5) applyBoost(r, now, 1, 6);
    }
  }

  function trackLaps(now) {
    const L = G.track.length;
    const laps = G.track.def.laps;
    for (const r of G.racers) {
      const lap = Math.floor(r.progress / L);
      if (lap > r.lap) {
        if (r.lap >= 0) {
          r.lapTimes.push(now - r.lapStart);
          if (r.isPlayer && lap < laps) {
            const final = lap === laps - 1;
            G.hud.center(final ? "FINAL LAP" : `LAP ${lap + 1}`);
            audio.sfx(final ? "finalLap" : "lap");
            window.setTimeout(() => G.state === "racing" && G.hud.center(""), 1300);
          }
        }
        r.lapStart = now;
        r.lap = lap;
      }
      if (!r.finished && r.progress >= L * laps) {
        r.finished = true;
        r.finishTime = now - G.raceStartedAt;
        if (r.isPlayer) finishRace(now);
      }
    }
  }

  function finishRace(now) {
    G.state = "finished";
    computeOrder();
    const p = G.player;
    const elapsed = now - G.raceStartedAt;
    const results = G.order.map((r) => {
      let time = r.finishTime;
      let estimated = false;
      if (!r.finished) {
        const avg = Math.max(10, r.progress / Math.max(1, elapsed));
        time = elapsed + (totalDistance() - r.progress) / avg;
        estimated = true;
      }
      return { name: r.name, car: r.car.name, color: `#${r.color.toString(16).padStart(6, "0")}`, time, estimated, isPlayer: r.isPlayer };
    });
    results.sort((a, b) => a.time - b.time);
    const position = results.findIndex((r) => r.isPlayer) + 1;
    const bestLap = Math.min(...p.lapTimes);
    const records = loadJSON(RECORDS_KEY, {});
    const prev = records[G.track.def.id] ?? {};
    const newRecord = !prev.time || p.finishTime < prev.time;
    records[G.track.def.id] = {
      time: Math.min(prev.time ?? Infinity, p.finishTime),
      lap: Math.min(prev.lap ?? Infinity, bestLap),
      style: Math.max(prev.style ?? 0, G.style.score),
      bestPosition: Math.min(prev.bestPosition ?? 99, position),
    };
    saveJSON(RECORDS_KEY, records);
    audio.sfx(position <= 3 ? "win" : "lose");
    G.hud.center("");
    onFinish?.({
      position,
      total: results.length,
      time: p.finishTime,
      bestLap,
      style: G.style.score,
      stats: { ...G.stats },
      newRecord,
      track: G.track.def.name,
      results,
    });
  }

  function pause() {
    if (G.state !== "racing" && G.state !== "countdown") return;
    G.pausedFrom = G.state;
    G.pausedAt = performance.now() / 1000;
    G.state = "paused";
    audio.stopMusic();
    onPauseChange?.(true);
  }

  function resume() {
    if (G.state !== "paused") return;
    const shift = performance.now() / 1000 - G.pausedAt;
    // Shift every absolute timer so pausing doesn't eat boosts or timers.
    G.raceStartedAt += shift;
    G.countdownEndsAt += shift;
    G.style.comboUntil += shift;
    const timerKeys = ["boostUntil", "shieldUntil", "spinUntil", "slowUntil", "wreckUntil", "invulnUntil", "ramUntil", "overdriveUntil", "lapStart", "wallCooldown", "contactCooldown", "passCooldown"];
    for (const r of G.racers) {
      for (const k of timerKeys) r[k] += shift;
      r.ai.thinkAt += shift;
      r.ai.useAt += shift;
      r.ai.heldSince += shift;
    }
    for (const p of G.projectiles) p.expiresAt += shift;
    for (const s of G.spikes) Object.assign(s, { landAt: s.landAt + shift, launchedAt: s.launchedAt + shift, armedAt: s.armedAt + shift, expiresAt: s.expiresAt + shift });
    for (const s of G.storms) Object.assign(s, { lockAt: s.lockAt + shift, strikeAt: s.strikeAt + shift });
    for (const pad of G.pads) pad.respawnAt += shift;
    G.state = G.pausedFrom;
    audio.startMusic();
    onPauseChange?.(false);
  }

  function quit() {
    G.state = "menu";
    audio.stopMusic();
    clearEntities();
    G.hud.center("");
    document.body.classList.remove("boosting", "overdrive");
  }

  // ---- Input ---------------------------------------------------------------
  const keys = G.keys;
  let gamepadPrev = [];
  function readGamepad() {
    const pad = navigator.getGamepads?.().find((g) => g && g.connected);
    if (!pad) return null;
    const pressed = pad.buttons.map((b) => b.pressed);
    const edge = (i) => pressed[i] && !gamepadPrev[i];
    if (edge(2)) firePlayer(1);
    if (edge(1)) firePlayer(-1);
    if (edge(3)) pressKey("e");
    if (edge(4) || edge(5)) pressKey("q");
    if (edge(9)) pressKey("escape");
    gamepadPrev = pressed;
    return {
      steer: Math.abs(pad.axes[0]) > 0.15 ? pad.axes[0] : 0,
      throttle: pad.buttons[7]?.value ?? 0,
      brake: pad.buttons[6]?.value ?? 0,
      drift: pressed[0],
    };
  }

  function getInput() {
    const k = (...names) => names.some((n) => keys.has(n));
    const input = {
      steer: (k("d", "arrowright") ? 1 : 0) - (k("a", "arrowleft") ? 1 : 0),
      throttle: k("w", "arrowup") ? 1 : 0,
      brake: k("s", "arrowdown") ? 1 : 0,
      drift: k(" ", "shift"),
    };
    const pad = readGamepad();
    if (pad) {
      if (pad.steer) input.steer = pad.steer;
      input.throttle = Math.max(input.throttle, pad.throttle);
      input.brake = Math.max(input.brake, pad.brake);
      input.drift = input.drift || pad.drift;
    }
    return input;
  }

  function firePlayer(direction) {
    const p = G.player;
    if (G.state !== "racing" || !p.inventory.length || performance.now() / 1000 < p.wreckUntil) return;
    usePowerup(p, p.inventory.shift(), direction, performance.now() / 1000);
  }

  let resetCooldown = 0;
  function pressKey(key) {
    const now = performance.now() / 1000;
    if (key === "w" || key === "arrowup") throttleDownAt = now;
    if (key === "escape" || key === "p") {
      if (G.state === "paused") resume();
      else pause();
      return;
    }
    if (key === "m") {
      audio.setMuted(!audio.muted);
      G.hud.message(audio.muted ? "Sound muted" : "Sound on");
    }
    if (key === "n") {
      audio.setMusic(!audio.musicOn);
      G.hud.message(audio.musicOn ? "Music on" : "Music off");
    }
    if (key === "c") G.cameraMode = (G.cameraMode + 1) % 3;
    if (G.state !== "racing") return;
    if (key === "f") firePlayer(1);
    if (key === "g") firePlayer(-1);
    if (key === "e" && activateOverdrive(G.player, now)) G.style.comboUntil = now + 3.5;
    if (key === "q" && G.player.inventory.length > 1) {
      G.player.inventory.push(G.player.inventory.shift());
      audio.sfx("ui");
    }
    if (key === "r" && now > resetCooldown) {
      resetCooldown = now + 3;
      Object.assign(G.player, { lateral: 0, latVel: 0, spinUntil: 0, speed: Math.min(G.player.speed, 15) });
      G.hud.message("Car reset");
    }
  }

  const onKeyDown = (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key) && G.state !== "menu") event.preventDefault();
    const wasDown = keys.has(key);
    keys.add(key);
    if (!event.repeat && !wasDown) pressKey(key);
  };
  const onKeyUp = (event) => keys.delete(event.key.toLowerCase());
  const onBlur = () => {
    keys.clear();
    if (G.state === "racing") pause();
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  // ---- Camera --------------------------------------------------------------
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  function updateCamera(dt, now) {
    const track = G.track;
    if (G.state === "menu" || G.state === "loading") {
      const p = (now * 14) % track.length;
      track.point(p, Math.sin(now * 0.3) * 6, 7 + Math.sin(now * 0.2) * 2, v1);
      track.point(p + 38, 0, 1.5, v2);
      camera.position.lerp(v1, 1 - Math.exp(-2 * dt));
      camLook.lerp(v2, 1 - Math.exp(-3 * dt));
      camera.lookAt(camLook);
      camera.fov = lerp(camera.fov, 60, 0.05);
      camera.updateProjectionMatrix();
      return;
    }
    const p = G.player;
    const speedRatio = clamp(Math.abs(p.speed) / 70, 0, 1);
    const lookBack = keys.has("x");
    const mode = G.cameraMode;
    if (mode === 2 && !lookBack) {
      track.point(p.progress + 0.6, p.lateral, 1.35, v1);
      track.point(p.progress + 30, p.lateral + p.slip * 8, 1.0, v2);
      camPos.copy(v1);
    } else {
      const dist = (mode === 1 ? 19 : 13) + speedRatio * 3;
      const height = (mode === 1 ? 8 : 5.4) + speedRatio * 0.6;
      const dir = lookBack ? 1 : -1;
      track.point(p.progress + dir * dist, p.lateral * 0.6 - p.slip * 4 * -dir, height, v1);
      track.point(p.progress - dir * 22, p.lateral * 0.8, 1.2, v2);
      camPos.lerp(v1, lookBack ? 1 : 1 - Math.exp(-6 * dt));
    }
    if (G.state === "countdown") {
      const t = clamp(1 - (G.countdownEndsAt - now) / 3.6, 0, 1);
      const e = 1 - (1 - t) ** 3;
      track.point(p.progress + 12 - e * 25, p.lateral + (1 - e) * 9, 2.5 + e * 3, v1);
      camPos.copy(v1);
    }
    camera.position.copy(camPos);
    if (G.cameraShake > 0.01) {
      camera.position.x += (Math.random() - 0.5) * G.cameraShake;
      camera.position.y += (Math.random() - 0.5) * G.cameraShake * 0.6;
      G.cameraShake *= Math.exp(-7 * dt);
    }
    camLook.lerp(v2, 1 - Math.exp(-12 * dt));
    camera.lookAt(camLook);
    const boosting = now < p.boostUntil || now < p.overdriveUntil;
    const fov = (mode === 2 ? 72 : 62) + speedRatio * 14 + (boosting ? 6 : 0);
    camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-4 * dt));
    camera.updateProjectionMatrix();
  }

  // ---- Loop ----------------------------------------------------------------
  let last = performance.now();
  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const nowMs = performance.now();
    const now = nowMs / 1000;
    const dt = Math.min((nowMs - last) / 1000, 1 / 30);
    last = nowMs;
    if (!G.track) return;
    const state = G.state;

    if (state === "countdown") updateCountdown(now);
    if (G.state === "racing" || G.state === "finished") {
      const input = getInput();
      if (G.state === "racing") updatePlayer(G.player, dt, now, input);
      for (const r of G.racers) if (!r.isPlayer || G.state === "finished") updateAi(r, dt, now);
      updateCollisions(now);
      updatePads(now, dt, true);
      updateEntities(now, dt);
      computeOrder();
      if (G.state === "racing") {
        updatePasses(now);
        trackLaps(now);
      }
    } else if (state !== "paused") {
      updatePads(now, dt, false);
    }
    if (state !== "paused") {
      updateCarMeshes(now, dt, keys.has("s") || keys.has("arrowdown"));
      particles.update(dt);
    }
    if (G.state === "racing" || G.state === "countdown") G.hud.update(now, threatTo(G.player, now));

    animateWorld(G.world, now, dt, camera);
    updateCamera(dt, now);
    const p = G.player;
    if (p) {
      G.track.point(p.progress, p.lateral, 1.2, headlight.position);
      G.track.point(p.progress + 40, p.lateral * 0.5, 0.6, headlight.target.position);
      const focus = G.state === "menu" ? camLook : p.mesh.position;
      sunLight.position.set(focus.x - 60, focus.y + 120, focus.z - 40);
      sunLight.target.position.copy(focus);
    }
    const input = G.state === "racing" ? getInput() : { throttle: 0 };
    audio.updateEngine(p ? Math.abs(p.speed) / 70 : 0, input.throttle > 0, p && now < p.boostUntil, G.state === "racing" || G.state === "countdown");
    particles.setScale(camera, renderer);
    if (quality === "high") composer.render();
    else renderer.render(scene, camera);
  }

  // ---- Boot ----------------------------------------------------------------
  G.settings = { ...G.settings, ...loadJSON("neonSurge.settings", {}) };
  G.difficulty = DIFFICULTIES[G.settings.difficulty] ?? DIFFICULTIES.pro;
  quality = G.settings.quality ?? "high";
  createRacers();
  loadTrack(G.settings.trackId);
  resetRacers(performance.now() / 1000);
  G.state = "menu";
  frame();
  onReady?.();

  return {
    preview(trackId) {
      if (G.state !== "menu") return;
      loadTrack(trackId);
      resetRacers(performance.now() / 1000);
    },
    previewCar(carId) {
      if (G.state !== "menu" || carId === G.settings.carId) return;
      G.settings.carId = carId;
      createRacers();
      resetRacers(performance.now() / 1000);
    },
    start(settings) {
      saveJSON("neonSurge.settings", { ...G.settings, ...settings });
      start(settings);
    },
    restart() {
      start(G.settings);
    },
    pause,
    resume,
    quit,
    setQuality,
    pressKey,
    keys,
    records: () => loadJSON(RECORDS_KEY, {}),
    destroy() {
      cancelAnimationFrame(raf);
      audio.stopMusic();
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      disposeObject(scene);
      renderer.dispose();
      G.racers = [];
      G.world = null;
      G.track = null;
    },
  };
}
