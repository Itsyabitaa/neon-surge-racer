import * as THREE from "three";

// Pooled GPU particle system: one draw call for every spark, trail and burst.
export class Particles {
  constructor(max = 6000) {
    this.max = max;
    this.cursor = 0;
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.alphas = new Float32Array(max);
    this.sizes = new Float32Array(max);
    this.velocity = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.color = new THREE.Color();

    const geometry = new THREE.BufferGeometry();
    const attr = (array, size) =>
      new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", attr(this.positions, 3));
    geometry.setAttribute("pcolor", attr(this.colors, 3));
    geometry.setAttribute("alpha", attr(this.alphas, 1));
    geometry.setAttribute("psize", attr(this.sizes, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: `
        attribute vec3 pcolor;
        attribute float alpha;
        attribute float psize;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = pcolor;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(96.0, psize * uScale / max(0.1, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          if (vAlpha <= 0.001 || a <= 0.001) discard;
          gl_FragColor = vec4(vColor * (1.0 + a), a * vAlpha);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setScale(camera, renderer) {
    const height = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    this.material.uniforms.uScale.value =
      height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }

  emit(x, y, z, vx, vy, vz, hex, life, size, gravity = 10, grow = 0, drag = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.velocity[i3] = vx;
    this.velocity[i3 + 1] = vy;
    this.velocity[i3 + 2] = vz;
    this.color.setHex(hex);
    this.colors[i3] = this.color.r;
    this.colors[i3 + 1] = this.color.g;
    this.colors[i3 + 2] = this.color.b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.gravity[i] = gravity;
    this.baseSize[i] = size;
    this.sizes[i] = size;
    this.alphas[i] = 1;
    this.grow[i] = grow;
    this.drag[i] = drag;
  }

  burst(position, hex, count = 20, speed = 8, size = 0.35, life = 0.7, up = 4, gravity = 12) {
    for (let n = 0; n < count; n += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const s = speed * (0.35 + Math.random() * 0.65);
      this.emit(
        position.x,
        position.y,
        position.z,
        Math.sin(phi) * Math.cos(theta) * s,
        Math.abs(Math.cos(phi)) * s * 0.6 + up * Math.random(),
        Math.sin(phi) * Math.sin(theta) * s,
        hex,
        life * (0.5 + Math.random() * 0.5),
        size * (0.6 + Math.random() * 0.8),
        gravity,
      );
    }
  }

  ring(position, hex, count, speed, size, life) {
    for (let n = 0; n < count; n += 1) {
      const a = (n / count) * Math.PI * 2;
      this.emit(position.x, position.y, position.z, Math.cos(a) * speed, 0.5, Math.sin(a) * speed, hex, life, size, 0, 0.5, 1.5);
    }
  }

  clear() {
    this.life.fill(0);
    this.alphas.fill(0);
    this.sizes.fill(0);
    this.flag();
  }

  flag() {
    const attrs = this.points.geometry.attributes;
    attrs.position.needsUpdate = true;
    attrs.pcolor.needsUpdate = true;
    attrs.alpha.needsUpdate = true;
    attrs.psize.needsUpdate = true;
  }

  update(dt) {
    for (let i = 0; i < this.max; i += 1) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      const i3 = i * 3;
      const dragFactor = Math.exp(-this.drag[i] * dt);
      this.velocity[i3] *= dragFactor;
      this.velocity[i3 + 2] *= dragFactor;
      this.velocity[i3 + 1] = this.velocity[i3 + 1] * dragFactor - this.gravity[i] * dt;
      this.positions[i3] += this.velocity[i3] * dt;
      this.positions[i3 + 1] += this.velocity[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocity[i3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alphas[i] = t;
      this.sizes[i] = this.baseSize[i] * (1 + this.grow[i] * (1 - t));
    }
    this.flag();
  }
}
