import * as THREE from "three";
import { G, clamp, lerp, rand, racerWorldPosition } from "./state.js";
import { WALL_LIMIT } from "./world.js";
import { addStyle, applyBoost, damageRacer, spinRacer, findTarget, threatTo, usePowerup } from "./combat.js";

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const DRIFT_TIERS = [
  { charge: 0.7, color: 0x4fc3ff, boost: [0.7, 7], points: 60, label: "DRIFT" },
  { charge: 1.6, color: 0xffa630, boost: [1.1, 10], points: 150, label: "BIG DRIFT" },
  { charge: 2.7, color: 0xff4fd8, boost: [1.6, 13], points: 300, label: "MEGA DRIFT" },
];

export function driftTier(charge) {
  let tier = -1;
  DRIFT_TIERS.forEach((t, i) => {
    if (charge >= t.charge) tier = i;
  });
  return tier;
}

function topSpeed(r, now) {
  let top = r.stats.topSpeed;
  if (now < r.boostUntil) top += r.boostPower;
  if (now < r.overdriveUntil) top += 18;
  if (now < r.slowUntil && now >= r.overdriveUntil) top = Math.min(top, 26);
  if (now < r.spinUntil || now < r.wreckUntil) top = 9;
  return top;
}

function respawnCheck(r, now) {
  if (r.health <= 0 && now >= r.wreckUntil) {
    r.health = r.maxHealth;
    r.invulnUntil = now + 1.6;
    r.lateral = clamp(r.lateral, -4, 4);
    r.latVel = 0;
    if (r.isPlayer) G.hud?.message("Back in the race!");
  }
}

// Shared integration: walls, curvature-aware progress.
function integrate(r, dt, now) {
  r.lateral += r.latVel * dt;
  if (Math.abs(r.lateral) > WALL_LIMIT) {
    const side = Math.sign(r.lateral);
    r.lateral = side * WALL_LIMIT;
    const impact = r.latVel * side;
    if (impact > 0) {
      if (impact > 4 && now >= r.wallCooldown) {
        r.wallCooldown = now + 0.3;
        r.speed *= 1 - Math.min(0.22, impact * 0.018);
        if (impact > 7) damageRacer(r, Math.min(12, impact * 0.6), now, null, r.isPlayer ? "Barrier hit!" : "");
        if (r.isPlayer) G.audio.sfx("scrape");
      }
      r.latVel = -impact * side * 0.25;
    }
    if (Math.abs(r.speed) > 12) {
      r.speed -= r.speed * 0.35 * dt;
      const p = G.track.point(r.progress, side * 9.2, 0.4, tmp);
      for (let i = 0; i < 2; i += 1) G.particles.emit(p.x, p.y, p.z, rand(-3, 3), rand(1, 5), rand(-3, 3), 0xffd27a, 0.35, 0.22, 14);
    }
  }
  const s = G.track.sample(r.progress);
  r.speed -= 9.8 * Math.sin(s.slope) * 0.55 * dt;
  r.progress += (r.speed * dt) / Math.max(0.6, 1 + r.lateral * s.curv);
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------
export function updatePlayer(r, dt, now, input) {
  respawnCheck(r, now);
  const disabled = now < r.spinUntil || now < r.wreckUntil;
  const st = r.stats;
  const top = topSpeed(r, now);
  const overdrive = now < r.overdriveUntil;
  const boosting = now < r.boostUntil || overdrive;

  // Longitudinal.
  if (input.throttle > 0 && !disabled) {
    const ratio = Math.max(0, r.speed) / top;
    r.speed += st.accel * input.throttle * (boosting ? 1.6 : 1) * (1 - 0.65 * ratio * ratio) * dt;
  } else if (input.brake > 0) {
    r.speed -= (r.speed > 1 ? 38 : 14) * input.brake * dt;
  } else {
    r.speed -= (r.speed * 0.2 + Math.sign(r.speed) * 1.5) * dt;
  }
  if (r.speed > top) r.speed -= (r.speed - top) * 1.6 * dt;
  r.speed = Math.max(r.speed, -14);

  // Drift state.
  const d = r.drift;
  const wantsDrift = input.drift && !disabled && r.speed > 22;
  if (!d.active && wantsDrift && Math.abs(input.steer) > 0.3) {
    d.active = true;
    d.dir = Math.sign(input.steer);
    d.charge = 0;
    d.tier = -1;
  }
  if (d.active && (!wantsDrift || r.speed < 16)) {
    const tier = driftTier(d.charge);
    if (tier >= 0 && !disabled) {
      const t = DRIFT_TIERS[tier];
      applyBoost(r, now, t.boost[0], t.boost[1]);
      addStyle(r, t.points, t.label, now);
      G.stats.drifts += 1;
      G.audio.sfx("miniBoost");
    }
    d.active = false;
    d.charge = 0;
  }
  if (d.active) {
    const steerIntoDrift = input.steer * d.dir;
    d.charge += dt * (0.7 + Math.max(0, steerIntoDrift) * 0.6);
    r.speed -= 2.5 * dt;
    const tier = driftTier(d.charge);
    if (tier > d.tier) {
      d.tier = tier;
      G.audio.sfx("driftTier");
    }
  } else if (input.drift && !disabled) {
    r.speed -= r.speed * 0.9 * dt; // plain handbrake
  }

  // Lateral: steering vs. corner force.
  r.steer = lerp(r.steer, input.steer, 1 - Math.exp(-10 * dt));
  if (!disabled) {
    const s = G.track.sample(r.progress);
    const speedFactor = clamp(Math.abs(r.speed) / 14, 0, 1);
    const grip = d.active ? 2.6 : 7.5 * st.grip;
    const steerAccel = (d.active ? 58 : 42) * speedFactor * st.grip;
    const steerValue = d.active ? clamp(r.steer + d.dir * 0.35, -1, 1) : r.steer;
    const corner = r.speed * r.speed * s.curv * (d.active ? 0.22 : 0.5);
    r.latVel += (steerValue * steerAccel * Math.sign(r.speed || 1) + corner) * dt;
    r.latVel -= r.latVel * (1 - Math.exp(-grip * dt));
    r.latVel = clamp(r.latVel, -15, 15);
  } else {
    r.latVel *= Math.exp(-3 * dt);
  }
  r.slip = lerp(r.slip, d.active ? d.dir * 0.45 : 0, 1 - Math.exp(-6 * dt));
  integrate(r, dt, now);
}

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------
function aiChooseWeapon(r, now) {
  const D = G.difficulty;
  for (let i = 0; i < r.inventory.length; i += 1) {
    const type = r.inventory[i];
    let direction = 0;
    const ahead = findTarget(r, 1, 150);
    const behind = findTarget(r, -1, 40);
    const aheadDist = ahead ? ahead.progress - r.progress : Infinity;
    switch (type) {
      case "volt":
        if (ahead && aheadDist < 55 && Math.abs(ahead.lateral - r.lateral) < 3) direction = 1;
        else if (behind && Math.abs(behind.lateral - r.lateral) < 3) direction = -1;
        break;
      case "seeker":
        if (ahead) direction = 1;
        else if (behind) direction = -1;
        break;
      case "pulse":
        if (G.racers.some((o) => o !== r && Math.abs(G.track.wrapDelta(o.progress - r.progress)) < 12 && Math.abs(o.lateral - r.lateral) < 8)) direction = 1;
        break;
      case "spike":
        if (behind) direction = -1;
        else if (ahead && aheadDist < 30) direction = 1;
        break;
      case "surge":
        if (G.track.maxCurvatureAhead(r.progress, 5, 80, 10) < 0.006) direction = 1;
        break;
      case "aegis":
        if (threatTo(r, now) || r.health < r.maxHealth * 0.4) direction = 1;
        break;
      case "patch":
        if (r.health < r.maxHealth * 0.55) direction = 1;
        break;
      case "storm":
        if (r.position > 2) direction = 1;
        break;
      default:
        break;
    }
    if (!direction && now - r.ai.heldSince > 11) direction = 1;
    if (direction && Math.random() < D.aggression) {
      r.inventory.splice(i, 1);
      r.ai.heldSince = now;
      usePowerup(r, type, direction, now);
      return;
    }
  }
}

export function updateAi(r, dt, now) {
  respawnCheck(r, now);
  const D = G.difficulty;
  const track = G.track;
  const disabled = now < r.spinUntil || now < r.wreckUntil;

  if (now >= r.ai.thinkAt) {
    r.ai.thinkAt = now + rand(0.3, 0.8);
    const k = (track.curvature(r.progress + 15) + track.curvature(r.progress + 30) + track.curvature(r.progress + 45)) / 3;
    let lane = clamp(-k * 260, -5.8, 5.8) + r.ai.laneBias;
    if (r.inventory.length < 2 && Math.random() < 0.6) {
      let best = null;
      for (const pad of G.pads) {
        if (!pad.active) continue;
        const dist = track.wrapDelta(pad.progress - r.progress);
        if (dist > 8 && dist < 90 && (!best || dist < best.dist)) best = { pad, dist };
      }
      if (best) lane = best.pad.lateral;
    }
    for (const spike of G.spikes) {
      const dist = track.wrapDelta(spike.progress - r.progress);
      if (dist > 0 && dist < 45 && Math.abs(spike.lateral - lane) < 2.8 && Math.random() < D.aggression) {
        lane = spike.lateral + (spike.lateral > 0 ? -4 : 4);
      }
    }
    const storm = G.storms.find((s) => s.target === r && now > s.lockAt - 0.3);
    if (storm && Math.random() < D.aggression * 0.75) lane = storm.lateral + (storm.lateral > 0 ? -5 : 5);
    for (const other of G.racers) {
      if (other === r) continue;
      const dist = track.wrapDelta(other.progress - r.progress);
      if (dist > 0 && dist < 16 && Math.abs(other.lateral - lane) < 2.6) {
        lane = other.lateral + (r.lateral >= other.lateral ? 3.4 : -3.4);
        break;
      }
    }
    r.ai.lane = clamp(lane, -7, 7);
  }

  const kMax = track.maxCurvatureAhead(r.progress, 5, 70, 8);
  const cornerLimit = Math.sqrt((80 * D.corner) / Math.max(kMax, 1e-4));
  const rubber = r.isPlayer ? 0 : clamp((G.player.progress - r.progress) * 0.01, -D.rubber, D.rubber);
  let target = Math.min(D.baseSpeed + (r.stats.topSpeed - 55) + r.ai.pace + rubber, cornerLimit);
  if (now < r.boostUntil) target += r.boostPower;
  if (now < r.overdriveUntil) target += 18;
  target = Math.min(target, topSpeed(r, now));
  const accel = r.speed < target ? r.stats.accel * 0.85 : 30;
  r.speed += clamp(target - r.speed, -accel * dt, accel * dt);

  if (!disabled) {
    const desired = clamp((r.ai.lane - r.lateral) * 2.4, -7, 7);
    r.latVel = lerp(r.latVel, desired, 1 - Math.exp(-4 * dt));
  } else {
    r.latVel *= Math.exp(-3 * dt);
  }
  r.steer = clamp(r.latVel / 7, -1, 1);
  r.slip = lerp(r.slip, 0, 1 - Math.exp(-6 * dt));
  integrate(r, dt, now);

  if (G.state === "racing" && !r.isPlayer) {
    if (now >= r.ai.useAt && r.inventory.length) {
      r.ai.useAt = now + rand(0.5, 1.3) * D.reaction;
      aiChooseWeapon(r, now);
    }
    if (r.overdrive >= 1 && Math.random() < 0.01) activateOverdrive(r, now);
  }
}

export function activateOverdrive(r, now) {
  if (r.overdrive < 1 || now < r.overdriveUntil || now < r.wreckUntil) return false;
  r.overdrive = 0;
  r.overdriveUntil = now + 4.5;
  r.spinUntil = 0;
  r.slowUntil = 0;
  r.speed += 8;
  G.particles.burst(racerWorldPosition(r, 1, tmp), 0xff3df2, 60, 14, 0.5, 0.8);
  if (r.isPlayer) {
    G.audio.sfx("overdrive");
    G.hud?.message("OVERDRIVE!", 2);
    G.cameraShake = Math.max(G.cameraShake, 0.4);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Car-to-car contact
// ---------------------------------------------------------------------------
export function updateCollisions(now) {
  const racers = G.racers;
  for (let i = 0; i < racers.length; i += 1) {
    for (let j = i + 1; j < racers.length; j += 1) {
      const a = racers[i];
      const b = racers[j];
      if (now < a.wreckUntil || now < b.wreckUntil) continue;
      const ds = G.track.wrapDelta(b.progress - a.progress);
      const dl = b.lateral - a.lateral;
      if (Math.abs(ds) > 4.4 || Math.abs(dl) > 2.15) continue;
      const total = a.stats.mass + b.stats.mass;
      const overlap = 2.15 - Math.abs(dl);
      const dir = dl === 0 ? 1 : Math.sign(dl);
      a.lateral -= dir * overlap * (b.stats.mass / total);
      b.lateral += dir * overlap * (a.stats.mass / total);
      const relLat = (b.latVel - a.latVel) * dir;
      if (relLat < 0) {
        a.latVel += dir * relLat * (b.stats.mass / total);
        b.latVel -= dir * relLat * (a.stats.mass / total);
      }
      if (Math.abs(dl) < 1.6) {
        const avg = (a.speed * a.stats.mass + b.speed * b.stats.mass) / total;
        a.speed = lerp(a.speed, avg, 0.3);
        b.speed = lerp(b.speed, avg, 0.3);
      }
      if (now < a.contactCooldown || now < b.contactCooldown) continue;
      const impact = Math.abs(a.speed - b.speed) + Math.abs(relLat);
      if (impact < 5) continue;
      a.contactCooldown = now + 0.7;
      b.contactCooldown = now + 0.7;
      if (a.isPlayer || b.isPlayer) G.audio.sfx("bump");
      G.particles.burst(racerWorldPosition(a, 0.6, tmp).lerp(racerWorldPosition(b, 0.6, tmp2), 0.5), 0xffd27a, 14, 8, 0.25, 0.4);
      for (const [attacker, victim] of [[a, b], [b, a]]) {
        const ramming = now < attacker.ramUntil || now < attacker.overdriveUntil;
        if (ramming) {
          if (damageRacer(victim, 18, now, attacker, `Rammed by ${attacker.name}!`)) {
            victim.latVel += (victim === b ? dir : -dir) * 14;
            spinRacer(victim, now, 0.9);
            addStyle(attacker, 90, "RAM", now);
          }
        } else if (impact > 9) {
          damageRacer(victim, Math.min(8, impact * 0.4) / victim.stats.mass, now, null, victim.isPlayer ? `Contact with ${attacker.name}` : "");
        }
      }
    }
  }
}

// Close passes / overtakes for the player.
export function updatePasses(now) {
  const p = G.player;
  for (const r of G.racers) {
    if (r === p) continue;
    const rel = Math.sign(p.progress - r.progress);
    if (r.relSign === -1 && rel === 1 && now > r.passCooldown && G.state === "racing") {
      r.passCooldown = now + 3;
      if (Math.abs(p.lateral - r.lateral) < 3.3) {
        G.stats.closePasses += 1;
        addStyle(p, 75, "CLOSE PASS", now);
      } else {
        addStyle(p, 30, "OVERTAKE", now);
      }
    }
    r.relSign = rel;
  }
}

// ---------------------------------------------------------------------------
// Visual update for car meshes
// ---------------------------------------------------------------------------
export function updateCarMeshes(now, dt, brakeHeld) {
  const track = G.track;
  for (const r of G.racers) {
    const ud = r.mesh.userData;
    const s = track.sample(r.progress);
    const heading = s.heading;
    const slope = s.slope;
    track.point(r.progress, r.lateral, 0, r.mesh.position);
    let yaw = heading + r.slip + r.steer * 0.1 + clamp(r.latVel * 0.012, -0.12, 0.12);
    if (now < r.spinUntil) yaw += (r.spinUntil - now) * 8;
    r.mesh.rotation.set(-slope, yaw, 0, "YXZ");
    ud.body.rotation.z = clamp(-r.latVel * 0.012, -0.08, 0.08);
    ud.body.position.y = Math.sin(now * 18 + r.index) * 0.015 * Math.min(1, Math.abs(r.speed) / 20);
    for (const wheel of ud.wheels) wheel.rotation.x += (r.speed * dt) / 0.43;
    for (const pivot of ud.frontWheels) pivot.rotation.y = r.steer * 0.35;

    const boosting = now < r.boostUntil || now < r.overdriveUntil;
    const od = now < r.overdriveUntil;
    for (const flame of ud.flames) {
      flame.visible = boosting;
      if (boosting) {
        flame.scale.set(1, 0.8 + Math.random() * 0.6, 1);
        flame.material.color.setHex(od ? 0xff3df2 : now < r.ramUntil ? 0xff5533 : 0x55ff7a);
      }
    }
    ud.brakeMaterial.color.setHex(r.isPlayer && brakeHeld ? 0xff244f : 0x8f1029);
    ud.underglow.material.opacity = boosting ? 0.42 : 0.22;
    ud.shield.visible = now < r.shieldUntil || (now < r.invulnUntil && Math.floor(now * 10) % 2 === 0);
    ud.shield.rotation.y += dt * 2;
    ud.overdriveAura.visible = od;
    if (od) ud.overdriveAura.material.opacity = 0.12 + Math.sin(now * 20) * 0.05;
    r.mesh.visible = !(now < r.wreckUntil && Math.floor(now * 12) % 2 === 0);
    if (ud.label) {
      const dist = r.mesh.position.distanceTo(G.camera.position);
      ud.label.visible = dist > 16 && dist < 140;
      ud.label.material.opacity = clamp((dist - 16) / 12, 0, 1);
    }

    // Trails, smoke and drift sparks.
    if (boosting && Math.random() < 0.8) {
      tmp.set(0, 0.4, -2.8);
      r.mesh.localToWorld(tmp);
      G.particles.emit(tmp.x, tmp.y, tmp.z, rand(-1, 1), rand(0, 1.5), rand(-1, 1), od ? 0xff3df2 : 0x55ff7a, 0.4, 0.45, 0, 1);
    }
    if (now < r.wreckUntil && Math.random() < 0.6) {
      tmp.set(0, 1, 0);
      r.mesh.localToWorld(tmp);
      G.particles.emit(tmp.x, tmp.y, tmp.z, rand(-1, 1), rand(2, 5), rand(-1, 1), 0x553322, 1, 0.9, -1, 2);
    }
    if (r.drift.active) {
      const tier = driftTier(r.drift.charge);
      const color = tier >= 0 ? DRIFT_TIERS[tier].color : 0xc8d3f5;
      for (const side of [-1, 1]) {
        tmp.set(side * ud.halfWidth, 0.2, -ud.halfLength * 0.65);
        r.mesh.localToWorld(tmp);
        G.particles.emit(tmp.x, tmp.y, tmp.z, rand(-3, 3), rand(1, 4), rand(-3, 3), color, 0.3, tier >= 0 ? 0.3 : 0.18, 12);
      }
    }
    if (r.health < r.maxHealth * 0.3 && Math.random() < 0.3) {
      tmp.set(0, 0.9, 1.6);
      r.mesh.localToWorld(tmp);
      G.particles.emit(tmp.x, tmp.y, tmp.z, rand(-0.5, 0.5), rand(1, 3), rand(-0.5, 0.5), 0x444455, 0.8, 0.6, -1, 2);
    }
  }
}
