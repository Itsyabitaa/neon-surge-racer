import * as THREE from "three";
import { CAR_DESIGNS, sampleKeys, bodySection, archRadius } from "./carDesigns.js";

const hexString = (hex) => `#${hex.toString(16).padStart(6, "0")}`;

// ---------------------------------------------------------------------------
// Loft: sweeps a rounded (superellipse) cross-section along the car length.
// section(u) -> { bottom, top, half } ; half is a fraction of width / 2.
// ---------------------------------------------------------------------------
function loft(design, section, u0, u1, steps, ringSegments, squareness, tumble) {
  const L = design.length;
  const halfW = design.width / 2;
  const ring = ringSegments + 1;
  const positions = [];
  const uvs = [];
  const indices = [];
  const p = 2 / squareness;
  for (let i = 0; i <= steps; i += 1) {
    const u = u0 + (u1 - u0) * (i / steps);
    const s = section(u);
    const mid = (s.bottom + s.top) / 2;
    const h = (s.top - s.bottom) / 2;
    const z = (u - 0.5) * L;
    for (let j = 0; j <= ringSegments; j += 1) {
      const v = j / ringSegments;
      const theta = -Math.PI / 2 + v * Math.PI * 2;
      const c = Math.cos(theta);
      const sn = Math.sin(theta);
      const ex = Math.sign(c) * Math.abs(c) ** p;
      const ey = Math.sign(sn) * Math.abs(sn) ** p;
      const narrow = 1 - (1 - tumble) * Math.max(0, ey) ** 1.5;
      positions.push(ex * s.half * halfW * narrow, mid + ey * h, z);
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < steps; i += 1) {
    for (let j = 0; j < ringSegments; j += 1) {
      const a = i * ring + j;
      const b = a + ring;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  // End caps.
  for (const [i, front] of [[0, false], [steps, true]]) {
    const start = i * ring;
    let cx = 0;
    let cy = 0;
    for (let j = 0; j < ringSegments; j += 1) cy += positions[(start + j) * 3 + 1];
    cy /= ringSegments;
    const center = positions.length / 3;
    positions.push(cx, cy, positions[start * 3 + 2]);
    uvs.push(front ? 1 : 0, 0.5);
    for (let j = 0; j < ringSegments; j += 1) {
      if (front) indices.push(center, start + j, start + j + 1);
      else indices.push(center, start + j + 1, start + j);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Width of the cabin glass at a given height (for seating the roof panel).
function cabinHalfAt(design, u, y) {
  const bottom = sampleKeys(design.cabin, u, 1);
  const top = sampleKeys(design.cabin, u, 2);
  const half = sampleKeys(design.cabin, u, 3);
  const h = (top - bottom) / 2;
  const ey = Math.min(0.999, Math.max(-0.999, (y - (bottom + top) / 2) / Math.max(h, 1e-3)));
  const n = 2.6;
  const ex = (1 - Math.abs(ey) ** n) ** (1 / n);
  return ex * half * (1 - 0.2 * Math.max(0, ey) ** 1.5);
}

// ---------------------------------------------------------------------------
// Livery: painted onto the body's (u = length, v = around) UVs.
// ---------------------------------------------------------------------------
function liveryTexture(design, color, accent, number) {
  const W = 1024;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const Y = (v) => (1 - v) * H; // canvas y for a v coordinate
  const base = hexString(color);
  const acc = hexString(accent);
  const perimeter = 2 * design.width * 0.92 + 2 * 0.7;
  const pxPerMetreU = W / design.length;
  const pxPerMetreV = H / perimeter;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical shading so the paint isn't flat.
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, "rgba(0,0,0,0.35)");
  shade.addColorStop(0.3, "rgba(255,255,255,0.06)");
  shade.addColorStop(0.5, "rgba(255,255,255,0.12)");
  shade.addColorStop(0.7, "rgba(255,255,255,0.06)");
  shade.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  // Carbon lower sills and underside.
  ctx.fillStyle = "#0c0e14";
  ctx.fillRect(0, Y(0.1), W, Y(0) - Y(0.1));
  ctx.fillRect(0, Y(1), W, Y(0.9) - Y(1));

  // Accent sweep along each side (two-tone race livery).
  for (const side of [0.25, 0.75]) {
    const dir = side < 0.5 ? 1 : -1;
    ctx.fillStyle = acc;
    ctx.beginPath();
    ctx.moveTo(W * 1.0, Y(side - dir * 0.05));
    ctx.lineTo(W * 0.62, Y(side - dir * 0.05));
    ctx.lineTo(W * 0.38, Y(side - dir * 0.13));
    ctx.lineTo(W * 0.0, Y(side - dir * 0.13));
    ctx.lineTo(W * 0.0, Y(side - dir * 0.1));
    ctx.lineTo(W * 0.36, Y(side - dir * 0.1));
    ctx.lineTo(W * 0.6, Y(side - dir * 0.02));
    ctx.lineTo(W * 1.0, Y(side - dir * 0.02));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(W * 0.6, Y(side - dir * 0.055) - 2, W * 0.4, 4);
  }

  // Twin stripes over the roof, hood and trunk.
  ctx.fillStyle = acc;
  ctx.fillRect(0, Y(0.535), W, Y(0.505) - Y(0.535));
  ctx.fillRect(0, Y(0.495), W, Y(0.465) - Y(0.495));
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(0, Y(0.539), W, 3);
  ctx.fillRect(0, Y(0.461) - 3, W, 3);

  // Door number roundels (mirrored correctly per side) and a brand block.
  const r = 0.27;
  for (const side of [0.25, 0.75]) {
    ctx.save();
    ctx.translate(W * 0.5, Y(side + (side < 0.5 ? 0.025 : -0.025)));
    if (side < 0.5) ctx.scale(-1, 1);
    else ctx.scale(1, -1);
    ctx.scale(pxPerMetreU, pxPerMetreV);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 0.035;
    ctx.strokeStyle = acc;
    ctx.stroke();
    ctx.fillStyle = "#0b0d16";
    ctx.font = "900 0.34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(number), 0, 0.02);
    ctx.font = "900 0.11px system-ui, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("NEON SURGE", -0.95, 0.12);
    ctx.fillStyle = acc;
    ctx.fillRect(-1.25, -0.08, 0.6, 0.06);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// ---------------------------------------------------------------------------
// Wheels
// ---------------------------------------------------------------------------
function makeWheel(design, side, materials) {
  const r = design.wheelRadius;
  const w = design.tyreWidth;
  const spin = new THREE.Group();
  const profile = [
    [r * 0.7, -w / 2],
    [r * 0.93, -w / 2],
    [r * 0.99, -w / 2 + w * 0.12],
    [r, -w / 2 + w * 0.25],
    [r, w / 2 - w * 0.25],
    [r * 0.99, w / 2 - w * 0.12],
    [r * 0.93, w / 2],
    [r * 0.7, w / 2],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const tyreGeometry = new THREE.LatheGeometry(profile, 32).rotateZ(Math.PI / 2);
  const tyre = new THREE.Mesh(tyreGeometry, materials.tyre);
  tyre.castShadow = true;
  spin.add(tyre);

  const rimGeometry = new THREE.CylinderGeometry(r * 0.71, r * 0.71, w * 0.82, 28, 1, true).rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(rimGeometry, materials.rim));
  const barrel = new THREE.Mesh(new THREE.CircleGeometry(r * 0.7, 28).rotateY(side * Math.PI / 2), materials.dark);
  barrel.position.x = side * -w * 0.1;
  spin.add(barrel);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.04, 24).rotateZ(Math.PI / 2), materials.disc);
  disc.position.x = side * -w * 0.05;
  spin.add(disc);
  const face = side * w * 0.36;
  for (let k = 0; k < 5; k += 1) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, r * 0.62, 0.075), materials.rim);
    const a = (k / 5) * Math.PI * 2;
    spoke.position.set(face, Math.cos(a) * r * 0.33, Math.sin(a) * r * 0.33);
    spoke.rotation.x = -a;
    spin.add(spoke);
  }
  const lip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, 0.018, 8, 32).rotateY(Math.PI / 2), materials.chrome);
  lip.position.x = face;
  spin.add(lip);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.12, 0.05, 12).rotateZ(Math.PI / 2), materials.accentGlow);
  cap.position.x = face + side * 0.02;
  spin.add(cap);

  const pivot = new THREE.Group();
  pivot.add(spin);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.08, r * 0.42, r * 0.28), materials.caliper);
  caliper.position.set(side * w * 0.12, r * 0.3, -r * 0.3);
  caliper.rotation.x = 0.6;
  pivot.add(caliper);
  return { pivot, spin };
}

// Airfoil cross-section for wings.
function wingGeometry(chord, thickness, span) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(chord * 0.2, thickness, chord * 0.6, thickness * 0.9, chord, thickness * 0.15);
  shape.lineTo(chord, 0);
  shape.bezierCurveTo(chord * 0.6, -thickness * 0.25, chord * 0.2, -thickness * 0.35, 0, 0);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: span, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 12 });
  geometry.translate(-chord / 2, 0, -span / 2);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

// ---------------------------------------------------------------------------
// Car
// ---------------------------------------------------------------------------
export function makeCar(color, accent, carDef, { envMap = null, number = 7 } = {}) {
  const design = CAR_DESIGNS[carDef.id] ?? CAR_DESIGNS.comet;
  const L = design.length;
  const W = design.width;
  const zOf = (u) => (u - 0.5) * L;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const env = { envMap, envMapIntensity: 1.2 };
  const materials = {
    paint: new THREE.MeshPhysicalMaterial({ map: liveryTexture(design, color, accent, number), metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, ...env }),
    roof: new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, ...env }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a121e, metalness: 0.3, roughness: 0.04, clearcoat: 1, ...env, envMapIntensity: 1.8 }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x0d0f16, metalness: 0.4, roughness: 0.45, ...env }),
    dark: new THREE.MeshStandardMaterial({ color: 0x05060a, roughness: 0.9 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.9, roughness: 0.28, ...env }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdfe6f0, metalness: 1, roughness: 0.12, ...env }),
    disc: new THREE.MeshStandardMaterial({ color: 0x6b707a, metalness: 0.8, roughness: 0.4 }),
    caliper: new THREE.MeshStandardMaterial({ color: accent, metalness: 0.3, roughness: 0.4, emissive: accent, emissiveIntensity: 0.25 }),
    accentGlow: new THREE.MeshBasicMaterial({ color: accent }),
    headlight: new THREE.MeshBasicMaterial({ color: 0xeefbff }),
  };
  const brakeMaterial = new THREE.MeshBasicMaterial({ color: 0x8f1029 });
  const add = (geometry, material, x = 0, y = 0, z = 0, parent = body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // Main body shell.
  const shell = add(loft(design, (u) => bodySection(design, u), 0, 1, 96, 40, design.squareness, design.tumble), materials.paint);
  shell.castShadow = true;
  shell.receiveShadow = true;

  // Greenhouse glass and painted roof panel.
  const c = design.cabin;
  const cabinSection = (u) => ({ bottom: sampleKeys(c, u, 1), top: sampleKeys(c, u, 2), half: sampleKeys(c, u, 3) });
  add(loft(design, cabinSection, c[0][0], c[c.length - 1][0], 40, 32, 2.6, 0.8), materials.glass).castShadow = true;
  const [r0, r1] = design.roof;
  const roofSection = (u) => {
    const top = sampleKeys(c, u, 2);
    return { bottom: top - 0.045, top: top + 0.012, half: cabinHalfAt(design, u, top - 0.03) + 0.008 };
  };
  add(loft(design, roofSection, r0, r1, 24, 24, 4, 0.95), materials.roof);

  // Wheel wells (stop you seeing through the arches) and arch lips.
  const R = archRadius(design);
  for (const wu of design.wheels) {
    const well = add(new THREE.BoxGeometry(W * 0.62, R * 1.1, R * 2), materials.dark, 0, design.wheelRadius + R * 0.35, zOf(wu));
    well.castShadow = false;
    for (const side of [-1, 1]) {
      const s = bodySection(design, wu);
      const lip = add(new THREE.TorusGeometry(R, 0.025, 6, 24, Math.PI), materials.carbon, side * (s.half * W / 2 - 0.02), design.wheelRadius, zOf(wu));
      lip.rotation.y = Math.PI / 2;
    }
  }

  // Wheels.
  const wheels = [];
  const frontWheels = [];
  for (const wu of design.wheels) {
    for (const side of [-1, 1]) {
      const { pivot, spin } = makeWheel(design, side, materials);
      const halfAt = bodySection(design, wu).half * W / 2;
      pivot.position.set(side * (halfAt - design.tyreWidth / 2 - 0.015), design.wheelRadius, zOf(wu));
      body.add(pivot);
      wheels.push(spin);
      if (wu > 0.5) frontWheels.push(pivot);
    }
  }

  // Front end: grille, splitter, headlights.
  const nose = bodySection(design, 0.975);
  add(new THREE.BoxGeometry(W * 0.5, (nose.top - nose.bottom) * 0.45, 0.06), materials.carbon, 0, nose.bottom + (nose.top - nose.bottom) * 0.32, zOf(0.985));
  const headU = 0.955;
  const head = bodySection(design, headU);
  for (const side of [-1, 1]) {
    const lamp = add(new THREE.BoxGeometry(0.42, 0.06, 0.22), materials.headlight, side * head.half * W / 2 * 0.62, head.top - 0.06, zOf(headU));
    lamp.rotation.set(-0.35, side * 0.25, 0);
    const drl = add(new THREE.BoxGeometry(0.36, 0.018, 0.05), materials.accentGlow, side * head.half * W / 2 * 0.6, head.top - 0.1, zOf(headU) + 0.1);
    drl.rotation.y = side * 0.3;
    const beam = add(
      new THREE.ConeGeometry(0.85, 4.6, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xbffcff, transparent: true, opacity: 0.022, depthWrite: false, side: THREE.DoubleSide }),
      side * 0.6, head.top - 0.1, zOf(1) + 2.3,
    );
    beam.rotation.x = -Math.PI / 2;
  }
  const extras = design.extras ?? [];
  if (extras.includes("splitter")) {
    add(new THREE.BoxGeometry(W * 0.96, 0.04, 0.42), materials.carbon, 0, nose.bottom - 0.02, zOf(0.985));
  }
  if (extras.includes("canards")) {
    for (const side of [-1, 1]) {
      for (const k of [0, 1]) {
        const canard = add(new THREE.BoxGeometry(0.22, 0.015, 0.16), materials.carbon, side * (nose.half * W / 2 - 0.02), nose.bottom + 0.08 + k * 0.09, zOf(0.965));
        canard.rotation.set(0.15, side * 0.4, side * 0.25);
      }
    }
  }
  if (extras.includes("hoodVents")) {
    const hood = bodySection(design, 0.78);
    for (const side of [-1, 1]) {
      const vent = add(new THREE.BoxGeometry(0.34, 0.02, 0.4), materials.carbon, side * 0.32, hood.top + 0.005, zOf(0.78));
      vent.rotation.x = -0.12;
    }
  }

  // Rear: taillight bar, diffuser, exhausts.
  const tail = bodySection(design, 0.02);
  add(new THREE.BoxGeometry(tail.half * W * 0.82, 0.055, 0.04), brakeMaterial, 0, tail.top - 0.1, zOf(0.008));
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.28, 0.09, 0.04), brakeMaterial, side * tail.half * W / 2 * 0.78, tail.top - 0.13, zOf(0.012));
  }
  const diffuser = add(new THREE.BoxGeometry(W * 0.7, 0.16, 0.36), materials.carbon, 0, tail.bottom + 0.02, zOf(0.03));
  diffuser.rotation.x = -0.2;
  for (let k = -2; k <= 2; k += 1) {
    add(new THREE.BoxGeometry(0.02, 0.14, 0.34), materials.carbon, k * 0.22, tail.bottom + 0.04, zOf(0.03));
  }
  const flames = [];
  for (const side of [-1, 1]) {
    const tip = add(new THREE.CylinderGeometry(0.06, 0.07, 0.22, 14, 1, true), materials.chrome, side * 0.42, tail.bottom + 0.1, zOf(0) - 0.02);
    tip.rotation.x = Math.PI / 2;
    const flame = add(new THREE.ConeGeometry(0.11, 1.0, 12), new THREE.MeshBasicMaterial({ color: 0x55ff7a, transparent: true, opacity: 0.85 }), side * 0.42, tail.bottom + 0.1, zOf(0) - 0.6);
    flame.rotation.x = -Math.PI / 2;
    flame.visible = false;
    flames.push(flame);
  }

  // Mirrors at the base of the windshield.
  const mirrorU = c[c.length - 1][0] - 0.05;
  const mirrorY = sampleKeys(c, mirrorU, 1) + 0.08;
  for (const side of [-1, 1]) {
    const x = side * (sampleKeys(c, mirrorU, 3) * W / 2 + 0.12);
    const housing = add(new THREE.SphereGeometry(0.09, 12, 8), materials.roof, x, mirrorY, zOf(mirrorU));
    housing.scale.set(1.3, 0.75, 0.9);
    add(new THREE.BoxGeometry(0.12, 0.03, 0.05), materials.carbon, x - side * 0.08, mirrorY - 0.02, zOf(mirrorU));
  }

  // Side skirts with a neon accent strip.
  const mid = bodySection(design, 0.5);
  for (const side of [-1, 1]) {
    const skirtLen = (design.wheels[1] - design.wheels[0]) * L - R * 2.1;
    add(new THREE.BoxGeometry(0.06, 0.08, skirtLen), materials.carbon, side * (mid.half * W / 2 * 0.93), mid.bottom + 0.04, zOf(0.49));
    add(new THREE.BoxGeometry(0.02, 0.02, skirtLen * 0.9), materials.accentGlow, side * (mid.half * W / 2 * 0.93 + 0.035), mid.bottom + 0.03, zOf(0.49));
  }

  // Rear wing.
  const wing = design.wing;
  if (wing) {
    const span = W * wing.span;
    const plane = add(wingGeometry(wing.chord, 0.07, span), materials.carbon, 0, wing.height, zOf(wing.u));
    plane.rotation.x = 0.12;
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.02, 0.2, wing.chord * 1.15), materials.carbon, side * span / 2, wing.height + 0.02, zOf(wing.u));
      if (wing.struts) {
        const deck = bodySection(design, wing.u + 0.04).top;
        const strut = add(new THREE.BoxGeometry(0.025, wing.height - deck + 0.02, 0.14), materials.carbon, side * span * 0.28, (wing.height + deck) / 2, zOf(wing.u + 0.03));
        strut.rotation.x = -0.15;
      }
    }
    if (!wing.struts && extras.includes("rack")) {
      // Roof spoiler on the SUV.
      plane.position.z = zOf(c[0][0] + 0.03);
    }
  }

  // Class extras.
  if (extras.includes("bullbar")) {
    const front = bodySection(design, 1);
    for (const y of [front.bottom + 0.05, front.bottom + 0.25]) {
      const bar = add(new THREE.CylinderGeometry(0.035, 0.035, W * 0.8, 10), materials.chrome, 0, y, zOf(1) + 0.12);
      bar.rotation.z = Math.PI / 2;
    }
    for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 10), materials.chrome, side * W * 0.3, front.bottom + 0.15, zOf(1) + 0.12);
  }
  if (extras.includes("roofLights")) {
    const roofTop = sampleKeys(c, 0.5, 2);
    add(new THREE.BoxGeometry(W * 0.62, 0.08, 0.14), materials.carbon, 0, roofTop + 0.07, zOf(0.58));
    for (let k = -1.5; k <= 1.5; k += 1) {
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14), materials.headlight, k * 0.26, roofTop + 0.08, zOf(0.58) + 0.08).rotation.x = Math.PI / 2;
    }
  }
  if (extras.includes("rack")) {
    const roofTop = sampleKeys(c, 0.35, 2);
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.05, L * 0.34), materials.chrome, side * W * 0.32, roofTop + 0.04, zOf(0.35));
  }
  if (extras.includes("intakes")) {
    const s = bodySection(design, 0.36);
    for (const side of [-1, 1]) {
      const intake = add(new THREE.BoxGeometry(0.05, (s.top - s.bottom) * 0.38, 0.55), materials.dark, side * (s.half * W / 2 - 0.01), s.bottom + (s.top - s.bottom) * 0.45, zOf(0.36));
      intake.rotation.y = side * -0.12;
    }
  }

  // Effects shared with the old model.
  const underglow = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.5, L * 1.2),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.05;
  root.add(underglow);

  const shield = new THREE.Group();
  shield.add(new THREE.Mesh(new THREE.IcosahedronGeometry(2.8, 1), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0.35, wireframe: true, depthWrite: false })));
  shield.add(new THREE.Mesh(new THREE.SphereGeometry(2.7, 24, 16), new THREE.MeshBasicMaterial({ color: 0x5fc8ff, transparent: true, opacity: 0.1, depthWrite: false })));
  shield.position.y = 0.8;
  shield.scale.set(W * 0.42, 0.6, L * 0.26);
  shield.visible = false;
  root.add(shield);

  const overdriveAura = new THREE.Mesh(
    new THREE.SphereGeometry(2.8, 20, 12),
    new THREE.MeshBasicMaterial({ color: 0xff3df2, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  overdriveAura.position.y = 0.8;
  overdriveAura.scale.set(W * 0.45, 0.5, L * 0.31);
  overdriveAura.visible = false;
  root.add(overdriveAura);

  root.userData = { body, wheels, frontWheels, shield, overdriveAura, brakeMaterial, flames, underglow, halfWidth: W / 2 - 0.1, halfLength: L / 2 };
  return root;
}

// Neon "studio" environment used for paint and glass reflections.
export function makeCarEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x05060f);
  const panel = (color, intensity, w, h, position, lookAt = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    mesh.position.set(...position);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };
  panel(0xffffff, 3, 14, 2, [0, 10, 0]); // overhead softbox
  panel(0xffffff, 1.5, 10, 1, [0, 7, 6]);
  panel(0x00e5ff, 2.4, 2, 6, [9, 3, 2]);
  panel(0xff2e88, 2.4, 2, 6, [-9, 3, -2]);
  panel(0xffd166, 1.4, 6, 1, [0, 2, -10]);
  panel(0x7c4dff, 1.2, 8, 3, [0, -4, 8]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x0b0d1a }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -3;
  envScene.add(ground);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return target.texture;
}
