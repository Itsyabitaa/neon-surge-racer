import * as THREE from "three";
import { G, clamp, rand, racerWorldPosition } from "./state.js";
import { POWERUPS, POWERUP_TYPES } from "./powerups.js";
import { spriteTexture } from "./world.js";

const tmp = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Style / combo / Overdrive meter
// ---------------------------------------------------------------------------
export function addStyle(racer, base, label, now) {
  if (!racer.isPlayer) {
    racer.overdrive = Math.min(1, racer.overdrive + base / 2200);
    return;
  }
  const style = G.style;
  style.combo = now < style.comboUntil ? Math.min(5, style.combo + 0.5) : 1;
  style.comboUntil = now + 3.5;
  G.stats.bestCombo = Math.max(G.stats.bestCombo, style.combo);
  const points = Math.round(base * style.combo);
  style.score += points;
  racer.overdrive = Math.min(1, racer.overdrive + points / 1800);
  G.hud?.toast(`${label} +${points}`, style.combo > 1 ? `x${style.combo.toFixed(1)}` : "");
  if (style.combo > 1) G.audio.sfx("combo");
}

// ---------------------------------------------------------------------------
// Boosts, damage, spin
// ---------------------------------------------------------------------------
export function applyBoost(racer, now, seconds, power) {
  racer.boostPower = now < racer.boostUntil ? Math.max(racer.boostPower, power) : power;
  racer.boostUntil = Math.max(racer.boostUntil, now + seconds);
  racer.speed += power * 0.3;
}

export function isShielded(racer, now) {
  return now < racer.shieldUntil || now < racer.invulnUntil;
}

export function damageRacer(target, amount, now, attacker = null, label = "") {
  if (now < target.wreckUntil) return false;
  if (isShielded(target, now)) {
    if (now < target.shieldUntil && now >= target.invulnUntil) {
      target.shieldHits -= 1;
      if (target.shieldHits <= 0) target.shieldUntil = 0;
    }
    G.particles.burst(racerWorldPosition(target, 1, tmp), 0x9fe6ff, 26, 9, 0.4, 0.5);
    if (target.isPlayer) G.hud?.message("Aegis blocked it!");
    return false;
  }
  target.health -= amount;
  target.lastAttacker = attacker;
  G.particles.burst(racerWorldPosition(target, 1, tmp), 0xffa630, 22, 10, 0.4, 0.6);
  if (target.isPlayer) {
    G.cameraShake = Math.max(G.cameraShake, Math.min(1, amount / 30));
    G.hud?.flashDamage();
    G.audio.sfx("hit");
    if (label) G.hud?.message(label);
  }
  if (attacker?.isPlayer && attacker !== target) {
    G.stats.hits += 1;
    G.audio.sfx("hit");
  }
  if (target.health <= 0) wreck(target, now, attacker);
  return true;
}

export function wreck(target, now, attacker) {
  target.health = 0;
  target.wreckUntil = now + 2.3;
  target.spinUntil = now + 1.6;
  target.speed *= 0.15;
  target.latVel = 0;
  target.drift.active = false;
  target.drift.charge = 0;
  const pos = racerWorldPosition(target, 1, tmp);
  G.particles.burst(pos, 0xff4422, 70, 18, 0.7, 1.1, 8);
  G.particles.burst(pos, 0xffd166, 40, 12, 0.5, 0.8, 6);
  G.audio.sfx("explode");
  if (target.isPlayer) G.hud?.message("WRECKED! Respawning…", 2.3);
  if (attacker && attacker !== target) {
    if (attacker.isPlayer) {
      G.stats.wrecks += 1;
      G.hud?.message(`You wrecked ${target.name}!`);
    }
    addStyle(attacker, 400, "WRECK", now);
  }
}

export function spinRacer(racer, now, seconds) {
  if (isShielded(racer, now) || now < racer.overdriveUntil) return;
  racer.spinUntil = Math.max(racer.spinUntil, now + seconds);
  racer.slowUntil = Math.max(racer.slowUntil, now + seconds + 0.4);
  racer.drift.active = false;
  racer.drift.charge = 0;
}

export function slowRacer(racer, now, seconds) {
  if (now < racer.overdriveUntil) return;
  racer.slowUntil = Math.max(racer.slowUntil, now + seconds);
}

// ---------------------------------------------------------------------------
// Targeting helpers
// ---------------------------------------------------------------------------
export function findTarget(owner, direction = 1, maxDistance = 170) {
  let best = null;
  let bestScore = Infinity;
  for (const racer of G.racers) {
    if (racer === owner || racer.finished) continue;
    const d = (racer.progress - owner.progress) * direction;
    if (d < 4 || d > maxDistance) continue;
    const score = d + Math.abs(racer.lateral - owner.lateral) * 3;
    if (score < bestScore) {
      best = racer;
      bestScore = score;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Pickup pads
// ---------------------------------------------------------------------------
export function buildPads() {
  const group = new THREE.Group();
  G.pads = [];
  const spacing = 78;
  let index = 0;
  for (let progress = 60; progress < G.track.length - 30; progress += spacing) {
    [-5.2, 0, 5.2].forEach((lateral, lane) => {
      const mystery = lane === 1;
      const type = mystery ? "mystery" : POWERUP_TYPES[(index * 2 + lane) % POWERUP_TYPES.length];
      const hex = mystery ? 0xffffff : POWERUPS[type].hex;
      const pad = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.13, 10, 36), new THREE.MeshBasicMaterial({ color: hex }));
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.85 }));
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: spriteTexture(mystery ? "?" : POWERUPS[type].icon, mystery ? "#ffffff" : POWERUPS[type].color),
        transparent: true,
        depthWrite: false,
      }));
      sprite.scale.set(2.4, 2.4, 1);
      sprite.position.y = 0.1;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 1.15, 5.4, 18, 1, true),
        new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }),
      );
      beam.position.y = 1.1;
      const base = new THREE.Mesh(
        new THREE.CircleGeometry(1.75, 32),
        new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.3, depthWrite: false }),
      );
      base.rotation.x = -Math.PI / 2;
      base.position.y = -1.48;
      pad.add(ring, core, sprite, beam, base);
      group.add(pad);
      G.pads.push({ type, mystery, progress, lateral, group: pad, ring, core, beam, active: true, respawnAt: 0, phase: Math.random() * 6.28 });
    });
    index += 1;
  }
  return group;
}

function mysteryItem(racer) {
  const ratio = (racer.position - 1) / Math.max(1, G.racers.length - 1);
  const pool = ratio < 0.3
    ? ["aegis", "spike", "volt", "patch", "pulse"]
    : ratio < 0.7
      ? ["volt", "seeker", "pulse", "surge", "spike", "aegis"]
      : ["seeker", "storm", "surge", "seeker", "storm", "surge", "patch"];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function updatePads(now, dt, active) {
  for (const pad of G.pads) {
    if (!pad.active && now >= pad.respawnAt) {
      pad.active = true;
      pad.group.visible = true;
    }
    if (!pad.group.visible) continue;
    G.track.point(pad.progress, pad.lateral, 1.55 + Math.sin(now * 2.4 + pad.phase) * 0.22, pad.group.position);
    pad.group.rotation.y = G.track.heading(pad.progress);
    pad.ring.rotation.y += dt * 2.6;
    pad.ring.rotation.x += dt * 0.7;
    pad.core.rotation.y -= dt * 3.2;
    pad.beam.material.opacity = 0.12 + Math.sin(now * 3 + pad.phase) * 0.05;
    if (pad.mystery) {
      const hue = (now * 0.25 + pad.phase) % 1;
      pad.ring.material.color.setHSL(hue, 1, 0.6);
      pad.core.material.color.setHSL(hue, 1, 0.6);
    }
    if (!active || !pad.active) continue;
    for (const racer of G.racers) {
      if (racer.inventory.length >= (racer.isPlayer ? 3 : 2) || now < racer.wreckUntil) continue;
      if (Math.abs(G.track.wrapDelta(racer.progress - pad.progress)) < 3.4 && Math.abs(racer.lateral - pad.lateral) < 2.4) {
        const type = pad.mystery ? mysteryItem(racer) : pad.type;
        racer.inventory.push(type);
        pad.active = false;
        pad.respawnAt = now + 5;
        pad.group.visible = false;
        G.particles.burst(racerWorldPosition(racer, 1.2, tmp), POWERUPS[type].hex, 18, 7, 0.35, 0.5);
        if (racer.isPlayer) {
          G.audio.sfx("pickup");
          G.hud?.message(`${POWERUPS[type].name} collected`);
        }
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Firing
// ---------------------------------------------------------------------------
function glowOrb(hex, radius) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 10), new THREE.MeshBasicMaterial({ color: hex })));
  group.add(new THREE.Mesh(
    new THREE.SphereGeometry(radius * 2.2, 14, 10),
    new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.22, depthWrite: false }),
  ));
  G.scene.add(group);
  return group;
}

function spikeMesh() {
  const group = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: 0xffa630 }));
  group.add(core);
  const spikeGeometry = new THREE.ConeGeometry(0.13, 0.7, 6);
  const spikeMaterial = new THREE.MeshStandardMaterial({ color: 0x30343f, metalness: 0.8, roughness: 0.3 });
  for (const v of new THREE.IcosahedronGeometry(0.55, 0).attributes.position.array.reduce((acc, _, i, arr) => {
    if (i % 9 === 0) acc.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]));
    return acc;
  }, [])) {
    const spike = new THREE.Mesh(spikeGeometry, spikeMaterial);
    spike.position.copy(v.clone().multiplyScalar(1.1));
    spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
    group.add(spike);
  }
  const warn = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 1.75, 32),
    new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }),
  );
  warn.rotation.x = -Math.PI / 2;
  warn.position.y = -0.5;
  group.add(warn);
  G.scene.add(group);
  return group;
}

export function usePowerup(owner, type, direction, now) {
  const def = POWERUPS[type];
  if (owner.isPlayer) G.hud?.message(`${def.name}${direction < 0 ? " — rear" : ""}!`);
  const near = owner.isPlayer || Math.abs(owner.progress - G.player.progress) < 60;
  if (near) G.audio.sfx(type);
  const origin = racerWorldPosition(owner, 1, new THREE.Vector3());

  switch (type) {
    case "volt": {
      const shots = direction > 0 ? 3 : 1;
      for (let i = 0; i < shots; i += 1) {
        G.projectiles.push({
          type, owner, direction, target: null,
          progress: owner.progress + direction * (4 + i * 3),
          lateral: owner.lateral + (shots > 1 ? (i - 1) * 0.55 : 0),
          speed: direction > 0 ? Math.max(30, owner.speed) + 75 : 40,
          damage: direction > 0 ? 9 : 13,
          mesh: glowOrb(def.hex, 0.32),
          expiresAt: now + 2.4,
          height: 0.85,
        });
      }
      break;
    }
    case "seeker": {
      const target = findTarget(owner, direction, direction > 0 ? 170 : 70);
      G.projectiles.push({
        type, owner, direction, target,
        progress: owner.progress + direction * 4,
        lateral: owner.lateral,
        speed: direction > 0 ? Math.max(30, owner.speed) + 42 : 32,
        damage: 26,
        mesh: glowOrb(def.hex, 0.5),
        expiresAt: now + (direction > 0 ? 6 : 2.5),
        height: 1.1,
      });
      break;
    }
    case "pulse": {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.25, 8, 48),
        new THREE.MeshBasicMaterial({ color: def.hex, transparent: true, opacity: 0.9, depthWrite: false }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(origin);
      G.scene.add(ring);
      G.effects.push({ mesh: ring, start: now, duration: 0.45, kind: "pulse" });
      G.particles.ring(origin, def.hex, 60, 26, 0.5, 0.5);
      let hitCount = 0;
      for (const racer of G.racers) {
        if (racer === owner) continue;
        const ds = G.track.wrapDelta(racer.progress - owner.progress);
        const dl = racer.lateral - owner.lateral;
        if (Math.abs(ds) < 16 && Math.abs(dl) < 10) {
          const push = dl === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(dl);
          if (damageRacer(racer, 12, now, owner, `${owner.name}'s Pulse Ring!`)) {
            racer.latVel += push * 20;
            racer.speed *= 0.62;
            spinRacer(racer, now, 0.6);
            hitCount += 1;
          }
        }
      }
      if (hitCount) addStyle(owner, 80 * hitCount, hitCount > 1 ? `PULSE x${hitCount}` : "PULSE HIT", now);
      if (owner.isPlayer) G.cameraShake = Math.max(G.cameraShake, 0.3);
      break;
    }
    case "spike": {
      const landing = owner.progress + (direction > 0 ? 28 : -5);
      G.spikes.push({
        owner,
        progress: landing,
        lateral: owner.lateral,
        fromProgress: owner.progress,
        fromLateral: owner.lateral,
        landAt: now + (direction > 0 ? 0.55 : 0.05),
        launchedAt: now,
        armedAt: now + 0.6,
        expiresAt: now + 30,
        mesh: spikeMesh(),
      });
      break;
    }
    case "surge":
      if (direction > 0) {
        applyBoost(owner, now, 2.8, 15);
      } else {
        applyBoost(owner, now, 1.4, 22);
        owner.ramUntil = now + 1.4;
      }
      G.particles.burst(origin, def.hex, 30, 8, 0.4, 0.6);
      break;
    case "aegis":
      owner.shieldUntil = now + 7;
      owner.shieldHits = 2;
      G.particles.burst(origin, def.hex, 30, 8, 0.4, 0.6);
      break;
    case "patch":
      owner.health = Math.min(owner.maxHealth, owner.health + owner.maxHealth * 0.5);
      G.particles.burst(origin, 0xffffff, 30, 6, 0.4, 0.8, 8, -2);
      break;
    case "storm": {
      let targets = G.order.filter((r) => r !== owner && !r.finished && r.position < owner.position).slice(-3);
      if (!targets.length) targets = G.order.filter((r) => r !== owner && !r.finished && r.position > owner.position).slice(0, 2);
      targets.forEach((target, i) => {
        const marker = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(2.1, 2.6, 40),
          new THREE.MeshBasicMaterial({ color: def.hex, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
        );
        ring.rotation.x = -Math.PI / 2;
        const column = new THREE.Mesh(
          new THREE.CylinderGeometry(2.3, 2.3, 30, 24, 1, true),
          new THREE.MeshBasicMaterial({ color: def.hex, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }),
        );
        column.position.y = 15;
        marker.add(ring, column);
        G.scene.add(marker);
        const strikeAt = now + 1.6 + i * 0.3;
        G.storms.push({ owner, target, lateral: target.lateral, lockAt: strikeAt - 0.5, strikeAt, mesh: marker, ring, column });
      });
      break;
    }
    default:
      break;
  }
}

function lightningBolt(from, to, hex) {
  const points = [];
  const segments = 12;
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const p = from.clone().lerp(to, t);
    if (i > 0 && i < segments) {
      p.x += rand(-1.6, 1.6);
      p.z += rand(-1.6, 1.6);
    }
    points.push(p);
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: hex, transparent: true }));
  G.scene.add(line);
  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.6, from.distanceTo(to), 8, 1, true),
    new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  glow.position.copy(from).lerp(to, 0.5);
  G.scene.add(glow);
  const now = performance.now() / 1000;
  G.effects.push({ mesh: line, start: now, duration: 0.35, kind: "fade" });
  G.effects.push({ mesh: glow, start: now, duration: 0.35, kind: "fade" });
}

function removeMesh(mesh) {
  G.scene.remove(mesh);
  mesh.traverse((child) => {
    child.geometry?.dispose();
    if (child.material) {
      child.material.map?.dispose();
      child.material.dispose();
    }
  });
}

// ---------------------------------------------------------------------------
// Entity simulation
// ---------------------------------------------------------------------------
export function updateEntities(now, dt) {
  const track = G.track;

  G.projectiles = G.projectiles.filter((p) => {
    if (p.type === "seeker" && p.target && !p.target.finished) {
      const diff = p.target.lateral - p.lateral;
      p.lateral += clamp(diff, -18 * dt, 18 * dt);
      // Seekers that overshoot turn around briefly.
      const ahead = (p.target.progress - p.progress) * p.direction;
      if (ahead < -6) p.target = null;
    }
    p.progress += p.direction * p.speed * dt;
    track.point(p.progress, p.lateral, p.height + (p.type === "seeker" ? Math.sin(now * 12) * 0.08 : 0), p.mesh.position);
    G.particles.emit(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, rand(-1, 1), rand(0, 1), rand(-1, 1), POWERUPS[p.type].hex, 0.35, p.type === "seeker" ? 0.55 : 0.3, 0, 0.6);
    let consumed = now > p.expiresAt || Math.abs(p.lateral) > 10.5;
    if (!consumed) {
      for (const racer of G.racers) {
        if (racer === p.owner || now < racer.wreckUntil) continue;
        if (Math.abs(track.wrapDelta(racer.progress - p.progress)) < 3.4 && Math.abs(racer.lateral - p.lateral) < 2.2) {
          const isSeeker = p.type === "seeker";
          const hit = damageRacer(racer, p.damage, now, p.owner, `${p.owner.name}'s ${POWERUPS[p.type].name}!`);
          if (hit) {
            racer.speed *= isSeeker ? 0.3 : 0.78;
            racer.latVel += racer.lateral >= p.lateral ? 6 : -6;
            spinRacer(racer, now, isSeeker ? 1.5 : 0.3);
            addStyle(p.owner, isSeeker ? 150 : 60, isSeeker ? "SEEKER HIT" : "VOLT HIT", now);
          }
          G.particles.burst(p.mesh.position, POWERUPS[p.type].hex, 26, 10, 0.45, 0.5);
          consumed = true;
          break;
        }
      }
    }
    if (consumed) removeMesh(p.mesh);
    return !consumed;
  });

  G.spikes = G.spikes.filter((s) => {
    if (now < s.landAt) {
      const t = (now - s.launchedAt) / Math.max(0.01, s.landAt - s.launchedAt);
      const progress = s.fromProgress + (s.progress - s.fromProgress) * t;
      track.point(progress, s.lateral, 1 + Math.sin(t * Math.PI) * 5, s.mesh.position);
    } else {
      track.point(s.progress, s.lateral, 0.6, s.mesh.position);
    }
    s.mesh.rotation.y += dt * 2;
    let consumed = now > s.expiresAt;
    if (!consumed && now >= s.armedAt) {
      for (const racer of G.racers) {
        if (racer === s.owner && now < s.armedAt + 1.5) continue;
        if (now < racer.wreckUntil) continue;
        if (Math.abs(track.wrapDelta(racer.progress - s.progress)) < 3.6 && Math.abs(racer.lateral - s.lateral) < 2.3) {
          if (damageRacer(racer, 20, now, s.owner, `${s.owner.name}'s Spike Trap!`)) {
            racer.speed *= 0.35;
            spinRacer(racer, now, 1.3);
            if (racer !== s.owner) addStyle(s.owner, 100, "SPIKED", now);
          }
          G.particles.burst(s.mesh.position, 0xffa630, 34, 11, 0.45, 0.6);
          consumed = true;
          break;
        }
      }
    }
    if (consumed) removeMesh(s.mesh);
    return !consumed;
  });

  G.storms = G.storms.filter((storm) => {
    const target = storm.target;
    if (now < storm.lockAt) storm.lateral = target.lateral;
    track.point(target.progress, storm.lateral, 0.12, storm.mesh.position);
    const urgency = now > storm.lockAt ? 1 : 0.5;
    storm.ring.material.opacity = 0.5 + Math.sin(now * (urgency > 0.5 ? 40 : 14)) * 0.35;
    storm.ring.material.color.setHex(now > storm.lockAt ? 0xff3355 : POWERUPS.storm.hex);
    storm.column.material.opacity = 0.05 + urgency * 0.08;
    if (now < storm.strikeAt) return true;
    const top = storm.mesh.position.clone().setY(storm.mesh.position.y + 45);
    lightningBolt(top, storm.mesh.position.clone(), 0xbfe4ff);
    G.particles.burst(storm.mesh.position, 0x9fd8ff, 40, 12, 0.5, 0.6, 6);
    if (Math.abs(G.player.progress - target.progress) < 120) G.audio.sfx("lightning");
    if (Math.abs(target.lateral - storm.lateral) < 2.6 && now >= target.wreckUntil) {
      if (damageRacer(target, 22, now, storm.owner, `${storm.owner.name}'s Storm Call!`)) {
        target.speed *= 0.4;
        slowRacer(target, now, 1.2);
        addStyle(storm.owner, 120, "STORM STRIKE", now);
      }
    } else if (target.isPlayer) {
      addStyle(target, 120, "DODGED", now);
    }
    if (target.isPlayer) G.cameraShake = Math.max(G.cameraShake, 0.6);
    removeMesh(storm.mesh);
    return false;
  });

  G.effects = G.effects.filter((fx) => {
    const t = (now - fx.start) / fx.duration;
    if (t >= 1) {
      removeMesh(fx.mesh);
      return false;
    }
    if (fx.kind === "pulse") {
      const s = 1 + t * 14;
      fx.mesh.scale.set(s, s, 1 + t * 2);
      fx.mesh.material.opacity = 0.9 * (1 - t);
    } else {
      fx.mesh.material.opacity = 1 - t;
    }
    return true;
  });
}

export function clearEntities() {
  for (const e of [...G.projectiles, ...G.spikes, ...G.storms, ...G.effects]) removeMesh(e.mesh);
  G.projectiles = [];
  G.spikes = [];
  G.storms = [];
  G.effects = [];
}

// Is something dangerous heading for this racer?
export function threatTo(racer, now) {
  for (const p of G.projectiles) {
    if (p.owner === racer) continue;
    if (p.target === racer) return true;
    const d = (racer.progress - p.progress) * p.direction;
    if (d > 0 && d < 45 && Math.abs(racer.lateral - p.lateral) < 3) return true;
  }
  return G.storms.some((s) => s.target === racer && now < s.strikeAt);
}
