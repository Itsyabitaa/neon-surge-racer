// Pure data + math for the car body shapes (no Three.js), shared by the 3D
// model builder and the menu silhouettes.
//
// Profiles are keyframes along the car, u = 0 (rear bumper) → 1 (nose):
//   [u, bottomY, topY, halfWidthFraction]
// Heights are metres above the ground; half width is a fraction of width / 2.

export const CAR_DESIGNS = {
  comet: {
    length: 4.5,
    width: 2.0,
    wheelRadius: 0.36,
    tyreWidth: 0.3,
    wheels: [0.18, 0.8],
    squareness: 3.2,
    tumble: 0.88,
    body: [
      [0.0, 0.4, 0.74, 0.78],
      [0.03, 0.3, 0.86, 0.93],
      [0.1, 0.25, 0.93, 0.99],
      [0.25, 0.24, 0.95, 1.0],
      [0.45, 0.24, 0.93, 1.0],
      [0.62, 0.24, 0.88, 0.99],
      [0.8, 0.25, 0.81, 0.97],
      [0.92, 0.27, 0.71, 0.92],
      [0.98, 0.31, 0.59, 0.82],
      [1.0, 0.38, 0.49, 0.66],
    ],
    cabin: [
      [0.15, 0.84, 0.88, 0.76],
      [0.24, 0.84, 1.15, 0.72],
      [0.36, 0.84, 1.27, 0.7],
      [0.48, 0.84, 1.27, 0.7],
      [0.58, 0.84, 1.12, 0.74],
      [0.68, 0.82, 0.86, 0.82],
    ],
    roof: [0.31, 0.53],
    wing: { u: 0.05, height: 1.28, span: 0.9, chord: 0.38, struts: true },
    extras: ['splitter', 'canards', 'hoodVents'],
  },
  rampart: {
    length: 4.65,
    width: 2.14,
    wheelRadius: 0.44,
    tyreWidth: 0.36,
    wheels: [0.18, 0.8],
    squareness: 5,
    tumble: 0.94,
    body: [
      [0.0, 0.52, 0.98, 0.86],
      [0.03, 0.42, 1.1, 0.97],
      [0.12, 0.4, 1.14, 1.0],
      [0.5, 0.4, 1.14, 1.0],
      [0.78, 0.4, 1.1, 1.0],
      [0.92, 0.42, 1.04, 0.97],
      [0.98, 0.46, 0.94, 0.9],
      [1.0, 0.54, 0.82, 0.8],
    ],
    cabin: [
      [0.05, 1.04, 1.1, 0.86],
      [0.1, 1.04, 1.6, 0.84],
      [0.3, 1.04, 1.68, 0.84],
      [0.55, 1.04, 1.66, 0.84],
      [0.68, 1.04, 1.3, 0.86],
      [0.76, 1.02, 1.08, 0.9],
    ],
    roof: [0.12, 0.6],
    wing: { u: 0.08, height: 1.7, span: 0.8, chord: 0.28, struts: false },
    extras: ["bullbar", "roofLights", "rack"],
  },
  wisp: {
    length: 4.45,
    width: 2.04,
    wheelRadius: 0.34,
    tyreWidth: 0.32,
    wheels: [0.17, 0.81],
    squareness: 2.8,
    tumble: 0.84,
    body: [
      [0.0, 0.36, 0.8, 0.86],
      [0.03, 0.27, 0.9, 0.96],
      [0.12, 0.2, 0.92, 1.0],
      [0.3, 0.2, 0.9, 1.0],
      [0.45, 0.2, 0.84, 0.98],
      [0.62, 0.2, 0.78, 0.96],
      [0.8, 0.21, 0.8, 0.95],
      [0.88, 0.22, 0.72, 0.9],
      [0.95, 0.23, 0.56, 0.82],
      [0.99, 0.26, 0.42, 0.7],
      [1.0, 0.3, 0.37, 0.6],
    ],
    cabin: [
      [0.27, 0.8, 0.86, 0.66],
      [0.36, 0.8, 1.06, 0.64],
      [0.47, 0.8, 1.13, 0.62],
      [0.56, 0.78, 1.07, 0.66],
      [0.7, 0.72, 0.78, 0.78],
    ],
    roof: [0.39, 0.53],
    wing: { u: 0.05, height: 1.2, span: 0.94, chord: 0.42, struts: true },
    extras: ['intakes', 'splitter'],
  },
};

// Uniform Catmull-Rom through keyframe values (column `col`).
export function sampleKeys(keys, u, col) {
  const n = keys.length;
  if (u <= keys[0][0]) return keys[0][col];
  if (u >= keys[n - 1][0]) return keys[n - 1][col];
  let i = 0;
  while (i < n - 2 && u > keys[i + 1][0]) i += 1;
  const k0 = keys[Math.max(0, i - 1)];
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k3 = keys[Math.min(n - 1, i + 2)];
  const t = (u - k1[0]) / (k2[0] - k1[0]);
  const p0 = k0[col];
  const p1 = k1[col];
  const p2 = k2[col];
  const p3 = k3[col];
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function archRadius(design) {
  return design.wheelRadius + 0.07;
}

// Body cross-section parameters at u, including wheel-arch cut-outs and
// fender flares.
export function bodySection(design, u) {
  let bottom = sampleKeys(design.body, u, 1);
  let top = sampleKeys(design.body, u, 2);
  let half = sampleKeys(design.body, u, 3);
  const R = archRadius(design);
  for (const wu of design.wheels) {
    const dz = Math.abs(u - wu) * design.length;
    if (dz < R) {
      const archY = design.wheelRadius + Math.sqrt(R * R - dz * dz);
      bottom = Math.max(bottom, archY);
    }
    if (dz < R * 1.6) half *= 1 + 0.035 * (1 - dz / (R * 1.6)); // fender flare
  }
  bottom = Math.min(bottom, top - 0.09);
  return { bottom, top, half };
}

// SVG side-profile paths (for menu cards). Returns { body, cabin, wheels }.
export function silhouette(design, width = 200, height = 80) {
  const scale = Math.min((width - 16) / design.length, (height - 8) / 1.75);
  const x0 = (width - design.length * scale) / 2;
  const ground = height - 4;
  const X = (u) => (x0 + u * design.length * scale).toFixed(1);
  const Y = (y) => (ground - y * scale).toFixed(1);
  const steps = 80;
  const top = [];
  const bottom = [];
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const s = bodySection(design, u);
    top.push(`${X(u)},${Y(s.top)}`);
    bottom.push(`${X(u)},${Y(s.bottom)}`);
  }
  const body = `M${top.join("L")}L${bottom.reverse().join("L")}Z`;
  const c = design.cabin;
  const cTop = [];
  const cBottom = [];
  for (let i = 0; i <= 40; i += 1) {
    const u = c[0][0] + (c[c.length - 1][0] - c[0][0]) * (i / 40);
    cTop.push(`${X(u)},${Y(sampleKeys(c, u, 2))}`);
    cBottom.push(`${X(u)},${Y(sampleKeys(c, u, 1))}`);
  }
  const cabin = `M${cTop.join("L")}L${cBottom.reverse().join("L")}Z`;
  const wheels = design.wheels.map((u) => ({ cx: X(u), cy: Y(design.wheelRadius), r: (design.wheelRadius * scale).toFixed(1) }));
  return { body, cabin, wheels };
}
