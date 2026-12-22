import * as THREE from "three";

export const TRACK_HALF_WIDTH = 9;
export const WALL_LIMIT = 8.2;

// ---------------------------------------------------------------------------
// Track: spline baked into a lookup table for fast, stable sampling.
// ---------------------------------------------------------------------------
export class Track {
  constructor(def) {
    this.def = def;
    const curve = new THREE.CatmullRomCurve3(
      def.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true,
      "catmullrom",
      def.tension ?? 0.5,
    );
    curve.arcLengthDivisions = 3000;
    this.length = curve.getLength();
    const N = (this.N = 4096);
    this.ds = this.length / N;
    this.px = new Float32Array(N);
    this.py = new Float32Array(N);
    this.pz = new Float32Array(N);
    this.tx = new Float32Array(N);
    this.tz = new Float32Array(N);
    this.sl = new Float32Array(N);
    this.cv = new Float32Array(N);
    const p = new THREE.Vector3();
    const t = new THREE.Vector3();
    for (let i = 0; i < N; i += 1) {
      const u = i / N;
      curve.getPointAt(u, p);
      curve.getTangentAt(u, t);
      const h = Math.hypot(t.x, t.z) || 1;
      this.px[i] = p.x;
      this.py[i] = p.y;
      this.pz[i] = p.z;
      this.tx[i] = t.x / h;
      this.tz[i] = t.z / h;
      this.sl[i] = Math.atan2(t.y, h);
    }
    // Signed curvature dθ/ds (θ = atan2(tx, tz)), smoothed.
    const heading = (i) => {
      const j = ((i % N) + N) % N;
      return Math.atan2(this.tx[j], this.tz[j]);
    };
    const w = Math.max(2, Math.round(5 / this.ds));
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i += 1) {
      let d = heading(i + w) - heading(i - w);
      d = Math.atan2(Math.sin(d), Math.cos(d));
      raw[i] = d / (2 * w * this.ds);
    }
    const w2 = Math.max(2, Math.round(9 / this.ds));
    this.maxCurvature = 0;
    for (let i = 0; i < N; i += 1) {
      let sum = 0;
      for (let k = -w2; k <= w2; k += 1) sum += raw[(i + k + N) % N];
      this.cv[i] = sum / (2 * w2 + 1);
      this.maxCurvature = Math.max(this.maxCurvature, Math.abs(this.cv[i]));
    }
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < N; i += 1) {
      minY = Math.min(minY, this.py[i]);
      maxY = Math.max(maxY, this.py[i]);
    }
    this.elevation = maxY - minY;
    this.s = { x: 0, y: 0, z: 0, tx: 0, tz: 1, nx: -1, nz: 0, slope: 0, curv: 0, heading: 0 };
  }

  wrap(progress) {
    const L = this.length;
    return ((progress % L) + L) % L;
  }

  wrapDelta(delta) {
    const L = this.length;
    let d = delta % L;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  }

  sample(progress) {
    const f = this.wrap(progress) / this.ds;
    const i0 = Math.floor(f) % this.N;
    const i1 = (i0 + 1) % this.N;
    const a = f - Math.floor(f);
    const s = this.s;
    s.x = this.px[i0] + (this.px[i1] - this.px[i0]) * a;
    s.y = this.py[i0] + (this.py[i1] - this.py[i0]) * a;
    s.z = this.pz[i0] + (this.pz[i1] - this.pz[i0]) * a;
    let tx = this.tx[i0] + (this.tx[i1] - this.tx[i0]) * a;
    let tz = this.tz[i0] + (this.tz[i1] - this.tz[i0]) * a;
    const h = Math.hypot(tx, tz) || 1;
    tx /= h;
    tz /= h;
    s.tx = tx;
    s.tz = tz;
    s.nx = -tz;
    s.nz = tx;
    s.slope = this.sl[i0] + (this.sl[i1] - this.sl[i0]) * a;
    s.curv = this.cv[i0] + (this.cv[i1] - this.cv[i0]) * a;
    s.heading = Math.atan2(tx, tz);
    return s;
  }

  // Positive lateral = driver's right.
  point(progress, lateral = 0, height = 0, out = new THREE.Vector3()) {
    const s = this.sample(progress);
    return out.set(s.x + s.nx * lateral, s.y + height, s.z + s.nz * lateral);
  }

  heading(progress) {
    return this.sample(progress).heading;
  }

  curvature(progress) {
    return this.sample(progress).curv;
  }

  slope(progress) {
    return this.sample(progress).slope;
  }

  maxCurvatureAhead(progress, from = 5, to = 70, step = 8) {
    let max = 0;
    for (let d = from; d <= to; d += step) max = Math.max(max, Math.abs(this.curvature(progress + d)));
    return max;
  }
}

// ---------------------------------------------------------------------------
// Canvas textures
// ---------------------------------------------------------------------------
function canvasTexture(width, height, draw, repeat = false) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  draw(c.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return texture;
}

const hexString = (hex) => `#${hex.toString(16).padStart(6, "0")}`;

function roadTexture() {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#15182a";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i += 1) {
      const shade = 22 + Math.random() * 34;
      ctx.fillStyle = `rgba(${shade},${shade + 3},${shade + 18},${Math.random() * 0.55})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 1.6, 1.6);
    }
    for (const x of [58, 112, 144, 198]) {
      const g = ctx.createLinearGradient(x - 18, 0, x + 18, 0);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(0.5, "rgba(0,0,0,0.34)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - 18, 0, 36, 256);
    }
    for (let i = 0; i < 26; i += 1) {
      ctx.strokeStyle = `rgba(190,225,255,${0.04 + Math.random() * 0.1})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      const x = Math.random() * 256;
      ctx.moveTo(x, Math.random() * 256);
      ctx.lineTo(x + (Math.random() - 0.5) * 18, Math.random() * 256);
      ctx.stroke();
    }
  }, true);
}

function gridTexture(accent) {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = hexString(accent);
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 128, 128);
  }, true);
}

export function textTexture(lines, accent = "#00e5ff", background = "#070d2b") {
  return canvasTexture(512, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 512, 256);
    g.addColorStop(0, background);
    g.addColorStop(1, "#160b36");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 24;
    ctx.strokeRect(14, 14, 484, 228);
    ctx.shadowBlur = 18;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, index) => {
      ctx.fillStyle = index === 0 ? "#ffffff" : accent;
      ctx.font = `900 ${index === 0 ? 72 : 42}px system-ui, sans-serif`;
      ctx.fillText(line, 256, lines.length === 1 ? 128 : 82 + index * 88);
    });
  });
}

function checkerTexture() {
  return canvasTexture(256, 64, (ctx) => {
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        ctx.fillStyle = (x + y) % 2 ? "#05070f" : "#f4f8ff";
        ctx.fillRect(x * 16, y * 16, 16, 16);
      }
    }
  });
}

function buildingTexture() {
  return canvasTexture(128, 256, (ctx) => {
    ctx.fillStyle = "#0d1226";
    ctx.fillRect(0, 0, 128, 256);
    for (let y = 8; y < 248; y += 12) {
      for (let x = 7; x < 121; x += 12) {
        if (Math.random() < 0.45) continue;
        ctx.fillStyle = Math.random() < 0.72 ? "rgba(160,225,255,0.9)" : "rgba(255,209,102,0.9)";
        ctx.fillRect(x, y, 6, 6);
      }
    }
  });
}

function chevronTexture(left, accent) {
  return canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = "#07091f";
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 16;
    for (let i = 0; i < 3; i += 1) {
      const x = 40 + i * 70;
      ctx.beginPath();
      if (left) {
        ctx.moveTo(x + 40, 20);
        ctx.lineTo(x, 64);
        ctx.lineTo(x + 40, 108);
        ctx.lineTo(x + 58, 108);
        ctx.lineTo(x + 18, 64);
        ctx.lineTo(x + 58, 20);
      } else {
        ctx.moveTo(x, 20);
        ctx.lineTo(x + 40, 64);
        ctx.lineTo(x, 108);
        ctx.lineTo(x + 18, 108);
        ctx.lineTo(x + 58, 64);
        ctx.lineTo(x + 18, 20);
      }
      ctx.fill();
    }
  });
}

export function spriteTexture(icon, color) {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.font = "900 74px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(icon, 64, 70);
  });
}

// ---------------------------------------------------------------------------
// Geometry helpers that follow the track
// ---------------------------------------------------------------------------
function ribbon(track, inner, outer, material, height = 0, uvScale = 18) {
  const segments = Math.ceil(track.length / 2);
  const positions = [];
  const uvs = [];
  const indices = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i <= segments; i += 1) {
    const progress = (i / segments) * track.length;
    track.point(progress, inner, height, a);
    track.point(progress, outer, height, b);
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    uvs.push(0, progress / uvScale, 1, progress / uvScale);
    if (i < segments) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function wall(track, lateral, bottom, top, material) {
  const segments = Math.ceil(track.length / 2);
  const positions = [];
  const indices = [];
  const a = new THREE.Vector3();
  for (let i = 0; i <= segments; i += 1) {
    const progress = (i / segments) * track.length;
    track.point(progress, lateral, bottom, a);
    positions.push(a.x, a.y, a.z);
    track.point(progress, lateral, top, a);
    positions.push(a.x, a.y, a.z);
    if (i < segments) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, "YXZ");
const _v = new THREE.Vector3();
const _sc = new THREE.Vector3();

function instanced(geometry, material, items, shadows = false) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  items.forEach((item, i) => {
    _e.set(item.pitch ?? 0, item.yaw ?? 0, item.roll ?? 0, "YXZ");
    _q.setFromEuler(_e);
    if (item.quaternion) _q.copy(item.quaternion);
    _sc.set(item.sx ?? 1, item.sy ?? 1, item.sz ?? 1);
    _m.compose(item.position, _q, _sc);
    mesh.setMatrixAt(i, _m);
    if (item.color !== undefined) mesh.setColorAt(i, new THREE.Color(item.color));
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  return mesh;
}

// ---------------------------------------------------------------------------
// World builder
// ---------------------------------------------------------------------------
export function buildWorld(track) {
  const theme = track.def.theme;
  const world = new THREE.Group();
  const animated = { beacons: [], rings: [], rain: null, lamps: [], crystals: null };
  world.userData.animated = animated;

  // Sky dome.
  world.add(new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(theme.skyTop) },
        horizon: { value: new THREE.Color(theme.skyHorizon) },
        glow: { value: new THREE.Color(theme.skyGlow) },
      },
      vertexShader: "varying vec3 vWorld; void main(){ vWorld=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `varying vec3 vWorld; uniform vec3 top; uniform vec3 horizon; uniform vec3 glow;
        void main(){ float h=clamp(normalize(vWorld).y,0.0,1.0);
        vec3 color=mix(horizon,top,pow(h,0.55));
        color+=glow*pow(1.0-h,7.0)*0.36;
        gl_FragColor=vec4(color,1.0); }`,
    }),
  ));

  // Sun / moon.
  const sun = new THREE.Group();
  sun.add(new THREE.Mesh(new THREE.CircleGeometry(theme.sunSize, 48), new THREE.MeshBasicMaterial({ color: theme.sun, fog: false })));
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(theme.sunSize * 1.8, 48),
    new THREE.MeshBasicMaterial({ color: theme.sunHalo, transparent: true, opacity: 0.18, fog: false, depthWrite: false }),
  );
  halo.position.z = -1;
  sun.add(halo);
  sun.position.set(...theme.sunPosition);
  sun.lookAt(0, 40, 0);
  world.add(sun);

  // Mountains / canyon walls.
  const m = theme.mountains;
  const mountainItems = [];
  for (let i = 0; i < m.count; i += 1) {
    const angle = (i / m.count) * Math.PI * 2 + Math.random() * 0.1;
    const r = THREE.MathUtils.randFloat(m.rMin, m.rMax);
    const h = THREE.MathUtils.randFloat(m.hMin, m.hMax);
    const w = THREE.MathUtils.randFloat(55, 120);
    mountainItems.push({ position: new THREE.Vector3(Math.cos(angle) * r, h / 2 - 4, Math.sin(angle) * r), yaw: Math.random() * 3, sx: w, sy: h, sz: w });
  }
  world.add(instanced(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ color: m.color, roughness: 1, flatShading: true }), mountainItems));

  // Stars.
  const stars = [];
  for (let i = 0; i < 900; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const r = THREE.MathUtils.randFloat(400, 760);
    stars.push(Math.cos(a) * r, THREE.MathUtils.randFloat(90, 420), Math.sin(a) * r);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
  world.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xcfe6ff, size: 1.6, transparent: true, opacity: theme.rain ? 0.5 : 0.85, fog: false })));

  // Ground with a faint neon grid.
  const grid = gridTexture(theme.accents[0]);
  grid.repeat.set(160, 160);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({ color: theme.ground, map: grid, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  world.add(ground);

  // Road surface, shoulder, deck and barriers.
  world.add(ribbon(track, -TRACK_HALF_WIDTH - 2.6, TRACK_HALF_WIDTH + 2.6, new THREE.MeshStandardMaterial({ color: theme.shoulder, roughness: 0.95 }), -0.03));
  world.add(ribbon(track, -TRACK_HALF_WIDTH, TRACK_HALF_WIDTH, new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.62, metalness: 0.12 }), 0));
  const deckMaterial = new THREE.MeshStandardMaterial({ color: 0x1a2040, roughness: 0.8, side: THREE.DoubleSide });
  world.add(ribbon(track, -TRACK_HALF_WIDTH - 2.6, TRACK_HALF_WIDTH + 2.6, deckMaterial, -0.9));
  for (const side of [-1, 1]) {
    world.add(wall(track, side * (TRACK_HALF_WIDTH + 2.6), -0.9, -0.03, deckMaterial));
    const edgeColor = side < 0 ? theme.edgeLeft : theme.edgeRight;
    world.add(ribbon(track, side * 9.35, side * 8.9, new THREE.MeshBasicMaterial({ color: edgeColor, side: THREE.DoubleSide }), 0.035));
    // Solid low barrier with glowing top rail.
    world.add(wall(track, side * 10.8, -0.05, 0.85, new THREE.MeshStandardMaterial({ color: 0x141a36, metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide })));
    world.add(ribbon(track, side * 10.65, side * 10.95, new THREE.MeshBasicMaterial({ color: edgeColor, side: THREE.DoubleSide }), 0.88));
    world.add(wall(track, side * 10.78, 0.35, 0.45, new THREE.MeshBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.55, side: THREE.DoubleSide })));
  }

  // Center dashes.
  const dashItems = [];
  for (let p = 0; p < track.length; p += 14) {
    dashItems.push({ position: track.point(p, 0, 0.045), yaw: track.heading(p), pitch: -track.slope(p) });
  }
  const dashGeometry = new THREE.PlaneGeometry(0.28, 4.2).rotateX(-Math.PI / 2);
  world.add(instanced(dashGeometry, new THREE.MeshBasicMaterial({ color: 0xdce9ff, transparent: true, opacity: 0.6 }), dashItems));

  // Curbs on corners only.
  const curbItems = [];
  let curbToggle = 0;
  for (let p = 0; p < track.length; p += 3.5) {
    if (Math.abs(track.curvature(p)) < 0.007) continue;
    curbToggle += 1;
    for (const side of [-9.75, 9.75]) {
      curbItems.push({ position: track.point(p, side, 0.07), yaw: track.heading(p), pitch: -track.slope(p), color: curbToggle % 2 ? 0xff244f : 0xf4f8ff });
    }
  }
  if (curbItems.length) world.add(instanced(new THREE.BoxGeometry(0.85, 0.14, 3.3), new THREE.MeshStandardMaterial({ roughness: 0.55 }), curbItems));

  // Coarse samples for clearance checks.
  const coarse = [];
  for (let p = 0; p < track.length; p += 5) {
    const s = track.sample(p);
    coarse.push({ p, x: s.x, y: s.y, z: s.z });
  }
  const nearestTrackDistance = (x, z) => {
    let best = Infinity;
    for (const c of coarse) best = Math.min(best, Math.hypot(c.x - x, c.z - z));
    return best;
  };

  // Support pillars under elevated sections (skipping the road below).
  const pillarItems = [];
  for (let p = 0; p < track.length; p += 16) {
    const s = track.sample(p);
    if (s.y < 1.6) continue;
    for (const lateral of [-6.5, 6.5]) {
      const pos = track.point(p, lateral, 0);
      const blocked = coarse.some((c) =>
        Math.abs(track.wrapDelta(c.p - p)) > 60 && c.y < s.y - 2 && Math.hypot(c.x - pos.x, c.z - pos.z) < 13);
      if (blocked) continue;
      const height = pos.y - 0.9 + 0.12;
      pillarItems.push({ position: new THREE.Vector3(pos.x, height / 2 - 0.12, pos.z), yaw: s.heading, sx: 1.8, sy: height, sz: 1.8 });
    }
  }
  if (pillarItems.length) {
    world.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x252c52, roughness: 0.7, metalness: 0.3 }), pillarItems, true));
  }

  // Start line, grid slots and gantry with countdown lights.
  const start = track.sample(0);
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_HALF_WIDTH * 2, 3.4), new THREE.MeshBasicMaterial({ map: checkerTexture() }));
  startLine.rotation.set(-Math.PI / 2, 0, 0);
  const startHolder = new THREE.Group();
  startHolder.add(startLine);
  startHolder.position.copy(track.point(0, 0, 0.055));
  startHolder.rotation.y = start.heading;
  world.add(startHolder);

  const gridMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
  for (let slot = 0; slot < 8; slot += 1) {
    const p = -10 - Math.floor(slot / 2) * 8;
    const outline = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.72, 4), gridMaterial);
    const holder = new THREE.Group();
    outline.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    outline.scale.set(1, 1.55, 1);
    holder.add(outline);
    holder.position.copy(track.point(p, slot % 2 === 0 ? -3.6 : 3.6, 0.06));
    holder.rotation.y = track.heading(p);
    world.add(holder);
  }

  const metal = new THREE.MeshStandardMaterial({ color: 0x1b2347, metalness: 0.65, roughness: 0.3 });
  const gantry = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.BoxGeometry(24, 1.1, 1.1), metal);
  beam.position.y = 8;
  gantry.add(beam);
  for (const side of [-11.2, 11.2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 1), metal);
    post.position.set(side, 4, 0);
    post.castShadow = true;
    gantry.add(post);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 7.6, 0.18), new THREE.MeshBasicMaterial({ color: side < 0 ? theme.edgeLeft : theme.edgeRight }));
    strip.position.set(side, 3.9, -0.62);
    gantry.add(strip);
  }
  const signTexture = textTexture(["NEON SURGE", track.def.name.toUpperCase()], hexString(theme.edgeLeft));
  const sign = new THREE.Mesh(new THREE.BoxGeometry(14.5, 2.6, 0.35), [metal, metal, metal, metal, new THREE.MeshBasicMaterial({ map: signTexture }), new THREE.MeshBasicMaterial({ map: signTexture })]);
  sign.position.set(0, 8, -0.75);
  gantry.add(sign);
  for (let i = 0; i < 5; i += 1) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), new THREE.MeshBasicMaterial({ color: 0x1a1a2a }));
    lamp.position.set(-3.2 + i * 1.6, 6.3, -0.8);
    gantry.add(lamp);
    animated.lamps.push(lamp);
  }
  gantry.position.copy(track.point(0, 0, 0));
  gantry.rotation.y = start.heading;
  world.add(gantry);

  // City blocks (instanced per material).
  const isCanyon = track.def.id === "canyon";
  const textures = [buildingTexture(), buildingTexture(), buildingTexture()];
  const buildingMaterials = theme.buildings.map((color, i) =>
    new THREE.MeshStandardMaterial({
      color,
      map: textures[i % 3],
      emissive: 0xffffff,
      emissiveMap: textures[i % 3],
      emissiveIntensity: 0.55,
      roughness: 0.8,
      metalness: 0.15,
    }));
  const buildingBuckets = buildingMaterials.map(() => []);
  const trimItems = [];
  const antennaItems = [];
  const beaconItems = [];
  const crystalItems = [];
  const target = isCanyon ? 70 : 170;
  let placed = 0;
  for (let attempt = 0; attempt < 3000 && placed < target; attempt += 1) {
    const x = THREE.MathUtils.randFloat(-340, 340);
    const z = THREE.MathUtils.randFloat(-340, 340);
    const d = nearestTrackDistance(x, z);
    if (d < 34) continue;
    const w = THREE.MathUtils.randFloat(12, 30);
    const depth = THREE.MathUtils.randFloat(12, 30);
    const h = THREE.MathUtils.randFloat(16, 82) * (d > 120 ? 1.3 : 1);
    const yaw = Math.random() * Math.PI;
    buildingBuckets[placed % buildingBuckets.length].push({ position: new THREE.Vector3(x, h / 2 - 0.1, z), yaw, sx: w, sy: h, sz: depth });
    if (placed % 2 === 0) trimItems.push({ position: new THREE.Vector3(x, h + 0.08, z), yaw, sx: w + 0.35, sy: 0.32, sz: depth + 0.35, color: theme.accents[placed % theme.accents.length] });
    if (placed % 5 === 0) {
      antennaItems.push({ position: new THREE.Vector3(x, h + 4.5, z) });
      beaconItems.push({ position: new THREE.Vector3(x, h + 9.1, z) });
    }
    placed += 1;
  }
  if (isCanyon) {
    for (let attempt = 0; attempt < 2000 && crystalItems.length < 160; attempt += 1) {
      const x = THREE.MathUtils.randFloat(-300, 300);
      const z = THREE.MathUtils.randFloat(-300, 300);
      if (nearestTrackDistance(x, z) < 18) continue;
      const h = THREE.MathUtils.randFloat(3, 16);
      crystalItems.push({
        position: new THREE.Vector3(x, h / 2 - 0.5, z),
        yaw: Math.random() * 3,
        roll: THREE.MathUtils.randFloatSpread(0.5),
        sx: h * 0.22,
        sy: h,
        sz: h * 0.22,
        color: theme.accents[crystalItems.length % 3],
      });
    }
    const crystals = instanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 }), crystalItems);
    world.add(crystals);
    animated.crystals = crystals;
  }
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  buildingBuckets.forEach((items, i) => items.length && world.add(instanced(unitBox, buildingMaterials[i], items, true)));
  if (trimItems.length) world.add(instanced(unitBox, new THREE.MeshBasicMaterial({ color: 0xffffff }), trimItems));
  if (antennaItems.length) world.add(instanced(new THREE.CylinderGeometry(0.09, 0.16, 9, 6), metal, antennaItems));
  if (beaconItems.length) {
    const beacons = instanced(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff334f, transparent: true }), beaconItems);
    world.add(beacons);
    animated.beacons.push(beacons);
  }

  // Trackside light poles with arms.
  const poleItems = [];
  const lampItems = [];
  const armItems = [];
  for (let p = 20; p < track.length; p += 42) {
    const side = Math.floor(p / 42) % 2 === 0 ? -12.4 : 12.4;
    const base = track.point(p, side, 0);
    poleItems.push({ position: base.clone().setY(base.y + 3.75) });
    const lampPos = track.point(p, side * 0.78, 7.5);
    lampItems.push({ position: lampPos });
    const armStart = base.clone().setY(base.y + 7.45);
    const armEnd = lampPos.clone();
    const dir = armEnd.clone().sub(armStart);
    armItems.push({
      position: armStart.clone().lerp(armEnd, 0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()),
      sy: dir.length(),
    });
  }
  world.add(instanced(new THREE.CylinderGeometry(0.13, 0.18, 7.5, 8), metal, poleItems));
  world.add(instanced(new THREE.CylinderGeometry(0.07, 0.07, 1, 6), metal, armItems));
  world.add(instanced(new THREE.BoxGeometry(0.9, 0.18, 0.5), new THREE.MeshBasicMaterial({ color: 0xdffcff }), lampItems));
  world.add(instanced(new THREE.SphereGeometry(1.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0x9feaff, transparent: true, opacity: 0.1, depthWrite: false }), lampItems));

  // Billboards.
  const billboards = [
    ["NEON SURGE", "RACE THE CITY"],
    ["OVERDRIVE", "FILL IT. USE IT."],
    [track.def.name.toUpperCase(), "GRAND PRIX"],
    ["DRIFT", "CHARGE THE BOOST"],
    ["STORM CALL", "CHANGE LANES"],
    ["AEGIS", "STAY ALIVE"],
    ["SEEKER", "LOCKED ON"],
    ["SURGE", "NO BRAKES"],
  ];
  billboards.forEach(([title, subtitle], i) => {
    const p = 70 + i * (track.length / billboards.length);
    const side = i % 2 === 0 ? -22 : 22;
    const accent = hexString(theme.accents[i % theme.accents.length]);
    const group = new THREE.Group();
    const tex = textTexture([title, subtitle], accent);
    const board = new THREE.Mesh(new THREE.BoxGeometry(15, 7.5, 0.45), [metal, metal, metal, metal, new THREE.MeshBasicMaterial({ map: tex }), new THREE.MeshBasicMaterial({ map: tex })]);
    board.position.y = 8.4;
    group.add(board);
    for (const offset of [-5.2, 5.2]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 5.2, 8), metal);
      leg.position.set(offset, 2.6, -0.4);
      group.add(leg);
    }
    const pos = track.point(p, side, 0);
    group.position.set(pos.x, Math.max(-0.1, pos.y - 1), pos.z);
    const look = track.point(p, 0, 0);
    group.lookAt(look.x, group.position.y, look.z);
    world.add(group);
  });

  // Chevrons on the outside of corners.
  const chevronsLeft = [];
  const chevronsRight = [];
  let lastChevron = -100;
  for (let p = 0; p < track.length; p += 4) {
    const k = track.curvature(p);
    if (Math.abs(k) < 0.011 || p - lastChevron < 18) continue;
    lastChevron = p;
    const leftTurn = k > 0; // curve bends toward -normal (driver's left)
    const pos = track.point(p, leftTurn ? 12.2 : -12.2, 2.3);
    (leftTurn ? chevronsLeft : chevronsRight).push({ position: pos, yaw: track.heading(p) + Math.PI });
  }
  const chevronGeometry = new THREE.PlaneGeometry(4.4, 2.2);
  const chevronAccent = hexString(theme.accents[2]);
  if (chevronsLeft.length) world.add(instanced(chevronGeometry, new THREE.MeshBasicMaterial({ map: chevronTexture(true, chevronAccent), side: THREE.DoubleSide }), chevronsLeft));
  if (chevronsRight.length) world.add(instanced(chevronGeometry, new THREE.MeshBasicMaterial({ map: chevronTexture(false, chevronAccent), side: THREE.DoubleSide }), chevronsRight));

  // Holo rings floating over straights.
  for (let p = 160; p < track.length - 40; p += 210) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(7.2, 0.18, 10, 64),
      new THREE.MeshBasicMaterial({ color: theme.accents[(p / 210) % theme.accents.length | 0], transparent: true, opacity: 0.55 }),
    );
    ring.position.copy(track.point(p, 0, 7.4));
    ring.rotation.y = track.heading(p);
    world.add(ring);
    animated.rings.push({ mesh: ring, phase: p * 0.01, baseY: ring.position.y });
  }

  // Cones on the runoff.
  const coneItems = [];
  for (let i = 0; i < 90; i += 1) {
    const p = (i / 90) * track.length + THREE.MathUtils.randFloatSpread(8);
    const side = (i % 2 === 0 ? -1 : 1) * THREE.MathUtils.randFloat(11.4, 13);
    coneItems.push({ position: track.point(p, side, 0.45) });
  }
  world.add(instanced(new THREE.ConeGeometry(0.42, 0.95, 12), new THREE.MeshStandardMaterial({ color: 0xff6b1c, roughness: 0.6, emissive: 0x381200 }), coneItems));

  // Rain streaks that follow the camera.
  if (theme.rain) {
    const count = 1600;
    const positions = new Float32Array(count * 6);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const x = THREE.MathUtils.randFloatSpread(180);
      const y = THREE.MathUtils.randFloat(0, 90);
      const z = THREE.MathUtils.randFloatSpread(180);
      positions.set([x, y, z, x + 0.15, y + 1.4, z], i * 6);
      speeds[i] = THREE.MathUtils.randFloat(40, 70);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const rain = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.42, depthWrite: false }));
    rain.frustumCulled = false;
    world.add(rain);
    animated.rain = { mesh: rain, speeds };
  }

  return world;
}

export function animateWorld(world, now, dt, camera) {
  const a = world.userData.animated;
  for (const beacons of a.beacons) beacons.material.opacity = 0.35 + Math.max(0, Math.sin(now * 3.2)) * 0.65;
  for (const ring of a.rings) {
    ring.mesh.rotation.z += dt * 0.45;
    ring.mesh.position.y = ring.baseY + Math.sin(now * 1.3 + ring.phase) * 0.35;
    ring.mesh.material.opacity = 0.42 + Math.sin(now * 2 + ring.phase) * 0.16;
  }
  if (a.crystals) a.crystals.material.opacity = 0.65 + Math.sin(now * 1.7) * 0.2;
  if (a.rain) {
    const { mesh, speeds } = a.rain;
    mesh.position.set(camera.position.x, 0, camera.position.z);
    const pos = mesh.geometry.attributes.position.array;
    for (let i = 0; i < speeds.length; i += 1) {
      const o = i * 6;
      let y = pos[o + 1] - speeds[i] * dt;
      if (y < -2) y += 92;
      pos[o + 1] = y;
      pos[o + 4] = y + 1.4;
    }
    mesh.geometry.attributes.position.needsUpdate = true;
  }
}

export function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value && value.isTexture) value.dispose();
      material.dispose();
    }
  });
}

// ---------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------
export function makeCar(color, accent, carDef) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const model = new THREE.Group();
  body.add(model);
  const s = carDef.shape;
  model.scale.set(s.width / 2.05, (s.height / 0.52) * 0.5 + 0.5, s.length / 4.55);

  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.75, roughness: 0.22 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x090d1d, metalness: 0.45, roughness: 0.42 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x8fdcff, metalness: 0.9, roughness: 0.08, emissive: 0x12344d, emissiveIntensity: 0.7 });
  const glow = new THREE.MeshBasicMaterial({ color: accent });
  const add = (geometry, material, x, y, z, rx = 0, shadow = false) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    mesh.castShadow = shadow;
    model.add(mesh);
    return mesh;
  };

  add(new THREE.BoxGeometry(2.05, 0.52, 4.55), paint, 0, 0.58, 0, 0, true);
  add(new THREE.BoxGeometry(1.82, 0.36, 1.05), paint, 0, 0.48, 2.45, 0.08, true);
  const cabin = add(new THREE.BoxGeometry(1.52, 0.58, 1.95), glass, 0, 1.05, -0.18, 0, true);
  cabin.scale.set(s.cabin, 1, s.cabin);
  add(new THREE.BoxGeometry(0.42, 0.08, 4.62), glow, 0, 0.89, 0.05);
  add(new THREE.BoxGeometry(2.18, 0.16, 0.72), dark, 0, 0.3, 2.78);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.1, 0.2, 3.15), glow, side * 1.04, 0.34, 0);
    add(new THREE.BoxGeometry(0.34, 0.07, 0.07), dark, side * 0.92, 1.18, 0.72);
    add(new THREE.BoxGeometry(0.1, 0.24, 0.36), paint, side * 1.12, 1.2, 0.72);
  }
  for (const [x, z] of [[-1.02, 1.48], [1.02, 1.48], [-1.02, -1.48], [1.02, -1.48]]) {
    add(new THREE.BoxGeometry(0.42, 0.24, 1.18), paint, x, 0.82, z, 0, true);
  }
  add(new THREE.BoxGeometry(0.09, 0.42, 0.95), dark, 0, 1.48, -0.72, -0.16);
  add(new THREE.BoxGeometry(0.9, 0.07, 0.8), dark, 0, 0.76, 1.72);
  const spoiler = add(new THREE.BoxGeometry(2.15, 0.14, 0.55), dark, 0, 1.18, -2.28, 0, true);
  spoiler.scale.set(1, 1, s.spoiler);
  spoiler.position.y = 1.18 + (s.spoiler - 1) * 0.35;
  for (const side of [-0.72, 0.72]) {
    const support = add(new THREE.BoxGeometry(0.13, 0.62, 0.13), dark, side, 0.88, -2.28);
    support.scale.y = s.spoiler;
    support.position.y = 0.88 + (s.spoiler - 1) * 0.2;
  }
  add(new THREE.BoxGeometry(1.75, 0.34, 0.3), dark, 0, 0.34, -2.34);

  if (carDef.id === "rampart") {
    add(new THREE.BoxGeometry(2.3, 0.22, 0.22), dark, 0, 0.42, 3.05);
    add(new THREE.BoxGeometry(2.3, 0.22, 0.22), dark, 0, 0.72, 3.0);
    add(new THREE.BoxGeometry(1.3, 0.12, 0.2), glow, 0, 1.42, 0.55);
  }
  if (carDef.id === "wisp") {
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.5, 1.1), glow, side * 0.96, 1.05, -2.0);
    add(new THREE.ConeGeometry(0.5, 1.2, 4), dark, 0, 0.5, 3.1, Math.PI / 2);
  }

  // Wheels: steering pivot > spinning hub.
  const wheelGeometry = new THREE.CylinderGeometry(0.43, 0.43, 0.34, 20);
  const tyre = new THREE.MeshStandardMaterial({ color: 0x05070f, roughness: 0.9 });
  const wheels = [];
  const frontWheels = [];
  for (const [x, z] of [[-1.02, 1.48], [1.02, 1.48], [-1.02, -1.48], [1.02, -1.48]]) {
    const pivot = new THREE.Group();
    const spin = new THREE.Group();
    const t = new THREE.Mesh(wheelGeometry, tyre);
    t.rotation.z = Math.PI / 2;
    t.castShadow = true;
    spin.add(t);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.37, 12), glow);
    hub.rotation.z = Math.PI / 2;
    spin.add(hub);
    for (let k = 0; k < 3; k += 1) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.74, 0.11), glow);
      spoke.rotation.x = (k / 3) * Math.PI;
      spin.add(spoke);
    }
    pivot.add(spin);
    pivot.position.set(x, 0.43, z);
    model.add(pivot);
    wheels.push(spin);
    if (z > 0) frontWheels.push(pivot);
  }

  const brakeMaterial = new THREE.MeshBasicMaterial({ color: 0x8f1029 });
  const flames = [];
  for (const side of [-0.62, 0.62]) {
    add(new THREE.BoxGeometry(0.48, 0.16, 0.08), new THREE.MeshBasicMaterial({ color: 0xd8fbff }), side, 0.62, 2.99);
    const beam = add(
      new THREE.ConeGeometry(0.85, 4.6, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xbffcff, transparent: true, opacity: 0.025, depthWrite: false, side: THREE.DoubleSide }),
      side, 0.55, 5.15, -Math.PI / 2,
    );
    beam.renderOrder = 2;
    add(new THREE.BoxGeometry(0.55, 0.15, 0.08), brakeMaterial, side, 0.72, -2.31);
    add(new THREE.CylinderGeometry(0.13, 0.16, 0.42, 10), new THREE.MeshStandardMaterial({ color: 0x9fb4d8, metalness: 0.9, roughness: 0.25 }), side * 0.72, 0.36, -2.42, Math.PI / 2);
    const flame = add(new THREE.ConeGeometry(0.3, 1.55, 14), new THREE.MeshBasicMaterial({ color: 0x55ff7a, transparent: true, opacity: 0.85 }), side * 0.72, 0.36, -3.35, -Math.PI / 2);
    flame.visible = false;
    flames.push(flame);
  }

  const underglow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 5.6),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.05;
  root.add(underglow);

  const shield = new THREE.Group();
  shield.add(new THREE.Mesh(new THREE.IcosahedronGeometry(2.8, 1), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0.35, wireframe: true, depthWrite: false })));
  shield.add(new THREE.Mesh(new THREE.SphereGeometry(2.7, 24, 16), new THREE.MeshBasicMaterial({ color: 0x5fc8ff, transparent: true, opacity: 0.1, depthWrite: false })));
  shield.position.y = 0.85;
  shield.scale.set(0.85, 0.6, 1.15);
  shield.visible = false;
  root.add(shield);

  const overdriveAura = new THREE.Mesh(
    new THREE.SphereGeometry(2.8, 20, 12),
    new THREE.MeshBasicMaterial({ color: 0xff3df2, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  overdriveAura.position.y = 0.8;
  overdriveAura.scale.set(0.9, 0.5, 1.4);
  overdriveAura.visible = false;
  root.add(overdriveAura);

  root.userData = { body, wheels, frontWheels, shield, overdriveAura, brakeMaterial, flames, underglow, halfWidth: s.width / 2, halfLength: s.length / 2 };
  return root;
}

export function makeNameLabel(name, accent) {
  const texture = canvasTexture(256, 72, (ctx) => {
    ctx.fillStyle = "rgba(4,8,26,0.72)";
    ctx.beginPath();
    ctx.roundRect(28, 10, 200, 50, 25);
    ctx.fill();
    ctx.strokeStyle = hexString(accent);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = hexString(accent);
    ctx.beginPath();
    ctx.arc(58, 36, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 30px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name.toUpperCase(), 142, 37);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(3.4, 0.96, 1);
  sprite.position.y = 2.5;
  return sprite;
}
