import * as THREE from 'three';

const ROWS = 26;
const COLS = 17;
const SPACING = 6.4;
const BEHIND = 5; // rows kept behind the courier so nothing vanishes in view
const WINDOWS_PER_HOUSE = 8;

export const FLIGHT_X = (z) => Math.sin(z * 0.021) * 7 + Math.sin(z * 0.0087 + 1) * 6;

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
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const rnd = mulberry(7);
  g.fillStyle = '#4a4d52';
  g.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 8; col++) {
      const x = col * 16 + (row % 2) * 8;
      const v = 120 + rnd() * 110;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x + 1, row * 16, 14.5, 14);
      g.fillStyle = 'rgba(255,255,255,.25)'; // wet lower lip of each slate
      g.fillRect(x + 1, row * 16 + 12.5, 14.5, 1.5);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Unit gable roof: 1 wide, 1 deep, 1 high, base at y=0, ridge along z. */
function gable() {
  const a = [-0.5, 0, 0.5], b = [0.5, 0, 0.5], c = [0.5, 0, -0.5], d = [-0.5, 0, -0.5];
  const r = [0, 1, 0.5], s = [0, 1, -0.5];
  const tris = [[b, c, s], [b, s, r], [d, a, r], [d, r, s], [a, b, r], [c, d, s]];
  const uvs = [[0, 0, 3, 0, 3, 2], [0, 0, 3, 2, 0, 2], [0, 0, 3, 0, 3, 2], [0, 0, 3, 2, 0, 2], [0, 0, 1, 0, 0.5, 1], [0, 0, 1, 0, 0.5, 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2));
  g.computeVertexNormals();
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

/** An endless rooftop grid. Each row is seeded by its index, and rows left behind are rebuilt ahead. */
export class City {
  #first = null;
  #m = new THREE.Matrix4();
  #q = new THREE.Quaternion();
  #e = new THREE.Euler();
  #p = new THREE.Vector3();
  #s = new THREE.Vector3();
  #c = new THREE.Color();

  constructor(scene) {
    const n = ROWS * COLS;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const wall = new THREE.MeshLambertMaterial();
    const slate = new THREE.MeshStandardMaterial({ map: slateTexture(), roughness: 0.42, metalness: 0.25 });
    const lit = new THREE.MeshBasicMaterial();
    const glow = new THREE.MeshBasicMaterial({
      map: glowTexture(), color: 0xff9a3c, transparent: true, opacity: 0.55,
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
    this.chimneys = batch(box, wall, n * 2, true);
    this.spires = batch(new THREE.ConeGeometry(0.72, 1, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.5, 0), slate, n, true);
    this.windows = batch(new THREE.PlaneGeometry(1, 1), lit, n * WINDOWS_PER_HOUSE, false);
    this.lamps = batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow, n, false);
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
      const nearPath = Math.abs(x - FLIGHT_X(z)) < 7;
      const tower = !nearPath && rnd() < 0.13;
      const w = tower ? 2.6 + rnd() * 0.8 : 4 + rnd() * 2;
      const d = tower ? w : 4 + rnd() * 2.2;
      const h = tower ? 13 + rnd() * 7 : 5 + rnd() * (nearPath ? 3.5 : 7);
      const turned = rnd() < 0.5;
      const roofH = tower ? 0 : 1.7 + rnd() * 1.8;
      const tint = 0.055 + rnd() * 0.06;

      this.#put(this.walls, i, x, 0, z, w, h, d, 0, this.#c.setRGB(tint * 1.15, tint * 1.05, tint));
      const slate = 0.13 + rnd() * 0.13;
      this.#c.setRGB(slate * (0.8 + rnd() * 0.35), slate, slate * 1.3);
      this.#put(this.roofs, i, x, h, z, ((turned ? d : w) + 0.5) * +!tower, roofH, ((turned ? w : d) + 0.5) * +!tower, turned ? Math.PI / 2 : 0, this.#c);
      this.#put(this.spires, i, x, h, z, w * 1.15 * +tower, (5 + rnd() * 4) * +tower, w * 1.15 * +tower, 0, this.#c);

      for (let k = 0; k < 2; k++) {
        const on = !tower && rnd() < 0.75;
        const cx = x + (k ? 0.32 : -0.32) * w;
        const cz = z + (rnd() - 0.5) * d * 0.6;
        this.#put(this.chimneys, i * 2 + k, cx, h, cz, 0.55 * on, (roofH + 0.6 + rnd() * 1.4) * on, 0.7 * on, 0, this.#c.setRGB(0.12, 0.075, 0.06));
      }

      for (let k = 0; k < WINDOWS_PER_HOUSE; k++) {
        const on = rnd() < (tower ? 0.6 : 0.42);
        const front = k % 2 === 0; // the camera only ever sees the +z and side faces
        const side = x > FLIGHT_X(z) ? -1 : 1;
        const along = (rnd() - 0.5) * 0.7;
        const y = h - 0.9 - (k >> 1) * 1.35;
        const heat = 0.5 + rnd() * 1.5;
        if (rnd() < 0.07) this.#c.setRGB(0.25 * heat, 0.9 * heat, 0.75 * heat);
        else this.#c.setRGB(1.5 * heat, 0.72 * heat, 0.2 * heat);
        this.#put(this.windows, i * WINDOWS_PER_HOUSE + k,
          front ? x + along * w : x + side * (w / 2 + 0.03), y, front ? z + d / 2 + 0.03 : z + along * d,
          0.42 * on, 0.72 * on, on, front ? 0 : (side * Math.PI) / 2, this.#c);
      }

      const lamp = (3 + rnd() * 4) * (rnd() < 0.6);
      this.#put(this.lamps, i, x + SPACING / 2, 1.2, z + SPACING / 2, lamp, 1, lamp);
    }
  }

  update(z) {
    const first = Math.floor(-z / SPACING) - BEHIND;
    if (first === this.#first) return;
    const from = this.#first === null || first - this.#first > ROWS ? first : this.#first + ROWS;
    for (let row = from; row < first + ROWS; row++) this.#buildRow(row);
    this.#first = first;
    for (const mesh of [this.walls, this.roofs, this.chimneys, this.spires, this.windows, this.lamps]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
