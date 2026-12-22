import * as THREE from "three";

const canvas = document.querySelector("#gameCanvas");
const hud = document.querySelector("#hud");
const menu = document.querySelector("#menu");
const finishPanel = document.querySelector("#finish");
const startButton = document.querySelector("#startButton");
const restartButton = document.querySelector("#restartButton");
const positionElement = document.querySelector("#position");
const lapElement = document.querySelector("#lap");
const speedElement = document.querySelector("#speed");
const gearElement = document.querySelector("#gear");
const healthBar = document.querySelector("#healthBar");
const powerupsElement = document.querySelector("#powerups");
const raceMessage = document.querySelector("#raceMessage");
const centerMessage = document.querySelector("#centerMessage");
const damageFlash = document.querySelector("#damageFlash");
const minimap = document.querySelector("#minimap");
const raceTimeElement = document.querySelector("#raceTime");
const raceProgressElement = document.querySelector("#raceProgress");
const standingsElement = document.querySelector("#standings");
const speedBarElement = document.querySelector("#speedBar");
const healthValueElement = document.querySelector("#healthValue");
const minimapContext = minimap.getContext("2d");

const TRACK_HALF_WIDTH = 9;
const LAPS = 3;
const RACER_COUNT = 8;

const POWERUPS = {
  bolt: { name: "Bolt", icon: "⚡", color: "#ff7ac8", hex: 0xff7ac8 },
  shunt: { name: "Shunt", icon: "◎", color: "#ff334f", hex: 0xff334f },
  barge: { name: "Barge", icon: "◉", color: "#b26bff", hex: 0xb26bff },
  mine: { name: "Mine", icon: "✹", color: "#ff9f1c", hex: 0xff9f1c },
  nitro: { name: "Nitro", icon: "➤", color: "#55ff7a", hex: 0x55ff7a },
  shield: { name: "Shield", icon: "⬡", color: "#d7e3ff", hex: 0xd7e3ff },
  repair: { name: "Repair", icon: "+", color: "#ffffff", hex: 0xffffff },
  shock: { name: "Shock", icon: "ϟ", color: "#38b6ff", hex: 0x38b6ff },
};
const POWERUP_TYPES = Object.keys(POWERUPS);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07091f);
scene.fog = new THREE.FogExp2(0x0a0d2b, 0.0038);

const camera = new THREE.PerspectiveCamera(
  64,
  window.innerWidth / window.innerHeight,
  0.1,
  900,
);
camera.position.set(0, 8, -28);

scene.add(new THREE.HemisphereLight(0x8fb7ff, 0x17102e, 1.65));

const moonLight = new THREE.DirectionalLight(0xbdd7ff, 2.1);
moonLight.position.set(-90, 150, -70);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
moonLight.shadow.camera.left = -240;
moonLight.shadow.camera.right = 240;
moonLight.shadow.camera.top = 240;
moonLight.shadow.camera.bottom = -240;
scene.add(moonLight);

const trackCurve = new THREE.CatmullRomCurve3(
  [
    [0, -190],
    [92, -178],
    [154, -116],
    [136, -38],
    [184, 34],
    [144, 108],
    [62, 140],
    [-12, 108],
    [-72, 150],
    [-148, 108],
    [-170, 20],
    [-122, -48],
    [-158, -124],
    [-82, -164],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
  true,
  "catmullrom",
  0.42,
);
const TRACK_LENGTH = trackCurve.getLength();
const TRACK_SAMPLES = Array.from({ length: 720 }, (_, index) =>
  trackCurve.getPointAt(index / 720),
);

function wrapDistance(distance) {
  let wrapped = distance % TRACK_LENGTH;
  if (wrapped > TRACK_LENGTH / 2) wrapped -= TRACK_LENGTH;
  if (wrapped < -TRACK_LENGTH / 2) wrapped += TRACK_LENGTH;
  return wrapped;
}

function frameAt(progress, lateral = 0, height = 0) {
  const wrapped = ((progress % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  const u = wrapped / TRACK_LENGTH;
  const point = trackCurve.getPointAt(u);
  const tangent = trackCurve.getTangentAt(u);
  tangent.y = 0;
  tangent.normalize();
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
  const position = point
    .clone()
    .addScaledVector(normal, lateral)
    .add(new THREE.Vector3(0, height, 0));
  return { point, tangent, normal, position };
}

function headingAt(progress) {
  const { tangent } = frameAt(progress);
  return Math.atan2(tangent.x, tangent.z);
}

function makeRibbon(inner, outer, material, height = 0) {
  const segments = 720;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i += 1) {
    const progress = (i / segments) * TRACK_LENGTH;
    const left = frameAt(progress, inner, height).position;
    const right = frameAt(progress, outer, height).position;
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    uvs.push(0, progress / 18, 1, progress / 18);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function makeRoadTexture() {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 256;
  textureCanvas.height = 256;
  const ctx = textureCanvas.getContext("2d");
  ctx.fillStyle = "#171a2e";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i += 1) {
    const shade = 22 + Math.random() * 34;
    ctx.fillStyle = `rgba(${shade},${shade + 3},${shade + 18},${Math.random() * 0.55})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 1.6, 1.6);
  }
  ctx.fillStyle = "rgba(255,255,255,0.055)";
  ctx.fillRect(0, 0, 3, 256);
  ctx.fillRect(253, 0, 3, 256);
  // Wet-asphalt sheen, tyre wear and hairline cracks.
  for (const x of [58, 112, 144, 198]) {
    const gradient = ctx.createLinearGradient(x - 18, 0, x + 18, 0);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(0.5, "rgba(0,0,0,0.34)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - 18, 0, 36, 256);
  }
  for (let i = 0; i < 26; i += 1) {
    ctx.strokeStyle = `rgba(190,225,255,${0.05 + Math.random() * 0.12})`;
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    const x = Math.random() * 256;
    ctx.moveTo(x, Math.random() * 256);
    ctx.lineTo(x + THREE.MathUtils.randFloatSpread(18), Math.random() * 256);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(0,0,0,0.42)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 9; i += 1) {
    let x = Math.random() * 256;
    let y = Math.random() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 5; step += 1) {
      x += THREE.MathUtils.randFloatSpread(26);
      y += Math.random() * 28;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const animatedDetails = { beacons: [], rings: [], rain: null, rainSpeeds: null };

function makeTextTexture(lines, accent = "#00e5ff", background = "#070d2b") {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 512;
  textureCanvas.height = 256;
  const ctx = textureCanvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 512, 256);
  gradient.addColorStop(0, background);
  gradient.addColorStop(1, "#160b36");
  ctx.fillStyle = gradient;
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
    ctx.font = `950 ${index === 0 ? 72 : 42}px system-ui, sans-serif`;
    ctx.fillText(line, 256, lines.length === 1 ? 128 : 82 + index * 88);
  });
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeCheckerTexture() {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 256;
  textureCanvas.height = 64;
  const ctx = textureCanvas.getContext("2d");
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      ctx.fillStyle = (x + y) % 2 ? "#05070f" : "#f4f8ff";
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function poleMaterialForCity() {
  return new THREE.MeshStandardMaterial({ color: 0x2a335e, metalness: 0.7, roughness: 0.35 });
}

function buildEnvironment() {
  // Gradient night sky dome.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(760, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x03051a) },
        horizon: { value: new THREE.Color(0x2b1152) },
        glow: { value: new THREE.Color(0xff2e88) },
      },
      vertexShader: `varying vec3 vWorld; void main(){ vWorld=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vWorld; uniform vec3 top; uniform vec3 horizon; uniform vec3 glow;
        void main(){ float h=clamp(normalize(vWorld).y,0.0,1.0);
        vec3 color=mix(horizon,top,pow(h,0.58));
        color+=glow*pow(1.0-h,7.0)*0.34;
        gl_FragColor=vec4(color,1.0); }`,
    }),
  );
  scene.add(sky);

  // Moon with halo.
  const moon = new THREE.Group();
  moon.add(new THREE.Mesh(
    new THREE.CircleGeometry(34, 40),
    new THREE.MeshBasicMaterial({ color: 0xeaf6ff, fog: false }),
  ));
  const moonHalo = new THREE.Mesh(
    new THREE.CircleGeometry(58, 40),
    new THREE.MeshBasicMaterial({ color: 0x7cc7ff, transparent: true, opacity: 0.16, fog: false }),
  );
  moonHalo.position.z = -1;
  moon.add(moonHalo);
  moon.position.set(-430, 330, -560);
  moon.lookAt(0, 40, 0);
  scene.add(moon);

  // Distant mountain silhouettes.
  const mountainMaterial = new THREE.MeshStandardMaterial({ color: 0x101735, roughness: 1 });
  for (let i = 0; i < 34; i += 1) {
    const angle = (i / 34) * Math.PI * 2;
    const radius = THREE.MathUtils.randFloat(430, 560);
    const height = THREE.MathUtils.randFloat(55, 150);
    const mountain = new THREE.Mesh(
      new THREE.ConeGeometry(THREE.MathUtils.randFloat(55, 115), height, 5),
      mountainMaterial,
    );
    mountain.position.set(Math.cos(angle) * radius, height / 2 - 4, Math.sin(angle) * radius);
    mountain.rotation.y = Math.random() * Math.PI;
    scene.add(mountain);
  }

  // Light rain that catches the neon.
  const rainCount = 1100;
  const rainPositions = new Float32Array(rainCount * 3);
  animatedDetails.rainSpeeds = new Float32Array(rainCount);
  for (let i = 0; i < rainCount; i += 1) {
    rainPositions[i * 3] = THREE.MathUtils.randFloatSpread(560);
    rainPositions[i * 3 + 1] = THREE.MathUtils.randFloat(0, 130);
    rainPositions[i * 3 + 2] = THREE.MathUtils.randFloatSpread(560);
    animatedDetails.rainSpeeds[i] = THREE.MathUtils.randFloat(38, 68);
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  animatedDetails.rain = new THREE.Points(
    rainGeometry,
    new THREE.PointsMaterial({
      color: 0xa9dcff,
      size: 0.85,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  scene.add(animatedDetails.rain);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(760, 760),
    new THREE.MeshStandardMaterial({ color: 0x0a1024, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);

  scene.add(
    makeRibbon(
      -TRACK_HALF_WIDTH - 2.4,
      TRACK_HALF_WIDTH + 2.4,
      new THREE.MeshStandardMaterial({ color: 0x11162e, roughness: 0.95 }),
      -0.025,
    ),
  );
  scene.add(
    makeRibbon(
      -TRACK_HALF_WIDTH,
      TRACK_HALF_WIDTH,
      new THREE.MeshStandardMaterial({
        map: makeRoadTexture(),
        roughness: 0.72,
        metalness: 0.08,
      }),
      0,
    ),
  );

  const edgeMaterials = [0x00e5ff, 0xff2e88].map(
    (color) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
      }),
  );
  scene.add(makeRibbon(-9.35, -8.9, edgeMaterials[0], 0.035));
  scene.add(makeRibbon(8.9, 9.35, edgeMaterials[1], 0.035));

  // Center dashes.
  const dashGeometry = new THREE.PlaneGeometry(0.28, 4.2);
  const dashMaterial = new THREE.MeshBasicMaterial({
    color: 0xdce9ff,
    transparent: true,
    opacity: 0.58,
  });
  const dashCount = Math.floor(TRACK_LENGTH / 14);
  const dashes = new THREE.InstancedMesh(dashGeometry, dashMaterial, dashCount);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  for (let i = 0; i < dashCount; i += 1) {
    const progress = i * 14;
    const { position } = frameAt(progress, 0, 0.045);
    euler.set(-Math.PI / 2, 0, -headingAt(progress));
    quaternion.setFromEuler(euler);
    matrix.compose(position, quaternion, new THREE.Vector3(1, 1, 1));
    dashes.setMatrixAt(i, matrix);
  }
  scene.add(dashes);

  // Alternating red/white curbs on both edges.
  const curbSpacing = 7;
  const curbCount = Math.floor(TRACK_LENGTH / curbSpacing) * 2;
  const curbs = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.85, 0.14, curbSpacing * 0.94),
    new THREE.MeshStandardMaterial({ roughness: 0.55 }),
    curbCount,
  );
  {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const red = new THREE.Color(0xff244f);
    const white = new THREE.Color(0xf4f8ff);
    let instance = 0;
    for (let progress = 0; progress < TRACK_LENGTH; progress += curbSpacing) {
      for (const side of [-9.75, 9.75]) {
        const { position } = frameAt(progress, side, 0.07);
        euler.set(0, headingAt(progress), 0);
        quaternion.setFromEuler(euler);
        matrix.compose(position, quaternion, new THREE.Vector3(1, 1, 1));
        curbs.setMatrixAt(instance, matrix);
        curbs.setColorAt(instance, Math.floor(progress / curbSpacing) % 2 ? red : white);
        instance += 1;
      }
    }
    curbs.count = instance;
    curbs.instanceMatrix.needsUpdate = true;
    if (curbs.instanceColor) curbs.instanceColor.needsUpdate = true;
  }
  scene.add(curbs);

  // Glowing guard rails floating on slim posts.
  scene.add(makeRibbon(-10.85, -10.62, new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.75 }), 0.82));
  scene.add(makeRibbon(10.62, 10.85, new THREE.MeshBasicMaterial({ color: 0xff2e88, transparent: true, opacity: 0.75 }), 0.82));
  scene.add(makeRibbon(-10.85, -10.62, new THREE.MeshBasicMaterial({ color: 0xbffcff, transparent: true, opacity: 0.4 }), 0.42));
  scene.add(makeRibbon(10.62, 10.85, new THREE.MeshBasicMaterial({ color: 0xffc2dc, transparent: true, opacity: 0.4 }), 0.42));

  // Checkered start line and painted grid slots.
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_HALF_WIDTH * 2, 3.4),
    new THREE.MeshBasicMaterial({ map: makeCheckerTexture() }),
  );
  startLine.rotation.order = "YXZ";
  startLine.rotation.y = headingAt(0);
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.copy(frameAt(0, 0, 0.055).position);
  scene.add(startLine);

  const gridMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
  for (let slot = 0; slot < 8; slot += 1) {
    const progress = -12 - Math.floor(slot / 2) * 8;
    const lateral = slot % 2 === 0 ? -3.4 : 3.4;
    const outline = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.72, 4), gridMaterial);
    outline.rotation.order = "YXZ";
    outline.rotation.y = headingAt(progress) + Math.PI / 4;
    outline.rotation.x = -Math.PI / 2;
    outline.scale.set(1, 1.55, 1);
    outline.position.copy(frameAt(progress, lateral, 0.06).position);
    scene.add(outline);
  }

  // Start gantry.
  const gantry = new THREE.Group();
  const gantryMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b2347,
    metalness: 0.65,
    roughness: 0.3,
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(23, 1.1, 1.1), gantryMaterial);
  beam.position.y = 8;
  gantry.add(beam);
  for (const side of [-10.6, 10.6]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(1, 8, 1),
      gantryMaterial,
    );
    post.position.set(side, 4, 0);
    gantry.add(post);
  }
  const signTexture = makeTextTexture(["NEON SURGE", "MIDNIGHT HARBOR GP"], "#00e5ff");
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(14.5, 2.6, 0.35),
    [
      gantryMaterial, gantryMaterial, gantryMaterial, gantryMaterial,
      new THREE.MeshBasicMaterial({ map: signTexture }),
      new THREE.MeshBasicMaterial({ map: signTexture }),
    ],
  );
  sign.position.set(0, 8, -0.75);
  gantry.add(sign);
  for (let i = 0; i < 5; i += 1) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 14, 10),
      new THREE.MeshBasicMaterial({ color: i < 3 ? 0xff334f : 0x55ff7a }),
    );
    lamp.position.set(-3.2 + i * 1.6, 6.35, -0.8);
    gantry.add(lamp);
    animatedDetails.beacons.push({ mesh: lamp, phase: i * 0.7, baseScale: 1 });
  }
  for (const side of [-10.6, 10.6]) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 7.6, 0.18),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0x00e5ff : 0xff2e88 }),
    );
    strip.position.set(side, 3.9, -0.62);
    gantry.add(strip);
  }
  const startFrame = frameAt(0);
  gantry.position.copy(startFrame.position);
  gantry.rotation.y = headingAt(0);
  scene.add(gantry);

  // City blocks kept clear of the circuit.
  const buildingTextures = [makeBuildingTexture(), makeBuildingTexture(), makeBuildingTexture()];
  const buildingMaterials = [0x27305e, 0x1c2449, 0x33244f, 0x17324a, 0x243b63, 0x3a2145].map(
    (color, index) =>
      new THREE.MeshStandardMaterial({
        color,
        map: buildingTextures[index % buildingTextures.length],
        emissive: 0x16224a,
        emissiveMap: buildingTextures[index % buildingTextures.length],
        emissiveIntensity: 0.95,
        roughness: 0.82,
        metalness: 0.12,
      }),
  );
  const rooftopColors = [0x00e5ff, 0xff2e88, 0xffd166, 0x7cffb2, 0xb26bff];
  const buildingGeometry = new THREE.BoxGeometry(1, 1, 1);
  let placed = 0;
  let attempts = 0;
  while (placed < 150 && attempts < 2400) {
    attempts += 1;
    const x = THREE.MathUtils.randFloat(-300, 300);
    const z = THREE.MathUtils.randFloat(-300, 300);
    const nearest = Math.min(
      ...TRACK_SAMPLES.filter((_, i) => i % 6 === 0).map((point) =>
        Math.hypot(point.x - x, point.z - z),
      ),
    );
    if (nearest < 34) continue;
    const width = THREE.MathUtils.randFloat(12, 30);
    const depth = THREE.MathUtils.randFloat(12, 30);
    const height = THREE.MathUtils.randFloat(14, 78);
    const building = new THREE.Mesh(
      buildingGeometry,
      buildingMaterials[placed % buildingMaterials.length],
    );
    building.scale.set(width, height, depth);
    building.position.set(x, height / 2 - 0.1, z);
    building.rotation.y = Math.random() * Math.PI;
    building.castShadow = true;
    building.receiveShadow = true;
    scene.add(building);
    // Neon rooftop trim, water towers and blinking antennas.
    if (placed % 2 === 0) {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.35, 0.32, depth + 0.35),
        new THREE.MeshBasicMaterial({ color: rooftopColors[placed % rooftopColors.length] }),
      );
      trim.position.set(x, height + 0.08, z);
      trim.rotation.y = building.rotation.y;
      scene.add(trim);
    }
    if (placed % 5 === 0) {
      const antenna = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.16, 9, 6),
        poleMaterialForCity(),
      );
      antenna.position.set(x, height + 4.5, z);
      scene.add(antenna);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xff334f }),
      );
      beacon.position.set(x, height + 9.1, z);
      scene.add(beacon);
      animatedDetails.beacons.push({ mesh: beacon, phase: Math.random() * 6.28, baseScale: 1 });
    }
    if (placed % 7 === 0) {
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.4, 4.6, 10),
        new THREE.MeshStandardMaterial({ color: 0x2a335e, roughness: 0.8 }),
      );
      tower.position.set(x + width * 0.22, height + 2.3, z - depth * 0.18);
      scene.add(tower);
    }
    placed += 1;
  }

  // Stars.
  const starPositions = [];
  for (let i = 0; i < 900; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = THREE.MathUtils.randFloat(330, 620);
    starPositions.push(
      Math.cos(angle) * radius,
      THREE.MathUtils.randFloat(55, 330),
      Math.sin(angle) * radius,
    );
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(starPositions, 3),
  );
  scene.add(
    new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({
        color: 0xcfe6ff,
        size: 1.5,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.85,
      }),
    ),
  );

  // Trackside light poles.
  const poleMaterial = new THREE.MeshStandardMaterial({
    color: 0x2a335e,
    metalness: 0.7,
    roughness: 0.35,
  });
  const lampMaterial = new THREE.MeshBasicMaterial({ color: 0xbffcff });
  for (let progress = 0; progress < TRACK_LENGTH; progress += 46) {
    const side = Math.floor(progress / 46) % 2 === 0 ? -11.6 : 11.6;
    const frame = frameAt(progress, side);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.18, 7.5, 8),
      poleMaterial,
    );
    pole.position.copy(frame.position).y = 3.75;
    scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), lampMaterial);
    lamp.position.copy(frame.position).y = 7.6;
    scene.add(lamp);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0x9feaff, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    halo.position.copy(lamp.position);
    scene.add(halo);
    // Arm reaching over the track edge.
    const armEnd = frameAt(progress, side > 0 ? 9.8 : -9.8, 7.45).position;
    const armStart = frame.position.clone();
    armStart.y = 7.45;
    const armLength = armStart.distanceTo(armEnd);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, armLength, 6), poleMaterial);
    arm.position.copy(armStart).lerp(armEnd, 0.5);
    arm.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      armEnd.clone().sub(armStart).normalize(),
    );
    scene.add(arm);
  }

  // Neon billboards facing the circuit.
  const billboards = [
    ["NEON SURGE", "RACE THE CITY", "#00e5ff"],
    ["TURBO", "FEEL THE BOOST", "#55ff7a"],
    ["MIDNIGHT", "HARBOR GP", "#ff2e88"],
    ["POWER UP", "FIRE FORWARD", "#ffd166"],
    ["DRIFT", "OWN THE CORNER", "#b26bff"],
    ["SHIELD UP", "STAY ALIVE", "#d7e3ff"],
    ["NITRO", "FULL SEND", "#38b6ff"],
    ["SURGE", "NO BRAKES", "#ff7ac8"],
  ];
  billboards.forEach(([title, subtitle, accent], index) => {
    const progress = 70 + index * (TRACK_LENGTH / billboards.length);
    const side = index % 2 === 0 ? -21 : 21;
    const frame = frameAt(progress, side, 0);
    const group = new THREE.Group();
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(15, 7.5, 0.45),
      [
        poleMaterial, poleMaterial, poleMaterial, poleMaterial,
        new THREE.MeshBasicMaterial({ map: makeTextTexture([title, subtitle], accent) }),
        new THREE.MeshBasicMaterial({ map: makeTextTexture([title, subtitle], accent) }),
      ],
    );
    board.position.y = 8.4;
    group.add(board);
    for (const offset of [-5.2, 5.2]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 5.2, 8), poleMaterial);
      leg.position.set(offset, 2.6, -0.4);
      group.add(leg);
    }
    group.position.copy(frame.position);
    const target = frameAt(progress, 0, 6.5).position;
    group.lookAt(target.x, 0, target.z);
    scene.add(group);
  });

  // Holographic chevron signs and floating rings over the track.
  const chevronTexture = makeTextTexture([">>>"], "#ffd166");
  for (let progress = 120; progress < TRACK_LENGTH; progress += 170) {
    const side = Math.floor(progress / 170) % 2 === 0 ? -13.4 : 13.4;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 2.8),
      new THREE.MeshBasicMaterial({ map: chevronTexture, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
    );
    sign.position.copy(frameAt(progress, side, 3.1).position);
    const target = frameAt(progress - 24, 0, 3.1).position;
    sign.lookAt(target);
    scene.add(sign);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.1, 6), poleMaterial);
    post.position.copy(frameAt(progress, side, 1.55).position);
    scene.add(post);
  }
  for (let progress = 190; progress < TRACK_LENGTH; progress += 230) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.16, 10, 56),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.55 }),
    );
    ring.position.copy(frameAt(progress, 0, 7.4).position);
    ring.rotation.y = headingAt(progress);
    scene.add(ring);
    animatedDetails.rings.push({ mesh: ring, phase: progress * 0.01 });
  }

  // Traffic cones sprinkled along the runoff.
  const coneCount = 90;
  const cones = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.42, 0.95, 12),
    new THREE.MeshStandardMaterial({ color: 0xff6b1c, roughness: 0.6, emissive: 0x381200 }),
    coneCount,
  );
  {
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < coneCount; i += 1) {
      const progress = (i / coneCount) * TRACK_LENGTH + THREE.MathUtils.randFloatSpread(8);
      const side = (i % 2 === 0 ? -1 : 1) * THREE.MathUtils.randFloat(10.4, 12.2);
      const { position } = frameAt(progress, side, 0.48);
      matrix.makeTranslation(position.x, position.y, position.z);
      cones.setMatrixAt(i, matrix);
    }
    cones.instanceMatrix.needsUpdate = true;
  }
  scene.add(cones);
}

function makeBuildingTexture() {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 128;
  textureCanvas.height = 256;
  const ctx = textureCanvas.getContext("2d");
  ctx.fillStyle = "#11172e";
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 246; y += 17) {
    for (let x = 9; x < 118; x += 17) {
      if (Math.random() < 0.42) continue;
      ctx.fillStyle =
        Math.random() < 0.72 ? "rgba(160,225,255,0.92)" : "rgba(255,209,102,0.92)";
      ctx.fillRect(x, y, 9, 10);
    }
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeCar(color, accentColor) {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.72,
    roughness: 0.24,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x090d1d,
    metalness: 0.45,
    roughness: 0.42,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x8fdcff,
    metalness: 0.9,
    roughness: 0.08,
    emissive: 0x12344d,
    emissiveIntensity: 0.7,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.52, 4.55), paint);
  body.position.y = 0.58;
  body.castShadow = true;
  car.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.36, 1.05), paint);
  nose.position.set(0, 0.48, 2.45);
  nose.rotation.x = 0.08;
  nose.castShadow = true;
  car.add(nose);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.58, 1.95), glass);
  cabin.position.set(0, 1.05, -0.18);
  cabin.castShadow = true;
  car.add(cabin);

  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.08, 4.62),
    new THREE.MeshBasicMaterial({ color: accentColor }),
  );
  stripe.position.set(0, 0.89, 0.05);
  car.add(stripe);

  // Splitter, side skirts, fenders, mirrors and roof fin.
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.16, 0.72), dark);
  splitter.position.set(0, 0.3, 2.78);
  car.add(splitter);
  const accentMaterial = new THREE.MeshBasicMaterial({ color: accentColor });
  for (const side of [-1.04, 1.04]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 3.15), accentMaterial);
    skirt.position.set(side, 0.34, 0);
    car.add(skirt);
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.07), dark);
    mirrorArm.position.set(side * 0.92, 1.18, 0.72);
    car.add(mirrorArm);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.36), paint);
    mirror.position.set(side * 1.12, 1.2, 0.72);
    car.add(mirror);
  }
  for (const [x, z] of [[-1.02, 1.48], [1.02, 1.48], [-1.02, -1.48], [1.02, -1.48]]) {
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 1.18), paint);
    fender.position.set(x, 0.82, z);
    fender.castShadow = true;
    car.add(fender);
  }
  const roofFin = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.95), dark);
  roofFin.position.set(0, 1.48, -0.72);
  roofFin.rotation.x = -0.16;
  car.add(roofFin);
  const hoodVents = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.07, 0.8), dark);
  hoodVents.position.set(0, 0.76, 1.72);
  car.add(hoodVents);

  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.14, 0.55), dark);
  spoiler.position.set(0, 1.18, -2.28);
  spoiler.castShadow = true;
  car.add(spoiler);
  for (const side of [-0.72, 0.72]) {
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.62, 0.13), dark);
    support.position.set(side, 0.88, -2.28);
    car.add(support);
  }

  const wheelGeometry = new THREE.CylinderGeometry(0.43, 0.43, 0.34, 20);
  const wheelMaterial = new THREE.MeshStandardMaterial({
    color: 0x05070f,
    roughness: 0.9,
  });
  const hubMaterial = new THREE.MeshBasicMaterial({ color: accentColor });
  const wheels = [];
  for (const [x, z] of [
    [-1.02, 1.48],
    [1.02, 1.48],
    [-1.02, -1.48],
    [1.02, -1.48],
  ]) {
    const wheel = new THREE.Group();
    const tyre = new THREE.Mesh(wheelGeometry, wheelMaterial);
    tyre.rotation.z = Math.PI / 2;
    tyre.castShadow = true;
    wheel.add(tyre);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.37, 12), hubMaterial);
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);
    for (let spoke = 0; spoke < 3; spoke += 1) {
      const spokeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.74, 0.11), hubMaterial);
      spokeMesh.rotation.x = (spoke / 3) * Math.PI;
      wheel.add(spokeMesh);
    }
    wheel.position.set(x, 0.43, z);
    car.add(wheel);
    wheels.push(wheel);
  }

  const brakeMaterial = new THREE.MeshBasicMaterial({ color: 0x8f1029 });
  const flames = [];
  for (const side of [-0.62, 0.62]) {
    const headlight = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.16, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xd8fbff }),
    );
    headlight.position.set(side, 0.62, 2.99);
    car.add(headlight);
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 4.6, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xbffcff,
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(side, 0.55, 5.15);
    car.add(beam);
    const taillight = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.15, 0.08),
      brakeMaterial,
    );
    taillight.position.set(side, 0.72, -2.31);
    car.add(taillight);
    const exhaust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.16, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: 0x9fb4d8, metalness: 0.9, roughness: 0.25 }),
    );
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(side * 0.72, 0.36, -2.42);
    car.add(exhaust);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.3, 1.55, 14),
      new THREE.MeshBasicMaterial({ color: 0x55ff7a, transparent: true, opacity: 0.85 }),
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side * 0.72, 0.36, -3.35);
    flame.visible = false;
    car.add(flame);
    flames.push(flame);
  }
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 0.3), dark);
  diffuser.position.set(0, 0.34, -2.34);
  car.add(diffuser);

  const underglow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 5.6),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    }),
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.045;
  car.add(underglow);

  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(2.75, 24, 16),
    new THREE.MeshBasicMaterial({
      color: 0x9fdcff,
      transparent: true,
      opacity: 0.18,
      wireframe: true,
      depthWrite: false,
    }),
  );
  shield.position.y = 0.85;
  shield.scale.set(0.82, 0.55, 1.15);
  shield.visible = false;
  car.add(shield);

  car.userData.wheels = wheels;
  car.userData.shield = shield;
  car.userData.brakeMaterial = brakeMaterial;
  car.userData.flames = flames;
  car.userData.underglow = underglow;
  return car;
}

buildEnvironment();

const racerDefinitions = [
  { name: "Vex", color: 0xff2e88, accent: 0xffd166 },
  { name: "Nova", color: 0x7c4dff, accent: 0x00e5ff },
  { name: "Rogue", color: 0x111827, accent: 0xff334f },
  { name: "Pulse", color: 0xff9f1c, accent: 0xffffff },
  { name: "You", color: 0x00a8ff, accent: 0x7cffb2 },
  { name: "Echo", color: 0x00c853, accent: 0xffd166 },
  { name: "Drift", color: 0xf5f5f5, accent: 0xff2e88 },
  { name: "Onyx", color: 0x263238, accent: 0xb26bff },
];

function makeNameLabel(definition) {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 256;
  textureCanvas.height = 72;
  const ctx = textureCanvas.getContext("2d");
  ctx.fillStyle = "rgba(4,8,26,0.72)";
  ctx.beginPath();
  ctx.roundRect(28, 10, 200, 50, 25);
  ctx.fill();
  const accent = `#${definition.accent.toString(16).padStart(6, "0")}`;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(58, 36, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 30px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(definition.name.toUpperCase(), 142, 37);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(3.4, 0.96, 1);
  sprite.position.y = 2.35;
  return sprite;
}

const racers = racerDefinitions.map((definition, index) => {
  const mesh = makeCar(definition.color, definition.accent);
  mesh.add(makeNameLabel(definition));
  scene.add(mesh);
  return {
    ...definition,
    index,
    isPlayer: definition.name === "You",
    mesh,
    progress: 0,
    lateral: 0,
    speed: 0,
    steerVisual: 0,
    health: 100,
    inventory: [],
    boostUntil: 0,
    shieldUntil: 0,
    spinUntil: 0,
    slowUntil: 0,
    wreckUntil: 0,
    collisionCooldownUntil: 0,
    aiLane: 0,
    aiThinkAt: 0,
    aiUseAt: 0,
    finished: false,
    finishPosition: null,
  };
});
const player = racers.find((racer) => racer.isPlayer);

const headlightBeam = new THREE.SpotLight(0xbffcff, 95, 85, 0.48, 0.55, 1.35);
headlightBeam.castShadow = false;
scene.add(headlightBeam);
scene.add(headlightBeam.target);

function makePowerupSprite(type) {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 128;
  textureCanvas.height = 128;
  const ctx = textureCanvas.getContext("2d");
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = POWERUPS[type].color;
  ctx.shadowColor = POWERUPS[type].color;
  ctx.shadowBlur = 18;
  ctx.font = "900 72px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(POWERUPS[type].icon, 64, 68);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(2.5, 2.5, 1);
  return sprite;
}

const powerupPads = [];
function buildPowerupPads() {
  const groupSpacing = 58;
  const groupCount = Math.floor(TRACK_LENGTH / groupSpacing);
  for (let group = 0; group < groupCount; group += 1) {
    const progress = 34 + group * groupSpacing;
    [-5.2, 0, 5.2].forEach((lateral, laneIndex) => {
      const type = POWERUP_TYPES[(group * 3 + laneIndex) % POWERUP_TYPES.length];
      const padGroup = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.45, 0.13, 10, 36),
        new THREE.MeshBasicMaterial({ color: POWERUPS[type].hex }),
      );
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.62),
        new THREE.MeshBasicMaterial({
          color: POWERUPS[type].hex,
          transparent: true,
          opacity: 0.82,
        }),
      );
      const sprite = makePowerupSprite(type);
      sprite.position.y = 0.1;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 1.15, 5.4, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color: POWERUPS[type].hex,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.y = 1.15;
      const base = new THREE.Mesh(
        new THREE.CircleGeometry(1.75, 32),
        new THREE.MeshBasicMaterial({
          color: POWERUPS[type].hex,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        }),
      );
      base.rotation.x = -Math.PI / 2;
      base.position.y = -1.48;
      padGroup.add(ring, core, sprite, beam, base);
      scene.add(padGroup);
      powerupPads.push({
        type,
        progress,
        lateral,
        group: padGroup,
        ring,
        core,
        beam,
        active: true,
        respawnAt: 0,
        phase: Math.random() * Math.PI * 2,
      });
    });
  }
}
buildPowerupPads();

let projectiles = [];
let mines = [];
let shockDomes = [];
let particles = [];

function makeGlowSphere(color, radius = 0.42) {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 16, 12),
    new THREE.MeshBasicMaterial({ color }),
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 2.15, 16, 12),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    }),
  );
  group.add(core, halo);
  return group;
}

function spawnParticles(progress, lateral, color, count = 18, height = 0.8) {
  const origin = frameAt(progress, lateral, height).position;
  for (let i = 0; i < count; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(THREE.MathUtils.randFloat(0.06, 0.16), 8, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }),
    );
    mesh.position.copy(origin);
    scene.add(mesh);
    particles.push({
      mesh,
      velocity: new THREE.Vector3(
        THREE.MathUtils.randFloat(-7, 7),
        THREE.MathUtils.randFloat(2, 10),
        THREE.MathUtils.randFloat(-7, 7),
      ),
      life: THREE.MathUtils.randFloat(0.35, 0.85),
      maxLife: 0.85,
    });
  }
}

const keys = new Set();
let gameState = "menu"; // menu | countdown | racing | paused | finished
let countdownEndsAt = 0;
let raceStartedAt = 0;
let messageUntil = 0;
let cameraShake = 0;
let lastFrameTime = performance.now();
let muted = false;
let audioContext = null;
let engineOscillator = null;
let engineGain = null;

function ensureAudio() {
  if (audioContext) {
    if (audioContext.state === "suspended") audioContext.resume();
    return;
  }
  const AudioConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioConstructor) return;
  audioContext = new AudioConstructor();
  engineOscillator = audioContext.createOscillator();
  engineGain = audioContext.createGain();
  engineOscillator.type = "sawtooth";
  engineOscillator.frequency.value = 55;
  engineGain.gain.value = 0;
  const filter = audioContext.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 520;
  engineOscillator.connect(filter).connect(engineGain).connect(audioContext.destination);
  engineOscillator.start();
}

function beep(frequency = 660, duration = 0.09, type = "sine", volume = 0.08) {
  if (!audioContext || muted) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + duration);
}

function showRaceMessage(text, seconds = 2.4) {
  raceMessage.textContent = text;
  messageUntil = performance.now() / 1000 + seconds;
}

function resetRace() {
  const gridOrder = [0, 1, 2, 3, 4, 5, 6, 7];
  racers.forEach((racer) => {
    const slot = gridOrder.indexOf(racer.index);
    const row = Math.floor(slot / 2);
    racer.progress = -10 - row * 8;
    racer.lateral = slot % 2 === 0 ? -3.6 : 3.6;
    racer.speed = 0;
    racer.steerVisual = 0;
    racer.health = 100;
    racer.inventory = racer.isPlayer ? ["nitro"] : [];
    racer.boostUntil = 0;
    racer.shieldUntil = 0;
    racer.spinUntil = 0;
    racer.slowUntil = 0;
    racer.wreckUntil = 0;
    racer.finished = false;
    racer.finishPosition = null;
    racer.aiLane = racer.lateral;
    racer.aiThinkAt = 0;
    racer.aiUseAt = 4 + Math.random() * 5;
  });

  for (const entity of [...projectiles, ...mines, ...shockDomes, ...particles]) {
    scene.remove(entity.mesh);
  }
  projectiles = [];
  mines = [];
  shockDomes = [];
  particles = [];
  for (const pad of powerupPads) {
    pad.active = true;
    pad.group.visible = true;
  }
  cameraShake = 0;
  updateRacerMeshes(performance.now() / 1000, 0);
  updateHud();
}

function startRace() {
  ensureAudio();
  resetRace();
  menu.classList.add("hidden");
  finishPanel.classList.add("hidden");
  hud.classList.remove("hidden");
  gameState = "countdown";
  countdownEndsAt = performance.now() / 1000 + 3.2;
  centerMessage.textContent = "3";
  showRaceMessage("Collect a power-up. Fire with F.", 3.5);
}

function finishRace() {
  gameState = "finished";
  const position = getPosition(player);
  const titles = {
    1: "You win!",
    2: "So close!",
    3: "Podium finish!",
  };
  document.querySelector("#finishTitle").textContent =
    titles[position] || `Finished P${position}`;
  document.querySelector("#finishText").textContent =
    position === 1
      ? "Clean lines, dirty power-ups, city champion."
      : `You finished in position ${position} of ${RACER_COUNT}. Run it back and use those power-ups earlier.`;
  finishPanel.classList.remove("hidden");
  centerMessage.textContent = "";
  beep(position <= 3 ? 880 : 440, 0.35, "triangle", 0.12);
}

function getPosition(racer) {
  return [...racers]
    .sort((a, b) => b.progress - a.progress)
    .findIndex((candidate) => candidate === racer) + 1;
}

function updatePowerupHud() {
  powerupsElement.innerHTML = "";
  for (let i = 0; i < 3; i += 1) {
    const type = player.inventory[i];
    const slot = document.createElement("div");
    slot.className = `powerup-slot${type && i === 0 ? " active" : ""}`;
    if (type) {
      slot.style.setProperty("--slot-color", POWERUPS[type].color);
      slot.innerHTML = `<span class="icon" style="color:${POWERUPS[type].color}">${POWERUPS[type].icon}</span><span class="name">${POWERUPS[type].name}</span>`;
    } else {
      slot.innerHTML = `<span class="icon">·</span><span class="name">Empty</span>`;
    }
    powerupsElement.append(slot);
  }
}

function drawMinimap() {
  const width = minimap.width;
  const height = minimap.height;
  minimapContext.clearRect(0, 0, width, height);
  const xs = TRACK_SAMPLES.map((point) => point.x);
  const zs = TRACK_SAMPLES.map((point) => point.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const scale = Math.min((width - 24) / (maxX - minX), (height - 24) / (maxZ - minZ));
  const project = (point) => [
    width / 2 + (point.x - (minX + maxX) / 2) * scale,
    height / 2 + (point.z - (minZ + maxZ) / 2) * scale,
  ];

  minimapContext.beginPath();
  TRACK_SAMPLES.forEach((point, index) => {
    const [x, y] = project(point);
    if (index === 0) minimapContext.moveTo(x, y);
    else minimapContext.lineTo(x, y);
  });
  minimapContext.closePath();
  minimapContext.strokeStyle = "rgba(0,229,255,0.85)";
  minimapContext.lineWidth = 5;
  minimapContext.lineJoin = "round";
  minimapContext.stroke();
  minimapContext.strokeStyle = "rgba(255,255,255,0.75)";
  minimapContext.lineWidth = 1.4;
  minimapContext.stroke();

  for (const racer of racers) {
    const point = frameAt(racer.progress, racer.lateral).position;
    const [x, y] = project(point);
    minimapContext.beginPath();
    minimapContext.arc(x, y, racer.isPlayer ? 5 : 3.4, 0, Math.PI * 2);
    minimapContext.fillStyle = racer.isPlayer
      ? "#7cffb2"
      : `#${racer.color.toString(16).padStart(6, "0")}`;
    minimapContext.fill();
    minimapContext.strokeStyle = "white";
    minimapContext.lineWidth = racer.isPlayer ? 2 : 1;
    minimapContext.stroke();
  }
}

let lastStandingsUpdate = 0;
function formatRaceTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remainder = safe - minutes * 60;
  return `${minutes}:${remainder.toFixed(1).padStart(4, "0")}`;
}

function updateStandings(nowMs) {
  if (nowMs - lastStandingsUpdate < 240) return;
  lastStandingsUpdate = nowMs;
  const ordered = [...racers].sort((a, b) => b.progress - a.progress);
  const leaderProgress = ordered[0]?.progress ?? 0;
  standingsElement.innerHTML = ordered
    .map((racer, index) => {
      const color = `#${racer.color.toString(16).padStart(6, "0")}`;
      const gap = index === 0 ? "LEADER" : `-${Math.max(0, Math.round(leaderProgress - racer.progress))}m`;
      return `<li class="${racer.isPlayer ? "me" : ""}"><span>${index + 1}</span><span class="dot" style="background:${color};color:${color}"></span><span>${racer.name}</span><span class="gap">${gap}</span></li>`;
    })
    .join("");
}

function updateHud() {
  const nowMs = performance.now();
  const now = nowMs / 1000;
  const position = getPosition(player);
  positionElement.textContent = String(position);
  const lap = Math.min(LAPS, Math.max(1, Math.floor(player.progress / TRACK_LENGTH) + 1));
  lapElement.textContent = `${lap} / ${LAPS}`;
  speedElement.textContent = String(Math.round(Math.abs(player.speed) * 3.6));
  gearElement.textContent =
    performance.now() / 1000 < player.boostUntil
      ? "NITRO!"
      : player.speed < -0.5
        ? "REVERSE"
        : gameState === "countdown"
          ? "READY"
          : "DRIVE";
  healthBar.style.width = `${Math.max(0, player.health)}%`;
  healthValueElement.textContent = String(Math.max(0, Math.round(player.health)));
  raceTimeElement.textContent = formatRaceTime(
    gameState === "racing" || gameState === "finished" ? now - raceStartedAt : 0,
  );
  raceProgressElement.style.width = `${THREE.MathUtils.clamp(
    (player.progress / (TRACK_LENGTH * LAPS)) * 100,
    0,
    100,
  )}%`;
  speedBarElement.style.width = `${THREE.MathUtils.clamp(
    (Math.abs(player.speed) / 69) * 100,
    0,
    100,
  )}%`;
  document.body.classList.toggle("boosting", now < player.boostUntil);
  updateStandings(nowMs);
  updatePowerupHud();
  drawMinimap();
}

function damageRacer(racer, amount, now, source = "") {
  if (now < racer.shieldUntil) {
    if (racer.isPlayer) showRaceMessage("Shield blocked it!");
    spawnParticles(racer.progress, racer.lateral, 0x9fdcff, 14, 1.1);
    return false;
  }
  racer.health -= amount;
  spawnParticles(racer.progress, racer.lateral, 0xff9f1c, 20, 0.9);
  if (racer.isPlayer) {
    cameraShake = Math.max(cameraShake, 0.55);
    damageFlash.style.opacity = "1";
    window.setTimeout(() => { damageFlash.style.opacity = "0"; }, 130);
    beep(130, 0.18, "sawtooth", 0.12);
    if (source) showRaceMessage(source);
  }
  if (racer.health <= 0 && now >= racer.wreckUntil) {
    racer.health = 0;
    racer.wreckUntil = now + 2.6;
    racer.spinUntil = now + 2.2;
    racer.speed *= 0.18;
    spawnParticles(racer.progress, racer.lateral, 0xff334f, 42, 1.2);
    if (racer.isPlayer) showRaceMessage("Wrecked! Repairing…", 2.6);
  }
  return true;
}

function spinRacer(racer, now, seconds = 1.35) {
  if (now < racer.shieldUntil) return;
  racer.spinUntil = Math.max(racer.spinUntil, now + seconds);
  racer.slowUntil = Math.max(racer.slowUntil, now + seconds + 0.5);
}

function nearestRacerAhead(owner, direction = 1, maxDistance = 170) {
  let best = null;
  let bestDistance = Infinity;
  for (const racer of racers) {
    if (racer === owner) continue;
    const distance = (racer.progress - owner.progress) * direction;
    if (distance > 2 && distance < maxDistance && distance < bestDistance) {
      best = racer;
      bestDistance = distance;
    }
  }
  return best;
}

function usePowerup(owner, type, direction, now) {
  const label = POWERUPS[type].name;
  if (owner.isPlayer) {
    showRaceMessage(`${label}${direction < 0 ? " — reverse fire" : ""}!`);
    beep(type === "nitro" ? 880 : 560, 0.12, "triangle", 0.1);
  }

  if (type === "nitro") {
    if (direction < 0) {
      owner.speed *= 0.38;
      owner.boostUntil = now + 1.7;
    } else {
      owner.boostUntil = now + 3.1;
    }
    spawnParticles(owner.progress - 3, owner.lateral, 0x55ff7a, 26, 0.55);
    return;
  }

  if (type === "shield") {
    owner.shieldUntil = now + 6;
    spawnParticles(owner.progress, owner.lateral, 0x9fdcff, 22, 1);
    return;
  }

  if (type === "repair") {
    owner.health = Math.min(100, owner.health + 48);
    spawnParticles(owner.progress, owner.lateral, 0xffffff, 24, 1);
    return;
  }

  if (type === "barge") {
    spawnParticles(owner.progress, owner.lateral, 0xb26bff, 44, 1);
    for (const racer of racers) {
      if (racer === owner) continue;
      const ds = racer.progress - owner.progress;
      const dl = racer.lateral - owner.lateral;
      if (Math.abs(ds) < 15 && Math.abs(dl) < 7.5) {
        const push = dl === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(dl);
        racer.lateral = THREE.MathUtils.clamp(racer.lateral + push * 3.4, -8.1, 8.1);
        racer.speed *= 0.58;
        damageRacer(racer, 13, now, `${owner.name} barged you!`);
        spinRacer(racer, now, 0.75);
      }
    }
    if (owner.isPlayer) cameraShake = Math.max(cameraShake, 0.28);
    return;
  }

  if (type === "mine") {
    const progress = owner.progress + direction * (direction > 0 ? 19 : 8);
    const mesh = makeGlowSphere(POWERUPS.mine.hex, 0.58);
    scene.add(mesh);
    mines.push({
      owner,
      progress,
      lateral: owner.lateral,
      mesh,
      armedAt: now + 0.65,
      expiresAt: now + 28,
    });
    return;
  }

  if (type === "shock") {
    const leader = [...racers].sort((a, b) => b.progress - a.progress)[0];
    const base = Math.max(leader.progress, owner.progress) + 34;
    [-5.2, 0, 5.2].forEach((lateral, index) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(3.1, 3.1, 11, 24, 1, true),
        new THREE.MeshBasicMaterial({
          color: POWERUPS.shock.hex,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      scene.add(mesh);
      shockDomes.push({
        owner,
        progress: base + index * 27,
        lateral,
        mesh,
        expiresAt: now + 9,
      });
    });
    return;
  }

  if (type === "bolt" || type === "shunt") {
    const target = type === "shunt" && direction > 0
      ? nearestRacerAhead(owner, 1, 185)
      : null;
    const shots = type === "bolt" ? 3 : 1;
    for (let i = 0; i < shots; i += 1) {
      const mesh = makeGlowSphere(POWERUPS[type].hex, type === "shunt" ? 0.58 : 0.36);
      scene.add(mesh);
      projectiles.push({
        owner,
        type,
        target,
        direction,
        progress: owner.progress + direction * (4 + i * 3.2),
        lateral: owner.lateral,
        speed: Math.max(38, Math.abs(owner.speed)) + (type === "shunt" ? 48 : 62),
        mesh,
        expiresAt: now + 5,
      });
    }
  }
}

function firePlayerPowerup(direction) {
  if (gameState !== "racing" || player.inventory.length === 0) return;
  const type = player.inventory.shift();
  usePowerup(player, type, direction, performance.now() / 1000);
  updateHud();
}

function updatePowerupPads(now, deltaSeconds) {
  for (const pad of powerupPads) {
    if (!pad.active && now >= pad.respawnAt) {
      pad.active = true;
      pad.group.visible = true;
    }
    const frame = frameAt(pad.progress, pad.lateral, 1.55 + Math.sin(now * 2.4 + pad.phase) * 0.22);
    pad.group.position.copy(frame.position);
    pad.group.rotation.y = headingAt(pad.progress);
    pad.ring.rotation.y += deltaSeconds * 2.6;
    pad.ring.rotation.x += deltaSeconds * 0.7;
    pad.core.rotation.y -= deltaSeconds * 3.2;
    pad.beam.rotation.y += deltaSeconds * 1.4;
    pad.beam.material.opacity = 0.12 + Math.sin(now * 3 + pad.phase) * 0.05;

    if (!pad.active || gameState !== "racing") continue;
    for (const racer of racers) {
      const inventoryLimit = racer.isPlayer ? 3 : 2;
      if (racer.inventory.length >= inventoryLimit) continue;
      const ds = Math.abs(wrapDistance(racer.progress - pad.progress));
      if (ds < 3.4 && Math.abs(racer.lateral - pad.lateral) < 2.35) {
        racer.inventory.push(pad.type);
        pad.active = false;
        pad.respawnAt = now + 6;
        pad.group.visible = false;
        spawnParticles(racer.progress, racer.lateral, POWERUPS[pad.type].hex, 16, 1.1);
        if (racer.isPlayer) {
          showRaceMessage(`${POWERUPS[pad.type].name} collected`);
          beep(760, 0.09, "sine", 0.09);
          updateHud();
        }
        break;
      }
    }
  }
}

function updateEntities(now, deltaSeconds) {
  projectiles = projectiles.filter((projectile) => {
    projectile.progress += projectile.direction * projectile.speed * deltaSeconds;
    if (projectile.target && projectile.direction > 0) {
      const lateralDifference = projectile.target.lateral - projectile.lateral;
      projectile.lateral += THREE.MathUtils.clamp(
        lateralDifference,
        -13 * deltaSeconds,
        13 * deltaSeconds,
      );
    }
    const frame = frameAt(projectile.progress, projectile.lateral, 0.82);
    projectile.mesh.position.copy(frame.position);
    projectile.mesh.rotation.y = headingAt(projectile.progress);
    spawnParticles(projectile.progress, projectile.lateral, POWERUPS[projectile.type].hex, 1, 0.82);

    let consumed = now > projectile.expiresAt;
    if (!consumed) {
      for (const racer of racers) {
        if (racer === projectile.owner) continue;
        const ds = Math.abs(racer.progress - projectile.progress);
        const dl = Math.abs(racer.lateral - projectile.lateral);
        if (ds < 3.6 && dl < 2.15) {
          const isShunt = projectile.type === "shunt";
          damageRacer(
            racer,
            isShunt ? 28 : 10,
            now,
            `${projectile.owner.name} hit you with ${POWERUPS[projectile.type].name}!`,
          );
          racer.speed *= isShunt ? 0.32 : 0.72;
          racer.lateral = THREE.MathUtils.clamp(
            racer.lateral + (racer.lateral >= projectile.lateral ? 1.5 : -1.5),
            -8.1,
            8.1,
          );
          if (isShunt) spinRacer(racer, now, 1.55);
          consumed = true;
          break;
        }
      }
    }
    if (consumed) scene.remove(projectile.mesh);
    return !consumed;
  });

  mines = mines.filter((mine) => {
    const frame = frameAt(mine.progress, mine.lateral, 0.72);
    mine.mesh.position.copy(frame.position);
    mine.mesh.rotation.y += deltaSeconds * 3;
    let consumed = now > mine.expiresAt;
    if (!consumed && now >= mine.armedAt) {
      for (const racer of racers) {
        if (racer === mine.owner && now < mine.armedAt + 1.4) continue;
        if (
          Math.abs(wrapDistance(racer.progress - mine.progress)) < 3.7 &&
          Math.abs(racer.lateral - mine.lateral) < 2.25
        ) {
          damageRacer(racer, 24, now, `${mine.owner.name}'s mine got you!`);
          racer.speed *= 0.35;
          spinRacer(racer, now, 1.4);
          consumed = true;
          break;
        }
      }
    }
    if (consumed) scene.remove(mine.mesh);
    return !consumed;
  });

  shockDomes = shockDomes.filter((dome) => {
    const frame = frameAt(dome.progress, dome.lateral, 5.5);
    dome.mesh.position.copy(frame.position);
    dome.mesh.rotation.y += deltaSeconds * 1.8;
    let consumed = now > dome.expiresAt;
    if (!consumed) {
      for (const racer of racers) {
        if (racer === dome.owner) continue;
        if (
          Math.abs(wrapDistance(racer.progress - dome.progress)) < 4.2 &&
          Math.abs(racer.lateral - dome.lateral) < 3.2
        ) {
          damageRacer(racer, 14, now, "Shock dome!");
          racer.speed *= 0.45;
          racer.slowUntil = Math.max(racer.slowUntil, now + 1.5);
          consumed = true;
          break;
        }
      }
    }
    if (consumed) scene.remove(dome.mesh);
    return !consumed;
  });

  particles = particles.filter((particle) => {
    particle.life -= deltaSeconds;
    particle.velocity.y -= 13 * deltaSeconds;
    particle.mesh.position.addScaledVector(particle.velocity, deltaSeconds);
    particle.mesh.material.opacity = Math.max(0, particle.life / particle.maxLife);
    if (particle.life <= 0) scene.remove(particle.mesh);
    return particle.life > 0;
  });
}

function curvatureSpeedLimit(progress) {
  const current = frameAt(progress).tangent;
  const ahead = frameAt(progress + 42).tangent;
  const angle = Math.acos(THREE.MathUtils.clamp(current.dot(ahead), -1, 1));
  return THREE.MathUtils.clamp(58 - angle * 38, 27, 55);
}

function updatePlayer(deltaSeconds, now) {
  const throttle = keys.has("w") || keys.has("arrowup");
  const brake = keys.has("s") || keys.has("arrowdown");
  const left = keys.has("a") || keys.has("arrowleft");
  const right = keys.has("d") || keys.has("arrowright");
  const handbrake = keys.has(" ");
  const boosting = now < player.boostUntil;
  const spinning = now < player.spinUntil;
  const wrecked = now < player.wreckUntil;

  if (wrecked && now + deltaSeconds >= player.wreckUntil && player.health <= 0) {
    player.health = 100;
    showRaceMessage("Back in the race!");
  }

  let maxSpeed = boosting ? 69 : 54;
  if (now < player.slowUntil) maxSpeed = Math.min(maxSpeed, 24);
  if (spinning || wrecked) maxSpeed = 8;

  if (throttle && !spinning && !wrecked) {
    player.speed += (boosting ? 30 : 19) * deltaSeconds;
  } else if (brake) {
    player.speed -= (player.speed > 1 ? 34 : 13) * deltaSeconds;
  } else {
    player.speed -= player.speed * 0.24 * deltaSeconds;
  }
  if (handbrake) player.speed -= player.speed * 1.15 * deltaSeconds;
  player.speed = THREE.MathUtils.clamp(player.speed, -13, maxSpeed);

  const steer = (right ? 1 : 0) - (left ? 1 : 0);
  player.steerVisual = THREE.MathUtils.lerp(player.steerVisual, steer, 1 - Math.exp(-9 * deltaSeconds));
  if (!spinning && !wrecked) {
    const speedFactor = THREE.MathUtils.clamp(Math.abs(player.speed) / 18, 0, 1);
    const lateralSpeed = steer * (9 + Math.abs(player.speed) * 0.24) * speedFactor;
    player.lateral += lateralSpeed * deltaSeconds * Math.sign(player.speed || 1);
  }
  if (Math.abs(player.lateral) > 8.15) {
    player.lateral = THREE.MathUtils.clamp(player.lateral, -8.15, 8.15);
    if (Math.abs(player.speed) > 18 && now >= player.collisionCooldownUntil) {
      player.speed *= 0.82;
      player.collisionCooldownUntil = now + 0.45;
      damageRacer(player, 4, now, "Barrier scrape!");
    }
  }
  player.progress += player.speed * deltaSeconds;
}

function updateAi(racer, deltaSeconds, now) {
  const wrecked = now < racer.wreckUntil;
  if (wrecked && now + deltaSeconds >= racer.wreckUntil && racer.health <= 0) {
    racer.health = 100;
  }

  if (now >= racer.aiThinkAt) {
    racer.aiThinkAt = now + 0.65 + Math.random() * 0.8;
    racer.aiLane = THREE.MathUtils.randFloat(-5.6, 5.6);
    // Sometimes aim for the next power-up lane.
    if (Math.random() < 0.48 && racer.inventory.length < 2) {
      const upcoming = powerupPads
        .filter((pad) => pad.active)
        .map((pad) => ({ pad, distance: wrapDistance(pad.progress - racer.progress) }))
        .filter(({ distance }) => distance > 4 && distance < 95)
        .sort((a, b) => a.distance - b.distance)[0];
      if (upcoming) racer.aiLane = upcoming.pad.lateral;
    }
    const carAhead = nearestRacerAhead(racer, 1, 18);
    if (carAhead && Math.abs(carAhead.lateral - racer.lateral) < 2.6) {
      racer.aiLane = THREE.MathUtils.clamp(
        carAhead.lateral + (racer.lateral >= carAhead.lateral ? 3.4 : -3.4),
        -6.4,
        6.4,
      );
    }
  }

  const rubberBand = THREE.MathUtils.clamp((player.progress - racer.progress) * 0.012, -3.2, 3.6);
  let targetSpeed = Math.min(51 + racer.index * 0.22 + rubberBand, curvatureSpeedLimit(racer.progress));
  if (now < racer.boostUntil) targetSpeed = 66;
  if (now < racer.slowUntil) targetSpeed = Math.min(targetSpeed, 23);
  if (now < racer.spinUntil || wrecked) targetSpeed = 5;

  const acceleration = racer.speed < targetSpeed ? 15.5 : 27;
  racer.speed += THREE.MathUtils.clamp(
    targetSpeed - racer.speed,
    -acceleration * deltaSeconds,
    acceleration * deltaSeconds,
  );
  const laneDifference = racer.aiLane - racer.lateral;
  racer.steerVisual = THREE.MathUtils.clamp(laneDifference * 0.22, -1, 1);
  racer.lateral += THREE.MathUtils.clamp(laneDifference, -7.5 * deltaSeconds, 7.5 * deltaSeconds);
  racer.lateral = THREE.MathUtils.clamp(racer.lateral, -8.1, 8.1);
  racer.progress += racer.speed * deltaSeconds;

  if (now >= racer.aiUseAt && racer.inventory.length > 0 && gameState === "racing") {
    const type = racer.inventory.shift();
    const direction = ["bolt", "shunt", "mine", "nitro"].includes(type) && Math.random() < 0.22 ? -1 : 1;
    usePowerup(racer, type, direction, now);
    racer.aiUseAt = now + 3.5 + Math.random() * 5;
  }
}

function updateCarCollisions(now) {
  for (let i = 0; i < racers.length; i += 1) {
    for (let j = i + 1; j < racers.length; j += 1) {
      const a = racers[i];
      const b = racers[j];
      const ds = b.progress - a.progress;
      const dl = b.lateral - a.lateral;
      if (Math.abs(ds) < 4.25 && Math.abs(dl) < 2.05) {
        const push = dl === 0 ? 0.7 : Math.sign(dl) * 0.7;
        a.lateral = THREE.MathUtils.clamp(a.lateral - push, -8.15, 8.15);
        b.lateral = THREE.MathUtils.clamp(b.lateral + push, -8.15, 8.15);
        const averageSpeed = (a.speed + b.speed) / 2;
        a.speed = THREE.MathUtils.lerp(a.speed, averageSpeed, 0.28);
        b.speed = THREE.MathUtils.lerp(b.speed, averageSpeed, 0.28);
        if (
          now >= a.collisionCooldownUntil &&
          now >= b.collisionCooldownUntil &&
          Math.abs(a.speed - b.speed) > 7
        ) {
          damageRacer(a, 5, now, `Contact with ${b.name}!`);
          damageRacer(b, 5, now);
          a.collisionCooldownUntil = now + 0.8;
          b.collisionCooldownUntil = now + 0.8;
        }
      }
    }
  }
}

function updateRacerMeshes(now, deltaSeconds) {
  for (const racer of racers) {
    const frame = frameAt(racer.progress, racer.lateral, 0);
    racer.mesh.position.copy(frame.position);
    let yaw = headingAt(racer.progress) + racer.steerVisual * 0.24;
    if (now < racer.spinUntil) yaw += (racer.spinUntil - now) * 7.5;
    racer.mesh.rotation.set(0, yaw, -racer.steerVisual * 0.045);
    racer.mesh.userData.shield.visible = now < racer.shieldUntil;
    racer.mesh.userData.shield.rotation.y += deltaSeconds * 2;
    for (const wheel of racer.mesh.userData.wheels) {
      wheel.rotation.x += (racer.speed * deltaSeconds) / 0.43;
    }
    const boosting = now < racer.boostUntil;
    for (const flame of racer.mesh.userData.flames) {
      flame.visible = boosting;
      if (boosting) {
        const flicker = 0.85 + Math.random() * 0.55;
        flame.scale.set(1, flicker, 1);
      }
    }
    racer.mesh.userData.brakeMaterial.color.setHex(
      racer.isPlayer && (keys.has("s") || keys.has("arrowdown")) ? 0xff244f : 0x8f1029,
    );
    racer.mesh.userData.underglow.material.opacity = boosting ? 0.38 : 0.2;
    if (boosting && Math.random() < 0.75) {
      spawnParticles(racer.progress - 2.8, racer.lateral, 0x55ff7a, 2, 0.5);
    }
  }

  const playerFrame = frameAt(player.progress, player.lateral, 1.2);
  const aheadFrame = frameAt(player.progress + 42, player.lateral * 0.55, 0.7);
  headlightBeam.position.copy(playerFrame.position);
  headlightBeam.target.position.copy(aheadFrame.position);
}

const cameraPosition = new THREE.Vector3(0, 9, -30);
function updateCamera(deltaSeconds, now) {
  if (gameState === "menu") {
    const orbitProgress = (now * 13) % TRACK_LENGTH;
    const frame = frameAt(orbitProgress, Math.sin(now * 0.35) * 3.2, 5.6);
    const ahead = frameAt(orbitProgress + 34, 0, 1.2);
    camera.position.lerp(frame.position, 1 - Math.exp(-2.2 * deltaSeconds));
    camera.lookAt(ahead.position);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 60, 0.05);
    camera.updateProjectionMatrix();
    return;
  }

  const speedRatio = THREE.MathUtils.clamp(Math.abs(player.speed) / 69, 0, 1);
  const behind = frameAt(
    player.progress - 13.5 - speedRatio * 3,
    player.lateral * 0.58,
    5.7 + speedRatio * 0.7,
  );
  cameraPosition.lerp(behind.position, 1 - Math.exp(-5.2 * deltaSeconds));
  camera.position.copy(cameraPosition);
  if (cameraShake > 0.01) {
    camera.position.x += THREE.MathUtils.randFloatSpread(cameraShake);
    camera.position.y += THREE.MathUtils.randFloatSpread(cameraShake * 0.65);
    cameraShake *= Math.exp(-7 * deltaSeconds);
  }
  const lookTarget = frameAt(player.progress + 24, player.lateral * 0.78, 1.15);
  camera.lookAt(lookTarget.position);
  const targetFov = 63 + speedRatio * 15 + (now < player.boostUntil ? 5 : 0);
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-4 * deltaSeconds));
  camera.updateProjectionMatrix();
}

function updateEngineAudio() {
  if (!audioContext || !engineOscillator || !engineGain) return;
  const active = gameState === "racing" || gameState === "countdown";
  const targetFrequency = 52 + Math.abs(player.speed) * 2.35;
  engineOscillator.frequency.setTargetAtTime(targetFrequency, audioContext.currentTime, 0.06);
  engineGain.gain.setTargetAtTime(
    muted || !active ? 0 : 0.018 + Math.abs(player.speed) / 69 * 0.026,
    audioContext.currentTime,
    0.08,
  );
}

function updateEnvironmentDetails(now, deltaSeconds) {
  for (const beacon of animatedDetails.beacons) {
    const pulse = 0.72 + Math.max(0, Math.sin(now * 3.2 + beacon.phase)) * 0.65;
    beacon.mesh.scale.setScalar(beacon.baseScale * pulse);
  }
  for (const ring of animatedDetails.rings) {
    ring.mesh.rotation.z += deltaSeconds * 0.45;
    ring.mesh.position.y = 7.4 + Math.sin(now * 1.3 + ring.phase) * 0.35;
    ring.mesh.material.opacity = 0.42 + Math.sin(now * 2 + ring.phase) * 0.16;
  }
  if (animatedDetails.rain) {
    const positions = animatedDetails.rain.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      let y = positions.getY(i) - animatedDetails.rainSpeeds[i] * deltaSeconds;
      if (y < 0) y = 130;
      positions.setY(i, y);
    }
    positions.needsUpdate = true;
  }
}

function animate() {
  requestAnimationFrame(animate);
  const nowMs = performance.now();
  const now = nowMs / 1000;
  const deltaSeconds = Math.min((nowMs - lastFrameTime) / 1000, 0.033);
  lastFrameTime = nowMs;

  if (gameState === "countdown") {
    const remaining = countdownEndsAt - now;
    centerMessage.textContent = remaining > 0.25 ? String(Math.ceil(remaining - 0.2)) : "GO!";
    if (remaining <= 0) {
      gameState = "racing";
      raceStartedAt = now;
      window.setTimeout(() => {
        if (gameState === "racing") centerMessage.textContent = "";
      }, 650);
      beep(990, 0.22, "triangle", 0.12);
    }
  }

  if (gameState === "racing") {
    updatePlayer(deltaSeconds, now);
    for (const racer of racers) {
      if (!racer.isPlayer) updateAi(racer, deltaSeconds, now);
    }
    updateCarCollisions(now);
    updatePowerupPads(now, deltaSeconds);
    updateEntities(now, deltaSeconds);

    if (player.progress >= TRACK_LENGTH * LAPS) finishRace();
    if (now > messageUntil) raceMessage.textContent = "";
    updateHud();
  } else if (gameState !== "paused") {
    updatePowerupPads(now, deltaSeconds);
    updateEntities(now, deltaSeconds);
  }

  updateRacerMeshes(now, deltaSeconds);
  updateEnvironmentDetails(now, deltaSeconds);
  updateCamera(deltaSeconds, now);
  updateEngineAudio();
  renderer.render(scene, camera);
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
    event.preventDefault();
  }
  if (event.repeat) {
    keys.add(key);
    return;
  }
  keys.add(key);

  if (key === "f") firePlayerPowerup(1);
  if (key === "g") firePlayerPowerup(-1);
  if (key === "q" && player.inventory.length > 1) {
    player.inventory.push(player.inventory.shift());
    updateHud();
    showRaceMessage(`${POWERUPS[player.inventory[0]].name} selected`);
  }
  if (key === "r" && gameState === "racing") {
    player.lateral = 0;
    player.speed = Math.min(player.speed, 12);
    player.spinUntil = 0;
    showRaceMessage("Car reset");
  }
  if (key === "m") {
    muted = !muted;
    showRaceMessage(muted ? "Sound muted" : "Sound on");
  }
  if (key === "p" || key === "escape") {
    if (gameState === "racing") {
      gameState = "paused";
      centerMessage.textContent = "PAUSED";
    } else if (gameState === "paused") {
      gameState = "racing";
      centerMessage.textContent = "";
      lastFrameTime = performance.now();
    }
  }
  if (key === "enter" && (gameState === "menu" || gameState === "finished")) {
    startRace();
  }
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});
window.addEventListener("blur", () => keys.clear());
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

startButton.addEventListener("click", startRace);
restartButton.addEventListener("click", startRace);

resetRace();
animate();
