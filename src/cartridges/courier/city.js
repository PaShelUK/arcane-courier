import * as THREE from 'three';
import { NIGHT } from './palette.js';

const ROWS = 28;
const COLS = 19;
const SPACING = 6.4;
const BEHIND = 5; // rows kept behind the courier so nothing vanishes in view
const PUFFS = 5;
const LANDMARK_EVERY = 96;

export const FLIGHT_X = (z) => Math.sin(z * 0.021) * 7 + Math.sin(z * 0.0087 + 1) * 6;
const landmarkX = (k) => FLIGHT_X(-k * LANDMARK_EVERY) + (k % 2 ? 15 : -15);

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function slateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const rnd = mulberry(7);
  g.fillStyle = '#26282c';
  g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 8; col++) {
      const x = col * 32 + (row % 2) * 16, y = row * 32;
      const v = 105 + rnd() * 120, drop = rnd() * 4;
      const grad = g.createLinearGradient(0, y, 0, y + 31);
      grad.addColorStop(0, `rgb(${v * 0.5},${v * 0.5},${v * 0.52})`);
      grad.addColorStop(1, `rgb(${v},${v},${v})`);
      g.fillStyle = grad;
      g.beginPath();
      g.roundRect(x + 1, y - 4, 30, 32 + drop, [0, 0, 9, 9]);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Unit gable roof with a bell-cast sweep: 1 wide, 1 deep, 1 high, base at y=0, ridge along z. */
function gable() {
  const side = [[0.5, 0], [0.36, 0.17], [0.2, 0.5], [0, 1]];
  const pos = [], uv = [];
  const quad = (a, b, va, vb, s) => {
    const p = [[a[0] * s, a[1], 0.5], [a[0] * s, a[1], -0.5], [b[0] * s, b[1], -0.5], [b[0] * s, b[1], 0.5]];
    const t = [[0, va], [2, va], [2, vb], [0, vb]];
    for (const i of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...p[i]); uv.push(...t[i]); }
  };
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) quad(side[i], side[i + 1], i * 0.5, i * 0.5 + 0.5, s);
  for (const z of [0.46, -0.46]) for (let i = 0; i < 3; i++) {
    const [a, b] = [side[i], side[i + 1]];
    const p = [[-a[0], a[1], z], [a[0], a[1], z], [b[0], b[1], z], [-b[0], b[1], z]];
    for (const k of z > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...p[k]); uv.push(0.06, 0.02); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** A swept witch-hat spire, unit sized. */
function spire() {
  const g = new THREE.LatheGeometry([[0.78, 0], [0.5, 0.14], [0.3, 0.42], [0.12, 0.74], [0.001, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 8);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2.5);
  return g;
}

export function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.42)');
  grad.addColorStop(0.6, 'rgba(255,255,255,.09)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Walls draw their own brick, timber and framed windows in the shader, so a thousand windows cost no extra geometry. */
function wallMaterial() {
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; flat varying vec3 vSize, vFace; flat varying float vSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vAt = position * vSize; vFace = normal; vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 437.5);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; flat varying vec3 vSize, vFace; flat varying float vSeed;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lamp = vec3(0.0);
        if (abs(vFace.y) < 0.5) {
          bool sideways = abs(vFace.x) > 0.5;
          float wide = sideways ? vSize.z : vSize.x, u = (sideways ? vAt.z : vAt.x) + wide * 0.5, down = vSize.y - vAt.y;
          vec2 brick = vec2(u * 2.6 + mod(floor(vAt.y * 5.0), 2.0) * 0.5, vAt.y * 5.0);
          float fade = 1.0 - smoothstep(0.1, 0.5, fwidth(vAt.y * 5.0));
          vec2 joint = smoothstep(vec2(0.0), vec2(0.06, 0.14), fract(brick));
          diffuseColor.rgb *= 1.0 + fade * ((0.7 + 0.6 * h21(floor(brick) + vSeed)) * joint.x * joint.y - 1.0);
          float cells = max(1.0, floor(wide / 1.35));
          vec2 g = vec2(u / wide * cells, down / 1.75);
          vec2 id = floor(g), q = fract(g) - 0.5;
          q.x *= wide / cells; q.y *= 1.75;
          if (vSeed > 0.55) { // half-timbered house
            float beam = max(smoothstep(0.09, 0.07, abs(abs(q.y) - 0.875)), smoothstep(0.08, 0.06, abs(abs(q.x) - wide / cells * 0.5)));
            diffuseColor.rgb = mix(diffuseColor.rgb * 1.7, vec3(0.018, 0.013, 0.011), beam);
          }
          float arch = q.y < -0.28 ? length(vec2(q.x, (q.y + 0.28) * 1.1)) - 0.33 : abs(q.x) - 0.33; // rounded head
          float pane = max(arch, abs(q.y) - 0.62);
          float aa = fwidth(u) + 0.01;
          float glass = smoothstep(aa, -aa, pane + 0.05), frame = smoothstep(aa, -aa, pane) - glass;
          float bars = max(smoothstep(0.035 + aa, 0.03, abs(q.x)), smoothstep(0.035 + aa, 0.03, abs(abs(q.y + 0.02) - 0.2)));
          float r = h21(id + vSeed * 91.0 + (sideways ? 7.0 : 0.0) + vFace.x + vFace.z * 3.0);
          float on = step(0.52, r) * step(0.35, down) ;
          vec3 hue = r > 0.965 ? vec3(0.25, 1.5, 1.2) : mix(vec3(1.5, 0.5, 0.11), vec3(1.9, 1.05, 0.38), fract(r * 37.0));
          float body = 0.55 + 0.75 * smoothstep(0.7, -0.3, q.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.07, 0.055), frame);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.02, 0.03), glass);
          lamp = hue * on * glass * (1.0 - bars * 0.85) * body * (0.45 + fract(r * 91.0) * 1.0);
          lamp += hue * on * exp(-max(pane, 0.0) * 5.5) * 0.045; // spill on the brick
          lamp += vec3(0.5, 0.2, 0.05) * exp(-vAt.y * 0.5) * 0.3; // street lamps below
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp;');
  };
  return mat;
}

function clockFace() {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = c.getContext('2d');
  g.translate(128, 128);
  const grad = g.createRadialGradient(0, 0, 10, 0, 0, 125);
  grad.addColorStop(0, '#fff0c0'); grad.addColorStop(0.7, '#ffc060'); grad.addColorStop(1, '#c86a18');
  g.fillStyle = grad; g.beginPath(); g.arc(0, 0, 124, 0, 7); g.fill();
  g.strokeStyle = g.fillStyle = '#1a0d06'; g.lineWidth = 9;
  g.beginPath(); g.arc(0, 0, 120, 0, 7); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 84, 0, 7); g.stroke();
  for (let i = 0; i < 12; i++) { g.save(); g.rotate(i * Math.PI / 6); g.fillRect(-5, -114, 10, 26); g.restore(); }
  for (const [a, l, w] of [[-0.9, 58, 13], [1.9, 92, 8]]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-w, 12); g.lineTo(0, -l); g.lineTo(w, 12); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** An endless rooftop grid. Each row is seeded by its index, and rows left behind are rebuilt ahead. */
export class City {
  #first = null;
  #m = new THREE.Matrix4();
  #q = new THREE.Quaternion();
  #e = new THREE.Euler();
  #p = new THREE.Vector3();
  #s = new THREE.Vector3();
  #c = new THREE.Color();
  time = { value: 0 };

  constructor(scene) {
    const n = ROWS * COLS;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const wall = wallMaterial();
    const brick = new THREE.MeshLambertMaterial();
    const slate = new THREE.MeshStandardMaterial({ map: slateTexture(), bumpMap: slateTexture(), bumpScale: 2.2, roughness: 0.34, metalness: 0.3, envMapIntensity: 1.5 });
    const glow = new THREE.MeshBasicMaterial({
      map: glowTexture(), color: 0xff9a3c, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });

    const batch = (geo, mat, count, casts) => {
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = casts;
      scene.add(mesh);
      return mesh;
    };
    this.walls = batch(box, wall, n, true);
    this.roofs = batch(gable(), slate, n, true);
    this.chimneys = batch(box, brick, n * 2, true);
    this.pots = batch(new THREE.CylinderGeometry(0.5, 0.65, 1, 6).translate(0, 0.5, 0), brick, n * 4, false);
    this.spires = batch(spire(), slate, n, true);
    this.dormers = batch(box, wall, n, true);
    this.dormerRoofs = batch(gable(), slate, n, true);
    this.lamps = batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow, n, false);

    // Chimney smoke: billboards that rise and fade entirely in the vertex shader.
    const smokeGeo = new THREE.InstancedBufferGeometry();
    smokeGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    smokeGeo.setIndex([0, 1, 2, 0, 2, 3]);
    smokeGeo.instanceCount = n * PUFFS;
    this.smokeAt = new THREE.InstancedBufferAttribute(new Float32Array(n * PUFFS * 4), 4);
    smokeGeo.setAttribute('from', this.smokeAt);
    this.smoke = new THREE.Mesh(smokeGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: this.time, map: { value: glow.map }, tint: { value: new THREE.Color(NIGHT.mist).multiplyScalar(0.55) } },
      vertexShader: `attribute vec4 from; uniform float time; varying vec2 vUv; varying float vA;
        void main() {
          float age = fract(time * 0.16 + from.w);
          vec3 c = from.xyz + vec3(age * 2.4 + sin(age * 7.0 + from.x) * 0.35, age * 5.5, age * 0.8);
          vec4 v = viewMatrix * vec4(c, 1.0);
          v.xy += position.xy * (0.45 + age * 1.9);
          vUv = position.xy * 0.5 + 0.5;
          vA = from.y > 0.0 ? sin(age * 3.14) * (1.0 - age) * 0.55 * smoothstep(5.0, 14.0, -v.z) * (1.0 - smoothstep(60.0, 110.0, -v.z)) : 0.0;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: 'uniform sampler2D map; uniform vec3 tint; varying vec2 vUv; varying float vA; void main() { gl_FragColor = vec4(tint, texture2D(map, vUv).a * vA); }',
    }));
    this.smoke.frustumCulled = false;
    scene.add(this.smoke);

    this.landmarks = [0, 1].map(() => this.#clockTower(scene, slate));
  }

  #clockTower(scene, slate) {
    const g = new THREE.Group();
    const stone = new THREE.MeshLambertMaterial({ color: 0x2c2a30 }), face = new THREE.MeshBasicMaterial({ map: clockFace() });
    face.color.setScalar(1.25);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = mat !== face; g.add(m); return m; };
    add(new THREE.BoxGeometry(7, 24, 7), stone, 0, 12, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      add(new THREE.BoxGeometry(1.3, 27, 1.3), stone, x * 3.4, 13.5, z * 3.4);
      const s = add(spire(), slate, x * 3.4, 27, z * 3.4); s.scale.set(1.3, 3.6, 1.3);
    }
    for (const y of [14.6, 23.6]) add(new THREE.BoxGeometry(8, 0.7, 8), stone, 0, y, 0);
    for (const a of [0, 1, 3]) {
      const f = add(new THREE.CircleGeometry(2.7, 32), face, Math.sin(a * Math.PI / 2) * 3.56, 19.1, Math.cos(a * Math.PI / 2) * 3.56);
      f.rotation.y = a * Math.PI / 2;
    }
    const top = add(spire(), slate, 0, 23.9, 0); top.scale.set(6, 15, 6);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff9a3c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 }));
    halo.position.set(0, 19, 4.5); halo.scale.setScalar(14);
    g.add(halo);
    scene.add(g);
    return g;
  }

  #put(mesh, i, x, y, z, sx, sy, sz, ry = 0, color) {
    this.#q.setFromEuler(this.#e.set(0, ry, 0));
    mesh.setMatrixAt(i, this.#m.compose(this.#p.set(x, y, z), this.#q, this.#s.set(sx, sy, sz)));
    if (color) mesh.setColorAt(i, color);
  }

  #buildRow(row) {
    const rnd = mulberry(row * 7919 + 13);
    const slot = ((row % ROWS) + ROWS) % ROWS;
    const rowZ = -row * SPACING;
    const centre = Math.round(FLIGHT_X(rowZ) / SPACING);

    for (let col = 0; col < COLS; col++) {
      const i = slot * COLS + col;
      const x = (col - (COLS >> 1) + centre) * SPACING + (rnd() - 0.5) * 1.6;
      const z = rowZ + (rnd() - 0.5) * 1.6;
      const off = Math.abs(x - FLIGHT_X(z));
      const nearPath = off < 8;
      const mark = Math.round(-z / LANDMARK_EVERY), toMark = z + mark * LANDMARK_EVERY; // how far this side of the clock tower
      const clear = Math.hypot(x - landmarkX(mark), toMark) > 6.5;
      const blocksClock = toMark > 0 && toMark < 40 && Math.sign(x - FLIGHT_X(z)) === (mark % 2 ? 1 : -1);
      const tower = off > 11 && !blocksClock && rnd() < 0.19;
      const w = tower ? 2.8 + rnd() * 1 : 4 + rnd() * 2;
      const d = tower ? w : 4 + rnd() * 2.2;
      // Roofs climb away from the flight path, so the rider runs along a valley.
      const h = tower ? 13 + rnd() * 7 : 5 + rnd() * (nearPath ? 3 : 6) + Math.min(off, 30) * 0.16;
      const turned = rnd() < 0.5;
      const roofH = tower ? 0 : 2.3 + rnd() * 2.2;
      const tint = 0.05 + rnd() * 0.07;

      this.#put(this.walls, i, x, 0, z, w * +clear, h, d * +clear, 0, this.#c.setRGB(tint * (1.15 + rnd() * 0.5), tint * 1.05, tint));
      const slate = 0.15 + rnd() * 0.17;
      this.#c.setRGB(slate * (0.77 + rnd() * 0.36), slate, slate * 1.35);
      this.#put(this.roofs, i, x, h, z, ((turned ? d : w) + 0.8) * +(!tower && clear), roofH, ((turned ? w : d) + 0.6) * +(!tower && clear), turned ? Math.PI / 2 : 0, this.#c);
      this.#put(this.spires, i, x, h, z, w * +(tower && clear), (6 + rnd() * 4) * +tower, w * +(tower && clear), 0, this.#c);

      const dormer = clear && !tower && turned && rnd() < 0.75; // ridge across the view, so the dormer faces the rider
      const dx = x + (rnd() - 0.5) * w * 0.4, dz = z + d * 0.27;
      this.#put(this.dormerRoofs, i, dx, h + 1.5, dz, 1.75 * dormer, 0.9 * dormer, 1.9 * dormer, 0, this.#c);
      this.#put(this.dormers, i, dx, h - 0.35, dz, 1.36 * dormer, 1.9 * dormer, 1.5 * dormer, 0, this.#c.setRGB(0.09, 0.065, 0.05));

      for (let k = 0; k < 2; k++) {
        const on = clear && !tower && rnd() < 0.75;
        const cx = x + (k ? 0.32 : -0.32) * w;
        const cz = z + (rnd() - 0.5) * d * 0.6;
        const top = roofH + 0.4 + rnd() * 1.1;
        this.#put(this.chimneys, i * 2 + k, cx, h, cz, 0.62 * on, top * on, 0.95 * on, 0, this.#c.setRGB(0.1, 0.06, 0.05));
        for (let p = 0; p < 2; p++) this.#put(this.pots, (i * 2 + k) * 2 + p, cx, h + top, cz + (p ? 0.24 : -0.24), 0.3 * on, (0.45 + p * 0.2) * on, 0.3 * on, 0, this.#c.setRGB(0.2, 0.09, 0.05));
        if (k) for (let p = 0; p < PUFFS; p++) this.smokeAt.setXYZW(i * PUFFS + p, cx, on && rnd() < 0.9 && i % 3 === 0 ? h + top + 0.6 : -50, cz, p / PUFFS + (i % 7) * 0.1);
      }

      const lamp = (4 + rnd() * 5) * (rnd() < 0.7);
      this.#put(this.lamps, i, x + SPACING / 2, 1.2, z + SPACING / 2, lamp, 1, lamp);
    }
  }

  update(z, dt = 0) {
    this.time.value += dt;
    const ahead = Math.ceil((-z - 12) / LANDMARK_EVERY);
    this.landmarks.forEach((g, i) => {
      const k = ahead + ((i - ahead) % 2 + 2) % 2, at = -k * LANDMARK_EVERY;
      g.position.set(landmarkX(k), 0, at);
    });
    const first = Math.floor(-z / SPACING) - BEHIND;
    if (first === this.#first) return;
    const from = this.#first === null || first - this.#first > ROWS ? first : this.#first + ROWS;
    for (let row = from; row < first + ROWS; row++) this.#buildRow(row);
    this.#first = first;
    this.smokeAt.needsUpdate = true;
    for (const mesh of [this.walls, this.roofs, this.chimneys, this.pots, this.spires, this.dormers, this.dormerRoofs, this.lamps]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
