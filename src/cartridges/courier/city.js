import * as THREE from 'three';
import { NIGHT, NEON } from './palette.js';
import { signAtlas, bladeCell, panelCell, signColour, advert } from './signs.js';

const ROWS = 24;
const COLS = 17;
const SPACING = 8;
const BEHIND = 4; // rows kept behind the rider so nothing vanishes in view
const LANDMARK_EVERY = 112;
const CANYON = 7.5; // clear space either side of the flight path
const CARS = 44;
const CAR_RANGE = 170;
// [metres right of the flight path, height, speed]; negative speeds come towards the rider
const LANES = [[-2.6, 5, -13], [2.6, 5.5, 9], [-4.2, 9, -19], [4.4, 9.5, 14], [-5, 29, -22], [5.5, 31, 17]];

export const FLIGHT_X = (z) => Math.sin(z * 0.021) * 7 + Math.sin(z * 0.0087 + 1) * 6;
const landmarkX = (k) => FLIGHT_X(-k * LANDMARK_EVERY) + (k % 2 ? 16 : -16);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

/** Walls draw their own windows and light strips in the shader, so thousands of lit rooms cost no extra geometry. */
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
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        vec3 neon(float k) { return k < 0.34 ? vec3(1.0, 0.07, 0.3) : k < 0.67 ? vec3(0.05, 0.75, 1.0) : k < 0.85 ? vec3(0.5, 0.15, 1.0) : vec3(1.0, 0.7, 0.1); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lamp = vec3(0.0);
        float kind = fract(vSeed * 7.0), down = vSize.y - vAt.y;
        if (abs(vFace.y) < 0.5) {
          bool sideways = abs(vFace.x) > 0.5;
          float wide = sideways ? vSize.z : vSize.x, u = (sideways ? vAt.z : vAt.x) + wide * 0.5;
          float cells = max(1.0, floor(wide / (kind < 0.7 ? 0.95 : 0.6)));
          vec2 g = vec2(u / wide * cells, down / 1.45), id = floor(g), q = fract(g), px = fwidth(g) + 0.001;
          // Three kinds of block: separate windows, unbroken bands of glass, tall slots between fins
          vec2 gap = kind < 0.4 ? vec2(0.16, 0.24) : kind < 0.7 ? vec2(0.02, 0.3) : vec2(0.27, 0.05);
          vec2 edge = smoothstep(gap - px, gap + px, q) * smoothstep(gap - px, gap + px, 1.0 - q);
          float glass = edge.x * edge.y;
          float room = h21(vec2(kind < 0.4 ? id.x : floor(id.x / 3.0), id.y) + vSeed * 91.0 + vFace.x * 3.0 + vFace.z * 7.0);
          float on = step(0.7, room) * step(0.3, down);
          vec3 hue = vSeed < 0.45 ? vec3(1.25, 0.66, 0.28) : vSeed < 0.8 ? vec3(0.42, 0.8, 1.05) : vec3(0.95, 0.5, 0.75);
          float odd = fract(room * 57.0);
          if (odd > 0.86) hue = neon(fract(odd * 31.0)) * 1.3;
          float bright = 0.12 + pow(fract(room * 113.0), 2.0) * 0.75;
          diffuseColor.rgb *= 0.85 + 0.3 * h21(vec2(id.y, vSeed)); // stained floors
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008, 0.01, 0.02), glass);
          vec3 sharp = hue * on * glass * bright * (0.65 + 0.35 * q.y);
          float far = smoothstep(0.35, 1.0, max(px.x, px.y)); // distant windows melt into an even glow
          lamp = mix(sharp, hue * 0.12, far);
          float strip = min(u, wide - u);
          float aa = fwidth(u) + 0.01;
          if (kind > 0.72) lamp += neon(fract(vSeed * 23.0)) * 0.9 * (1.0 - smoothstep(0.035, 0.035 + aa, strip)) * min(1.0, 0.05 / aa);
          lamp += mix(vec3(0.5, 0.05, 0.22), vec3(0.03, 0.3, 0.42), step(0.5, fract(vSeed * 13.0))) * exp(-vAt.y * 0.28) * 0.3; // street glow
        }
        if (kind > 0.3 && kind < 0.75) { // lit roof edge
          vec2 rim = vec2(vSize.x, vSize.z) * 0.5 - abs(vAt.xz);
          float lip = abs(vFace.y) < 0.5 ? down : min(rim.x, rim.y), aa = fwidth(lip) + 0.01;
          lamp += neon(fract(vSeed * 41.0)) * 0.95 * (1.0 - smoothstep(0.05, 0.05 + aa, lip)) * min(1.0, 0.07 / aa);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp;');
  };
  return mat;
}

/** Each sign picks its picture from the shared atlas; a few have a tired tube that dips now and then. */
function signMaterial(time) {
  const mat = new THREE.MeshBasicMaterial({ map: signAtlas() });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 cell; uniform float time; varying float vDip;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = cell.xy + uv * cell.zw;
        float tired = fract(instanceMatrix[3].z * 0.37);
        vDip = ${calm.matches ? '1.0' : 'tired > 0.9 ? 0.72 + 0.28 * sin(time * 2.6 + tired * 90.0) : 1.0'};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDip;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vDip;');
  };
  return mat;
}

/** A hover car pointing along -z: a low wedge with a cabin. */
function carGeometry() {
  const side = new THREE.Shape([[-1.5, 0], [-1.4, 0.3], [-0.6, 0.42], [-0.15, 0.75], [0.75, 0.75], [1.4, 0.45], [1.5, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(side, { depth: 1.1, bevelEnabled: false }).translate(0, 0, -0.55).rotateY(-Math.PI / 2);
}

/** An endless city. Each row is seeded by its index, and rows left behind are rebuilt ahead. */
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
    const metal = new THREE.MeshLambertMaterial();
    const glow = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false });

    const batch = (geo, mat, count) => {
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    this.walls = batch(box, wallMaterial(), n * 2);
    this.units = batch(box, metal, n * 3); // rooftop plant, and one mast each
    const signGeo = new THREE.PlaneGeometry(1, 1);
    this.cells = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 4), 4);
    signGeo.setAttribute('cell', this.cells);
    this.signs = batch(signGeo, signMaterial(this.time), n * 2);
    this.glows = batch(new THREE.PlaneGeometry(1, 1), glow, n * 3); // one per sign, and a mast beacon
    this.pools = batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow, n); // light on the wet street

    this.cars = batch(carGeometry(), new THREE.MeshStandardMaterial({ color: 0x14121c, metalness: 0.7, roughness: 0.3 }), CARS);
    this.carLights = batch(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow.map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), CARS * 2);

    this.landmarks = [true, false].map((pizza) => this.#adTower(scene, pizza));
  }

  #adTower(scene, pizza) {
    const g = new THREE.Group();
    const steel = new THREE.MeshLambertMaterial({ color: 0x0d0c16 });
    const screen = new THREE.MeshBasicMaterial({ map: advert(pizza) });
    screen.color.setScalar(1.15);
    const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(pizza ? '#ff5a1f' : NEON[0]).multiplyScalar(1.8) });
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    add(new THREE.BoxGeometry(10, 40, 9), steel, 0, 20, 0);
    add(new THREE.BoxGeometry(6, 12, 6), steel, 0, 46, 0);
    add(new THREE.BoxGeometry(0.4, 16, 0.4), steel, 0, 58, 0);
    add(new THREE.PlaneGeometry(9, 15.75), screen, 0, 27, 4.6);
    for (const x of [-4.95, 4.95]) add(new THREE.BoxGeometry(0.14, 40, 0.14), trim, x, 20, 4.55);
    for (const y of [40, 52]) add(new THREE.BoxGeometry(y === 40 ? 10.2 : 6.2, 0.16, y === 40 ? 9.2 : 6.2), trim, 0, y, 0);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: pizza ? 0xff5a1f : 0xe0267a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3 }));
    halo.position.set(0, 27, 5.5); halo.scale.set(26, 32, 1);
    g.add(halo);
    scene.add(g);
    return g;
  }

  #put(mesh, i, x, y, z, sx, sy, sz, color, ry = 0) {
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
      const z = rowZ + (rnd() - 0.5) * 1.6, path = FLIGHT_X(z);
      let x = (col - (COLS >> 1) + centre) * SPACING + (rnd() - 0.5) * 2;
      const side = Math.sign(x - path) || 1;
      const w = 4.6 + rnd() * 3, d = 5 + rnd() * 2.6;
      const lane = CANYON + rnd() * 1.6;
      const lining = Math.abs(x - path) < lane + w / 2; // pushed back, so these blocks line the canyon
      if (lining) x = path + side * (lane + w / 2);
      const off = Math.abs(x - path);

      const mark = Math.round(-z / LANDMARK_EVERY), toMark = z + mark * LANDMARK_EVERY; // how far this side of the advert tower
      const clear = Math.abs(x - landmarkX(mark)) > 5 + w / 2 || Math.abs(toMark) > 4.5 + d / 2;
      const blocksAd = toMark > 0 && toMark < 56 && side === (mark % 2 ? 1 : -1) && off < 30;
      const tower = !blocksAd && rnd() < (lining ? 0.16 : 0.24);
      const h = blocksAd ? 7 + rnd() * 6 : lining ? 7 + rnd() * 10 + tower * 16 : 11 + rnd() * 11 + Math.min(off, 50) * 0.25 + tower * (12 + rnd() * 16);

      const tint = 0.03 + rnd() * 0.05;
      const grey = this.#c.setRGB(tint, tint * 0.95, tint * 1.5);
      this.#put(this.walls, i * 2, x, 0, z, w * clear, h, d * clear, grey);
      const step = clear && rnd() < 0.45, stepH = 2.5 + rnd() * 7;
      this.#put(this.walls, i * 2 + 1, x + (rnd() - 0.5) * w * 0.2, h, z - d * 0.1, w * 0.62 * step, stepH * (blocksAd ? 0.3 : 1), d * 0.6 * step, grey);

      for (let k = 0; k < 2; k++) this.#put(this.units, i * 3 + k, x + (k ? 0.3 : -0.28) * w, h, z + d * (0.2 + rnd() * 0.18), (0.7 + rnd()) * clear, 0.5 + rnd() * 1.1, (0.7 + rnd()) * clear, this.#c.setRGB(0.07, 0.065, 0.09));
      const mast = clear && rnd() < 0.4, top = h + (step ? stepH * (blocksAd ? 0.3 : 1) : 0), mastH = 2.5 + rnd() * 5;
      this.#put(this.units, i * 3 + 2, x, top, z - d * 0.1, 0.12 * mast, mastH, 0.12 * mast, this.#c.setRGB(0.05, 0.05, 0.07));
      this.#put(this.glows, n3(i, 2), x, top + mastH, z - d * 0.1 + 0.1, 1.1 * mast, 1.1 * mast, 1, this.#c.setRGB(3, 0.15, 0.1));

      // First slot: a blade hanging out over the canyon. Second slot: a panel on the front wall or standing on the roof.
      for (let k = 0; k < 2; k++) {
        const blade = k === 0, pick = Math.floor(rnd() * 16);
        const on = clear && (blade ? lining && rnd() < 0.8 : rnd() < 0.5);
        const size = blade ? 1.45 + rnd() * 0.5 : Math.min(w * 0.8, 3.2 + rnd() * 2);
        const sw = size * on, sh = (blade ? size * 4 : size / 2) * on;
        const sx = blade ? x - side * (w / 2 + size / 2 + 0.1) : x;
        const sz = blade ? z + (rnd() - 0.2) * d * 0.5 : z + d / 2 + 0.06;
        const sy = blade ? Math.max(sh / 2 + 2, h - sh / 2 - 0.5 - rnd() * 3) : rnd() < 0.4 ? h + size / 4 + 0.25 : h - 1.2 - size / 4 - rnd() * 3;
        const s = i * 2 + k;
        this.#put(this.signs, s, sx, sy, sz, sw, sh, 1, this.#c.setScalar(0.8 + rnd() * 0.5));
        this.cells.setXYZW(s, ...(blade ? bladeCell(pick) : panelCell(pick)));
        this.#put(this.glows, n3(i, k), sx, sy, sz + 0.12, sw * (blade ? 4 : 1.9), sh * (blade ? 1.5 : 2.6), 1, this.#c.set(signColour(blade, pick)));
      }

      const pool = (6 + rnd() * 8) * (rnd() < 0.8);
      this.#put(this.pools, i, lining ? path + side * rnd() * CANYON : x + SPACING / 2, 0.3, z, pool * 0.6, 1, pool, this.#c.set(NEON[Math.floor(rnd() * NEON.length)]));
    }
  }

  /** Traffic loops through a stretch of sky around the rider, appearing and leaving inside the smog. */
  #drive(z) {
    for (let i = 0; i < CARS; i++) {
      const [right, y, speed] = LANES[i % LANES.length];
      const along = -speed * this.time.value + i * 61.7 - z + CAR_RANGE - 30;
      const cz = z - CAR_RANGE + 30 + (((along % CAR_RANGE) + CAR_RANGE) % CAR_RANGE);
      const cx = FLIGHT_X(cz) + right + Math.sin(i * 5.1) * 0.7, cy = y + Math.sin(i * 3.7) * 0.8;
      const turn = -Math.atan((FLIGHT_X(cz - 1) - FLIGHT_X(cz + 1)) / 2);
      const away = speed > 0;
      this.#put(this.cars, i, cx, cy, cz, 1, 1, 1, null, turn + (away ? 0 : Math.PI));
      this.#c.setRGB(...(away ? [3, 0.12, 0.16] : [1.6, 1.9, 2.4]));
      for (const s of [0, 1]) this.#put(this.carLights, i * 2 + s, cx + (s ? 0.42 : -0.42), cy + 0.28, cz + 1.56, 0.95, 0.7, 1, this.#c);
    }
    this.cars.instanceMatrix.needsUpdate = this.carLights.instanceMatrix.needsUpdate = this.carLights.instanceColor.needsUpdate = true;
  }

  update(z, dt = 0) {
    this.time.value += dt;
    this.#drive(z);
    const ahead = Math.ceil((-z - 12) / LANDMARK_EVERY);
    this.landmarks.forEach((g, i) => {
      const k = ahead + ((i - ahead) % 2 + 2) % 2;
      g.position.set(landmarkX(k), 0, -k * LANDMARK_EVERY);
    });
    const first = Math.floor(-z / SPACING) - BEHIND;
    if (first === this.#first) return;
    const from = this.#first === null || first - this.#first > ROWS ? first : this.#first + ROWS;
    for (let row = from; row < first + ROWS; row++) this.#buildRow(row);
    this.#first = first;
    this.cells.needsUpdate = true;
    for (const mesh of [this.walls, this.units, this.signs, this.glows, this.pools]) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }
}

const n3 = (building, k) => building * 3 + k;
