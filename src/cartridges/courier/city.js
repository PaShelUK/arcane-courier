import * as THREE from 'three';
import { NIGHT, NEON } from './palette.js';
import { signAtlas, bladeCell, panelCell, posterCell, signColour, posterColour, advert } from './signs.js';

const ROWS = 24;
const COLS = 17;
const SPACING = 8;
const BEHIND = 4; // rows kept behind the rider so nothing vanishes in view
const LANDMARK_EVERY = 112;
const CANYON = 7.5; // clear space either side of the flight path
const CARS = 54;
const PARTS = 5; // boxes that may make up one building
const SIGNS = 3; // per building: a blade, a panel and a poster
const DECK_Y = 8; // the raised street either side of the canyon
const BRIDGE_EVERY = 9;
const CAR_RANGE = 170;
// [metres right of the flight path, height, speed]; negative speeds come towards the rider
const LANES = [[-2.6, 3.5, -13], [2.6, 4, 9], [-3.8, 12.2, -19], [3.9, 12.8, 14], [-5, 29, -22], [5.5, 30.5, 17]];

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

/**
 * Walls draw their own windows, ledges and light strips in the shader, so thousands of lit rooms cost no extra geometry.
 * Round towers use the same drawing wrapped around their outline.
 */
function wallMaterial(round = false) {
  const mat = new THREE.MeshLambertMaterial();
  if (round) mat.defines = { ROUND: '' };
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; flat varying vec3 vSize; varying vec3 vFace; flat varying float vSeed, vBase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vAt = position * vSize; vFace = normal; vBase = instanceMatrix[3].y;
        vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 437.5);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; flat varying vec3 vSize; varying vec3 vFace; flat varying float vSeed, vBase;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float line(float d, float w, float px) { return (1.0 - smoothstep(w, w + px, d)) * min(1.0, w * 1.4 / px); }
        vec3 neon(float k) { return k < 0.3 ? vec3(0.04, 0.85, 0.8) : k < 0.5 ? vec3(0.08, 0.35, 1.0) : k < 0.72 ? vec3(1.0, 0.07, 0.35) : k < 0.88 ? vec3(1.0, 0.5, 0.06) : vec3(0.1, 1.0, 0.4); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lamp = vec3(0.0);
        float kind = fract(vSeed * 7.0), down = vSize.y - vAt.y, high = vBase + vAt.y;
        if (abs(vFace.y) < 0.5) {
          #ifdef ROUND
            float wide = 3.1416 * vSize.x, u = (atan(vAt.z, abs(vAt.x)) / 3.1416 + 0.5) * wide, face = sign(vAt.x);
          #else
            bool sideways = abs(vFace.x) > 0.5;
            float wide = sideways ? vSize.z : vSize.x, u = (sideways ? vAt.z : vAt.x) + wide * 0.5, face = floor(vFace.x + 0.5) * 3.0 + floor(vFace.z + 0.5) * 7.0; // whole numbers, or rounding speckles the glass
          #endif
          // Five kinds of block: flats, hotel grid, dashes of office light, glass bands, and data screens
          bool flats = kind < 0.28, hotel = kind < 0.48, dashes = kind < 0.68, bands = kind < 0.85;
          vec2 cell = flats ? vec2(0.82, 1.15) : hotel ? vec2(0.62, 1.0) : dashes ? vec2(0.7, 0.62) : bands ? vec2(1.1, 1.3) : vec2(0.34, 0.42);
          float cells = max(1.0, floor(wide / cell.x));
          vec2 g = vec2(u / wide * cells, down / cell.y), id = floor(g), q = fract(g), px = fwidth(g) + 0.001;
          vec2 gap = flats ? vec2(0.27, 0.25) : hotel ? vec2(0.28, 0.22) : dashes ? vec2(0.07, 0.33) : bands ? vec2(0.03, 0.34) : vec2(0.05, 0.27);
          vec2 edge = smoothstep(gap - px, gap + px, q) * smoothstep(gap - px, gap + px, 1.0 - q);
          float glass = edge.x * edge.y;
          float room = h21(id + vSeed * 91.0 + face), key = fract(room * 57.0);
          // Lights gather in patches, with dark storeys between them
          float patch_ = h21(floor(id / (flats ? vec2(3.0, 4.0) : hotel ? vec2(40.0, 9.0) : dashes ? vec2(6.0, 5.0) : bands ? vec2(4.0, 1.0) : vec2(40.0, 16.0))) + vSeed * 17.0 + face);
          float share = flats ? mix(0.1, 0.5, patch_) : hotel ? step(0.3, patch_) * 0.6 : dashes ? step(0.5, patch_) * 0.85 : bands ? step(0.62, patch_) * 0.9 : step(0.55, patch_) * 0.8;
          float on = step(room, share) * step(0.25, down);
          float tone = fract(vSeed * 29.0);
          vec3 hue = flats ? vec3(1.5, 0.78, 0.16) : hotel ? (tone < 0.55 ? vec3(0.95, 0.98, 0.9) : vec3(1.2, 0.26, 0.34)) : dashes ? (tone < 0.6 ? vec3(0.1, 1.0, 0.85) : vec3(1.35, 0.6, 0.14)) : bands ? (tone < 0.5 ? vec3(1.3, 0.72, 0.25) : vec3(0.3, 0.75, 1.2)) : vec3(0.55, 0.85, 1.35);
          if (flats && key > 0.8) hue = key > 0.9 ? vec3(0.15, 0.95, 1.1) : vec3(1.2, 1.1, 0.9);
          float bright = 0.3 + 0.7 * fract(room * 113.0);
          // Concrete: cast panels, floor lines, a deep shadow under each ledge, rain stains
          float panel = h21(floor(vec2(u / 2.4, high / 3.45)) + vSeed);
          float seams = max(line(abs(fract(u / 2.4) - 0.5) * 2.4 - 1.16, 0.03, fwidth(u) + 0.01), line(abs(fract(high / 3.45) - 0.5) * 3.45 - 1.66, 0.05, fwidth(high) + 0.01));
          float ledge = smoothstep(0.0, 0.5, fract(high / 6.9) * 6.9);
          diffuseColor.rgb *= (0.7 + 0.6 * panel) * (1.0 - 0.6 * seams) * (0.55 + 0.45 * ledge) * (0.75 + 0.25 * smoothstep(0.0, 2.5, down)) * (0.8 + 0.2 * h21(vec2(floor(u * 5.0), vSeed)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008, 0.012, 0.024), glass * 0.9);
          vec3 sharp = hue * on * glass * bright;
          float far = smoothstep(0.4, 1.1, max(px.x, px.y)); // distant windows melt into an even glow
          lamp = mix(sharp, hue * share * 0.24, far);
          // Light runs climbing the tower
          float runs = fract(vSeed * 53.0), pxu = fwidth(u) + 0.01;
          vec3 strip = neon(fract(vSeed * 23.0));
          if (runs < 0.3) lamp += strip * 1.1 * line(abs(abs(u - wide * 0.5) - wide * 0.14), 0.045, pxu) * step(0.8, down);
          else if (runs < 0.5) lamp += strip * 1.0 * line(min(u, wide - u), 0.05, pxu);
          lamp += mix(vec3(0.5, 0.06, 0.3), mix(vec3(0.03, 0.3, 0.45), vec3(0.45, 0.2, 0.04), step(0.7, tone)), step(0.35, tone)) * exp(-high * 0.24) * 0.5; // street glow
        } else diffuseColor.rgb *= 0.55 + 0.7 * h21(floor(vAt.xz * 1.1) + vSeed); // roof panels
        #ifndef ROUND
          if (fract(vSeed * 41.0) < 0.28) { // lit roof edge
            vec2 rim = vec2(vSize.x, vSize.z) * 0.5 - abs(vAt.xz);
            float lip = abs(vFace.y) < 0.5 ? down : min(rim.x, rim.y);
            lamp += neon(fract(vSeed * 67.0)) * line(lip, 0.06, fwidth(lip) + 0.01);
          }
        #endif`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp;')
      // Haze pools in the streets, so the feet of distant towers dissolve while their tops stay clear
      .replace('#include <fog_fragment>', `float pool = exp(-high * 0.13) * (1.0 - exp(-vFogDepth * 0.018));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 1.5, pool * 0.8);
        #include <fog_fragment>`);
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

const CROWNS = [[1.3, 1.25, 1.1], [0.15, 1.2, 1.25], [1.5, 0.6, 0.12], [1.4, 0.15, 0.5]];
const EDGE = [new THREE.Color(0.1, 1.1, 1.2), new THREE.Color(1.3, 0.12, 0.5)];
const LAMP = new THREE.Color(1.6, 0.8, 0.25);
const HAZES = ['#1f5fd0', '#1c9aa8', '#b02a78', '#2a46c0', '#b0601c'];

/** An endless city. Each row is seeded by its index, and rows left behind are rebuilt ahead. */
export class City {
  #first = null;
  #m = new THREE.Matrix4();
  #q = new THREE.Quaternion();
  #e = new THREE.Euler();
  #p = new THREE.Vector3();
  #s = new THREE.Vector3();
  #c = new THREE.Color();
  #w = new THREE.Color();
  time = { value: 0 };

  constructor(scene) {
    const n = ROWS * COLS;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const metal = new THREE.MeshLambertMaterial();
    const glow = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });

    const batch = (geo, mat, count) => {
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    this.walls = batch(box, wallMaterial(), n * PARTS + ROWS); // the extras are enclosed bridges high overhead
    this.drums = batch(new THREE.CylinderGeometry(0.5, 0.5, 1, 20).translate(0, 0.5, 0), wallMaterial(true), n);
    this.units = batch(box, metal, n * 3 + ROWS * 3); // rooftop plant and a mast each, then the raised street and its bridges
    this.trims = batch(box, new THREE.MeshBasicMaterial(), n + ROWS * 3); // lit crowns, then the raised street's edges
    const signGeo = new THREE.PlaneGeometry(1, 1);
    this.cells = new THREE.InstancedBufferAttribute(new Float32Array(n * SIGNS * 4), 4);
    signGeo.setAttribute('cell', this.cells);
    this.signs = batch(signGeo, signMaterial(this.time), n * SIGNS);
    this.glows = batch(new THREE.PlaneGeometry(1, 1), glow, n * (SIGNS + 1) + ROWS * 2); // one per sign, a mast beacon, then street lamps
    this.pools = batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow, n); // light on the wet street

    // Soft clouds of coloured light between the towers, gone before they reach the camera
    const haze = glow.clone();
    haze.opacity = 0.2;
    haze.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= smoothstep(16.0, 50.0, vFogDepth);'); };
    this.hazes = batch(new THREE.PlaneGeometry(1, 1), haze, ROWS);

    this.cars = batch(carGeometry(), new THREE.MeshStandardMaterial({ color: 0x14121c, metalness: 0.7, roughness: 0.3 }), CARS);
    this.carLights = batch(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow.map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), CARS * 2);

    this.wakes = batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.carLights.material, CARS); // light trails

    this.landmarks = [true, false].map((pizza) => this.#adTower(scene, pizza));
  }

  #adTower(scene, pizza) {
    const g = new THREE.Group();
    const steel = new THREE.MeshLambertMaterial({ color: 0x12141f });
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
      const tower = !blocksAd && rnd() < (lining ? 0.16 : 0.22);
      const h = blocksAd ? 7 + rnd() * 6 : lining ? 8 + rnd() * 10 + tower * 20 : 11 + rnd() * 13 + Math.min(off, 50) * 0.16 + tower * (12 + rnd() * 22);

      const tint = 0.1 + rnd() * 0.12, warm = rnd();
      const grey = this.#c.setRGB(tint * (0.85 + warm * 0.3), tint * 0.98, tint * (1.35 - warm * 0.3));

      // Each part: width, depth, bottom and top (fractions of the building), then sideways and forward shift
      const style = rnd(), round = style > 0.84, parts = round ? [[1.02, 1, 0, 0.16]]
        : style < 0.24 ? [[1, 1, 0, 0.5], [0.8, 0.8, 0.5, 0.8], [0.54, 0.56, 0.8, 1], [0.3, 1.04, 0, 0.62]]
        : style < 0.46 ? [[0.84, 0.84, 0, 0.46], [1.04, 1.04, 0.46, 0.6], [0.84, 0.84, 0.6, 0.94], [0.98, 0.98, 0.94, 1]]
        : style < 0.66 ? [[0.78, 0.84, 0, 1], [0.2, 1, 0, 0.84, -0.4], [0.2, 1, 0, 0.72, 0.4], [1.06, 1.06, 0, 0.2]]
        : [[1.04, 1.04, 0, 0.22], [0.86, 0.86, 0.22, 0.95], [0.6, 0.6, 0.95, 1]];
      for (let k = 0; k < PARTS; k++) {
        const [pw, pd, from, to, dx = 0] = parts[k] ?? [0, 0, 0, 0.01];
        this.#put(this.walls, i * PARTS + k, x + dx * w, from * h, z, pw * w * clear, (to - from) * h, pd * d * clear, grey);
      }
      this.#put(this.drums, i, x, 0, z, w * (round && clear), h, w * (round && clear), grey);
      /** How far the building's front (or side) stands from its centre at a given height. */
      const reach = (y, axis) => (round ? w / 2 : Math.max(0, ...parts.filter((p) => y >= p[2] * h && y <= p[3] * h).map((p) => (axis ? p[1] * d : p[0] * w + Math.abs(p[4] ?? 0) * 2 * w) / 2)));

      const crown = clear && !round && (style > 0.66 ? rnd() < 0.8 : style < 0.46 && rnd() < 0.3);
      const crownY = style > 0.66 ? 0.95 : 0.8, crownW = style > 0.66 ? 0.88 : 0.82;
      this.#put(this.trims, i, x, crownY * h - 0.55, z, crownW * w * crown, 0.5, crownW * d * crown, this.#c.setRGB(...CROWNS[Math.floor(rnd() * CROWNS.length)]));

      for (let k = 0; k < 2; k++) this.#put(this.units, i * 3 + k, x + (k ? 0.16 : -0.14) * w, h, z + d * (0.04 + rnd() * 0.12), (0.7 + rnd()) * clear, 0.5 + rnd() * 1.1, (0.7 + rnd()) * clear, this.#c.setRGB(0.07, 0.075, 0.1));
      const mast = clear && rnd() < 0.4, mastH = 2.5 + rnd() * 5;
      this.#put(this.units, i * 3 + 2, x, h, z - d * 0.1, 0.12 * mast, mastH, 0.12 * mast, this.#c.setRGB(0.05, 0.05, 0.07));
      this.#put(this.glows, i * (SIGNS + 1) + SIGNS, x, h + mastH, z - d * 0.1 + 0.1, 1.1 * mast, 1.1 * mast, 1, this.#c.setRGB(3, 0.15, 0.1));

      const hang = (k, at, [sw, sh], cell, colour, spread, turn = 0) => {
        const s = i * SIGNS + k;
        this.#put(this.signs, s, ...at, sw, sh, 1, this.#c.setScalar(0.8 + rnd() * 0.5), turn);
        this.cells.setXYZW(s, ...cell);
        at[turn ? 0 : 2] += turn ? -side * 0.12 : 0.12;
        this.#put(this.glows, i * (SIGNS + 1) + k, ...at, sw * spread[0], sh * spread[1], 1, this.#c.set(colour), turn);
      };
      { // a blade hanging out over the canyon
        const pick = Math.floor(rnd() * 8), on = clear && lining && rnd() < 0.7, size = 1.3 + rnd() * 0.6;
        const y = Math.max(DECK_Y + size * 2 + 1, h * 0.75 - size * 2 - rnd() * 3);
        hang(0, [x - side * (w / 2 + size / 2 + 0.1), y, z + (rnd() - 0.2) * d * 0.5], [size * on, size * 4 * on], bladeCell(pick), signColour(true, pick), [4, 1.5]);
      }
      { // a panel on the front wall, or standing on the roof
        const pick = Math.floor(rnd() * 16), on = clear && rnd() < 0.4, size = Math.min(w * 0.75, 3 + rnd() * 2), roof = rnd() < 0.35;
        const y = roof ? h + size / 4 + 0.25 : h * (0.3 + rnd() * 0.3);
        hang(1, [x, y, z + (roof ? d * 0.2 : reach(y, 1) + 0.07)], [size * on, size / 2 * on], panelCell(pick), signColour(false, pick), [1.9, 2.6]);
      }
      { // a lit poster, several storeys tall; along the canyon it may face across instead
        const pick = Math.floor(rnd() * 8), across = lining && rnd() < 0.5, on = clear && h > 12 && rnd() < 0.6, size = Math.min((across ? d : w) * 0.72, 4.6, h * 0.24);
        const y = h * (style > 0.66 || round ? 0.55 : 0.28), out = Math.max(reach(y, +!across), reach(y + size * 0.95, +!across), reach(y - size * 0.95, +!across)) + 0.08;
        hang(2, across ? [x - side * out, y, z] : [x, y, z + out], [size * on, size * 2 * on], posterCell(pick), posterColour(pick), [2.2, 1.6], across ? -side * Math.PI / 2 : 0);
      }

      const pool = (6 + rnd() * 8) * (rnd() < 0.8);
      this.#put(this.pools, i, lining ? path + side * rnd() * CANYON : x + SPACING / 2, 0.3, z, pool * 0.6, 1, pool, this.#c.set(NEON[Math.floor(rnd() * NEON.length)]));
    }
    this.#buildStreet(slot, row, rowZ, rnd);
  }

  /** The raised street that lines the canyon, its lamps, and the bridges that cross below and above the rider. */
  #buildStreet(slot, row, z, rnd) {
    const n = ROWS * COLS, path = FLIGHT_X(z), turn = Math.atan((FLIGHT_X(z + 1) - FLIGHT_X(z - 1)) / 2);
    const concrete = this.#c.setRGB(0.06, 0.065, 0.09);
    const bridge = row % BRIDGE_EVERY === 4, skyway = row % BRIDGE_EVERY === 8;
    for (const [k, side] of [-1, 1].entries()) {
      const x = path + side * (CANYON - 0.7);
      this.#put(this.units, n * 3 + slot * 3 + k, x + side * 0.6, DECK_Y - 0.5, z, 2.6, 0.5, SPACING * 1.06, concrete, turn);
      this.#put(this.trims, n + slot * 3 + k, x - side * 0.72, DECK_Y - 0.12, z, 0.07, 0.1, SPACING * 1.06, EDGE[k], turn);
      this.#put(this.glows, n * (SIGNS + 1) + slot * 2 + k, x + side * 0.3, DECK_Y + 1.5, z + side, 1.9, 1.9, 1, LAMP);
    }
    this.#put(this.units, n * 3 + slot * 3 + 2, path, DECK_Y - 0.55, z, CANYON * 2 * bridge, 0.6, 3.4 * bridge, concrete);
    this.#put(this.trims, n + slot * 3 + 2, path, DECK_Y + 0.06, z + 1.72, CANYON * 2 * bridge, 0.09, 0.07 * bridge, LAMP);
    this.#put(this.walls, n * PARTS + slot, path, 33, z, (CANYON + 3) * 2 * skyway, 2.6, 3 * skyway, this.#c.setRGB(0.07, 0.075, 0.1));
    this.#put(this.hazes, slot, path + (rnd() - 0.5) * 34, 7 + rnd() * 12, z, 30 + rnd() * 16, 20 + rnd() * 12, 1, this.#c.set(HAZES[Math.floor(rnd() * HAZES.length)]));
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
      const tail = 7 + Math.abs(speed) * 0.45;
      this.#put(this.wakes, i, cx, cy + 0.25, cz + (away ? 1.6 + tail / 2 : -1.2 - tail / 2), 1.5, 1, tail, this.#w.copy(this.#c).multiplyScalar(0.22), turn);
      for (const s of [0, 1]) this.#put(this.carLights, i * 2 + s, cx + (s ? 0.42 : -0.42), cy + 0.28, cz + 1.56, 0.95, 0.7, 1, this.#c);
    }
    this.cars.instanceMatrix.needsUpdate = this.carLights.instanceMatrix.needsUpdate = this.carLights.instanceColor.needsUpdate = this.wakes.instanceMatrix.needsUpdate = this.wakes.instanceColor.needsUpdate = true;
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
    for (const mesh of [this.walls, this.drums, this.units, this.trims, this.signs, this.glows, this.pools, this.hazes]) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }
}
