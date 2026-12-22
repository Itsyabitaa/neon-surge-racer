import * as THREE from "three";
import { G, clamp, formatTime, raceTime, totalDistance } from "./state.js";
import { POWERUPS } from "./powerups.js";
import { findTarget } from "./combat.js";
import { driftTier } from "./drive.js";

const projected = new THREE.Vector3();

export function createHud(root) {
  const q = (name) => root.querySelector(`[data-hud="${name}"]`);
  const el = {
    position: q("position"),
    total: q("total"),
    lap: q("lap"),
    speed: q("speed"),
    gear: q("gear"),
    healthBar: q("healthBar"),
    healthValue: q("healthValue"),
    powerups: q("powerups"),
    message: q("message"),
    center: q("center"),
    damage: q("damage"),
    minimap: q("minimap"),
    minimapTitle: q("minimapTitle"),
    raceTime: q("raceTime"),
    lapTime: q("lapTime"),
    bestLap: q("bestLap"),
    progress: q("progress"),
    standings: q("standings"),
    speedBar: q("speedBar"),
    overdriveBar: q("overdriveBar"),
    overdrive: q("overdrive"),
    styleScore: q("styleScore"),
    combo: q("combo"),
    driftMeter: q("driftMeter"),
    toasts: q("toasts"),
    reticle: q("reticle"),
    incoming: q("incoming"),
  };
  const ctx = el.minimap.getContext("2d");
  let trackLayer = null;
  let project = null;
  let messageUntil = 0;
  let inventoryKey = "";
  let lastStandings = 0;
  let lastTarget = null;

  function buildMinimap() {
    const track = G.track;
    const size = el.minimap.width;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < track.N; i += 8) {
      minX = Math.min(minX, track.px[i]);
      maxX = Math.max(maxX, track.px[i]);
      minZ = Math.min(minZ, track.pz[i]);
      maxZ = Math.max(maxZ, track.pz[i]);
    }
    const scale = Math.min((size - 24) / (maxX - minX), (size - 24) / (maxZ - minZ));
    project = (x, z) => [size / 2 + (x - (minX + maxX) / 2) * scale, size / 2 + (z - (minZ + maxZ) / 2) * scale];
    trackLayer = document.createElement("canvas");
    trackLayer.width = size;
    trackLayer.height = size;
    const c = trackLayer.getContext("2d");
    const theme = track.def.theme;
    const color = `#${theme.edgeLeft.toString(16).padStart(6, "0")}`;
    c.beginPath();
    for (let i = 0; i <= track.N; i += 8) {
      const j = i % track.N;
      const [x, y] = project(track.px[j], track.pz[j]);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.lineJoin = "round";
    c.shadowColor = color;
    c.shadowBlur = 10;
    c.strokeStyle = color;
    c.lineWidth = 6;
    c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = "rgba(255,255,255,0.8)";
    c.lineWidth = 1.5;
    c.stroke();
    const [sx, sy] = project(track.px[0], track.pz[0]);
    c.fillStyle = "#ffffff";
    c.fillRect(sx - 4, sy - 4, 8, 8);
    el.minimapTitle.textContent = track.def.name.toUpperCase();
    el.total.textContent = `/ ${G.racers.length}`;
  }

  function drawMinimap() {
    const size = el.minimap.width;
    ctx.clearRect(0, 0, size, size);
    if (!trackLayer) return;
    ctx.drawImage(trackLayer, 0, 0);
    const track = G.track;
    for (const p of G.projectiles) {
      const s = track.point(p.progress, p.lateral, 0, projected);
      const [x, y] = project(s.x, s.z);
      ctx.fillStyle = POWERUPS[p.type].color;
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    for (const r of [...G.racers].sort((a) => (a.isPlayer ? 1 : -1))) {
      const s = track.point(r.progress, r.lateral, 0, projected);
      const [x, y] = project(s.x, s.z);
      ctx.beginPath();
      ctx.arc(x, y, r.isPlayer ? 5.5 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = r.isPlayer ? "#7cffb2" : `#${r.color.toString(16).padStart(6, "0")}`;
      ctx.fill();
      ctx.strokeStyle = "white";
      ctx.lineWidth = r.isPlayer ? 2 : 1;
      ctx.stroke();
    }
  }

  function renderInventory() {
    const inv = G.player.inventory;
    const key = inv.join(",");
    if (key === inventoryKey) return;
    inventoryKey = key;
    el.powerups.innerHTML = "";
    for (let i = 0; i < 3; i += 1) {
      const type = inv[i];
      const slot = document.createElement("div");
      slot.className = `powerup-slot${type && i === 0 ? " active" : ""}`;
      if (type) {
        const def = POWERUPS[type];
        slot.style.setProperty("--slot-color", def.color);
        slot.innerHTML = `<span class="icon" style="color:${def.color}">${def.icon}</span><span class="name">${def.name}</span>`;
      } else {
        slot.innerHTML = '<span class="icon">·</span><span class="name">Empty</span>';
      }
      el.powerups.append(slot);
    }
  }

  function updateStandings(nowMs) {
    if (nowMs - lastStandings < 250) return;
    lastStandings = nowMs;
    const leader = G.order[0];
    el.standings.innerHTML = G.order
      .map((r, i) => {
        const color = `#${r.color.toString(16).padStart(6, "0")}`;
        const gap = i === 0 ? "LEAD" : r.finished ? "FIN" : `-${Math.max(0, Math.round(leader.progress - r.progress))}m`;
        return `<li class="${r.isPlayer ? "me" : ""}"><span>${i + 1}</span><span class="dot" style="background:${color};color:${color}"></span><span>${r.name}</span><span class="gap">${gap}</span></li>`;
      })
      .join("");
  }

  function updateReticle(now) {
    const p = G.player;
    let target = null;
    if (G.state === "racing" && p.inventory[0] === "seeker") target = findTarget(p, 1, 170);
    if (!target) {
      el.reticle.classList.add("hidden");
      lastTarget = null;
      return;
    }
    if (target !== lastTarget) G.audio.sfx("lock");
    lastTarget = target;
    G.track.point(target.progress, target.lateral, 1.2, projected).project(G.camera);
    if (projected.z > 1) {
      el.reticle.classList.add("hidden");
      return;
    }
    el.reticle.classList.remove("hidden");
    el.reticle.style.transform = `translate(${((projected.x + 1) / 2) * window.innerWidth}px, ${((1 - projected.y) / 2) * window.innerHeight}px) translate(-50%, -50%) rotate(${now * 90}deg)`;
    el.reticle.firstElementChild.textContent = target.name;
  }

  return {
    reset() {
      inventoryKey = "";
      el.toasts.innerHTML = "";
      el.message.textContent = "";
      el.center.textContent = "";
      buildMinimap();
    },
    message(text, seconds = 2.2) {
      el.message.textContent = text;
      messageUntil = performance.now() / 1000 + seconds;
    },
    center(text) {
      el.center.textContent = text;
      el.center.classList.remove("pop");
      void el.center.offsetWidth;
      if (text) el.center.classList.add("pop");
    },
    flashDamage() {
      el.damage.style.opacity = "1";
      window.setTimeout(() => {
        el.damage.style.opacity = "0";
      }, 140);
    },
    toast(text, combo) {
      const t = document.createElement("div");
      t.className = "toast";
      t.innerHTML = `<b>${text}</b>${combo ? `<span>${combo}</span>` : ""}`;
      el.toasts.prepend(t);
      while (el.toasts.children.length > 4) el.toasts.lastElementChild.remove();
      window.setTimeout(() => t.remove(), 1600);
    },
    update(now, threat) {
      const p = G.player;
      const nowMs = now * 1000;
      el.position.textContent = String(p.position);
      const laps = G.track.def.laps;
      el.lap.textContent = `${clamp(p.lap + 1, 1, laps)} / ${laps}`;
      el.speed.textContent = String(Math.round(Math.abs(p.speed) * 3.6));
      el.gear.textContent = now < p.overdriveUntil ? "OVERDRIVE" : now < p.boostUntil ? "BOOST" : p.drift.active ? "DRIFT" : p.speed < -0.5 ? "REVERSE" : G.state === "countdown" ? "READY" : "DRIVE";
      const hp = clamp(p.health / p.maxHealth, 0, 1);
      el.healthBar.style.width = `${hp * 100}%`;
      el.healthValue.textContent = String(Math.max(0, Math.round(p.health)));
      el.raceTime.textContent = formatTime(raceTime(now)) === "--" ? "0:00.00" : formatTime(raceTime(now));
      el.lapTime.textContent = G.state === "racing" ? formatTime(now - p.lapStart) : "--";
      el.bestLap.textContent = formatTime(Math.min(...p.lapTimes, Infinity));
      el.progress.style.width = `${clamp((p.progress / totalDistance()) * 100, 0, 100)}%`;
      el.speedBar.style.width = `${clamp((Math.abs(p.speed) / 75) * 100, 0, 100)}%`;
      el.overdriveBar.style.width = `${p.overdrive * 100}%`;
      el.overdrive.classList.toggle("ready", p.overdrive >= 1);
      el.styleScore.textContent = G.style.score.toLocaleString();
      const comboActive = now < G.style.comboUntil && G.style.combo > 1;
      el.combo.textContent = comboActive ? `x${G.style.combo.toFixed(1)} COMBO` : "";
      const d = p.drift;
      el.driftMeter.classList.toggle("active", d.active);
      if (d.active) {
        const tier = driftTier(d.charge);
        el.driftMeter.dataset.tier = String(tier);
        el.driftMeter.firstElementChild.style.width = `${clamp((d.charge / 2.7) * 100, 0, 100)}%`;
      }
      el.incoming.classList.toggle("hidden", !threat);
      document.body.classList.toggle("boosting", now < p.boostUntil || now < p.overdriveUntil);
      document.body.classList.toggle("overdrive", now < p.overdriveUntil);
      if (now > messageUntil) el.message.textContent = "";
      renderInventory();
      updateStandings(nowMs);
      updateReticle(now);
      drawMinimap();
    },
  };
}
