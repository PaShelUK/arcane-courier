import * as THREE from 'three';
import { FLIGHT_X, glowTexture } from './city.js';

const TRAIL = 70;
const TRAIL_STEP = 0.32;
const CRANK = new THREE.Vector3(0, 0.08, 0.05);
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function brickTexture() {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = c.getContext('2d');
  g.fillStyle = '#1c0f0a'; g.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 6; r++) for (let k = -1; k < 4; k++) {
    g.fillStyle = `hsl(${12 + (r * 7 + k * 5) % 9} 48% ${24 + ((r * 13 + k * 29) % 14)}%)`;
    g.fillRect(k * 36 + (r % 2) * 18 + 2, r * 21.3 + 2, 32, 17.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The rider: a caped figure in a crooked hat on a winged bicycle, with the brick oven strapped behind. */
export class Courier {
  root = new THREE.Group();
  #crank = 0;

  /** A ghost is the same rider as a pale wisp. It carries no light or trail, so racing one costs little GPU time. */
  constructor(scene, ghost = false) {
    this.ghost = ghost;
    const wisp = new THREE.MeshBasicMaterial({ color: 0x9fe8dc, transparent: true, opacity: 0.28, side: THREE.DoubleSide });
    const solid = (color, more) => ghost ? wisp : new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide, ...more });
    const cloth = solid(0x0b0c11), brass = solid(0x8a5a24, { metalness: 0.85, roughness: 0.3 }), iron = solid(0x15161a, { metalness: 0.7, roughness: 0.35 });
    const scarfRed = solid(0x5e120c, { emissive: 0x240402, roughness: 0.9 }), skin = solid(0x3d2a20), brick = solid(0xffffff, { map: ghost ? null : brickTexture(), roughness: 0.9 });

    const mesh = (geo, mat, parent = this.root) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = !ghost;
      parent.add(m);
      return m;
    };
    const at = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; };
    /** A rod from a to b; the returned function re-aims it, which is how the legs pedal. */
    const rod = (r0, r1, mat, a, b) => {
      const m = mesh(new THREE.CylinderGeometry(r1, r0, 1, 7), mat);
      const d = new THREE.Vector3();
      const aim = (p, q) => { d.subVectors(q, p); m.position.copy(p).addScaledVector(d, 0.5); m.scale.y = d.length(); m.quaternion.setFromUnitVectors(UP, d.normalize()); };
      aim(a, b);
      return aim;
    };

    // Bicycle
    const seat = V(0, 0.62, 0.3), head = V(0, 0.62, -0.62), rear = V(0, 0, 0.82), front = V(0, 0, -0.86);
    for (const [a, b] of [[CRANK, seat], [CRANK, head], [seat, head], [CRANK, rear], [seat, rear], [head, front]]) rod(0.035, 0.035, brass, a, b);
    rod(0.025, 0.025, iron, V(-0.3, 0.82, -0.62), V(0.3, 0.82, -0.62));
    rod(0.03, 0.03, brass, head, V(0, 0.82, -0.62));
    this.wheels = [rear, front].map((p) => {
      const w = new THREE.Group();
      w.position.copy(p);
      this.root.add(w);
      mesh(new THREE.TorusGeometry(0.44, 0.045, 6, 26).rotateY(Math.PI / 2), iron, w);
      for (let i = 0; i < 4; i++) at(mesh(new THREE.BoxGeometry(0.012, 0.86, 0.018), brass, w), 0, 0, 0, i * Math.PI / 4);
      return w;
    });

    // Rider
    const hips = V(0, 0.78, 0.26), chest = V(0, 1.3, -0.16);
    rod(0.19, 0.25, cloth, hips, chest);
    at(mesh(new THREE.SphereGeometry(0.25, 12, 8), cloth), 0, 1.3, -0.16);
    at(mesh(new THREE.SphereGeometry(0.17, 12, 10), skin), 0, 1.6, -0.3);
    at(mesh(new THREE.CylinderGeometry(0.4, 0.43, 0.04, 18), cloth), 0, 1.7, -0.29, -0.14);
    at(mesh(new THREE.CylinderGeometry(0.215, 0.225, 0.07, 14), scarfRed), 0, 1.755, -0.285, -0.12);
    at(mesh(new THREE.CylinderGeometry(0.11, 0.21, 0.3, 10), cloth), 0, 1.9, -0.25, 0.16);
    at(mesh(new THREE.ConeGeometry(0.11, 0.42, 9), cloth), 0.05, 2.16, -0.1, 0.72, 0, -0.25);
    at(mesh(new THREE.TorusGeometry(0.17, 0.075, 7, 14), scarfRed), 0, 1.45, -0.24, 1.3);
    for (const s of [-1, 1]) {
      const elbow = V(s * 0.36, 1.04, -0.32);
      rod(0.1, 0.075, cloth, V(s * 0.22, 1.32, -0.18), elbow);
      rod(0.075, 0.06, cloth, elbow, V(s * 0.27, 0.84, -0.62));
    }
    this.legs = [-1, 1].map((s) => ({ hip: V(s * 0.13, 0.76, 0.22), side: s * 0.15, thigh: rod(0.11, 0.085, cloth, hips, CRANK), shin: rod(0.08, 0.055, cloth, hips, CRANK), shoe: mesh(new THREE.BoxGeometry(0.1, 0.07, 0.24), iron) }));

    // Cloth that flutters: the scarf and two coat tails
    const ribbon = (w, len, mat, x, y, z, lift, splay) => {
      const m = mesh(new THREE.PlaneGeometry(w, len, 2, 10).rotateX(Math.PI / 2).translate(0, 0, len / 2), mat);
      m.position.set(x, y, z);
      m.userData = { rest: m.geometry.attributes.position.array.slice(), len, lift, splay };
      return m;
    };
    this.cloth = [
      ribbon(0.11, 1.7, scarfRed, 0.16, 1.46, -0.1, 0.5, 0.28), ribbon(0.09, 1.25, scarfRed, 0.2, 1.42, -0.08, 0.28, 0.5),
      ribbon(0.2, 0.75, cloth, -0.2, 0.9, 0.3, -0.5, -0.3), ribbon(0.2, 0.75, cloth, 0.2, 0.9, 0.3, -0.5, 0.3),
    ];

    // Wings: brass ribs with a membrane that the furnace shines through
    const membrane = solid(0x15100f, { emissive: 0x240b03, roughness: 0.65 });
    this.wings = [-1, 1].map((s) => {
      const wing = new THREE.Group();
      wing.position.set(s * 0.12, 0.5, 0.1);
      this.root.add(wing);
      const tips = [[2.35, -0.55], [2.2, 0.3], [1.5, 0.85], [0.75, 1.0]].map(([x, z]) => V(x * s, 0, z));
      const shape = new THREE.Shape();
      shape.moveTo(0, -0.3);
      shape.quadraticCurveTo(1.1 * s, -0.95, tips[0].x, tips[0].z);
      for (let i = 1; i < 4; i++) shape.quadraticCurveTo((tips[i - 1].x + tips[i].x) * 0.43, (tips[i - 1].z + tips[i].z) * 0.38, tips[i].x, tips[i].z);
      shape.quadraticCurveTo(0.3 * s, 0.55, 0, 0.45);
      const g = new THREE.ShapeGeometry(shape, 8).rotateX(Math.PI / 2);
      mesh(g, membrane, wing);
      for (const t of tips) {
        const m = mesh(new THREE.CylinderGeometry(0.012, 0.03, t.length(), 5), brass, wing);
        m.position.copy(t).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(UP, t.clone().normalize());
      }
      return wing;
    });

    // The oven
    const box = new THREE.Group();
    box.position.set(0, 0.86, 0.86);
    this.root.add(box);
    mesh(new THREE.BoxGeometry(0.66, 0.42, 0.56), brick, box);
    at(mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.56, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), brick, box), 0, 0.2, 0, 0, 0, Math.PI).scale.y = -0.6;
    for (const z of [-0.2, 0.2]) at(mesh(new THREE.BoxGeometry(0.7, 0.45, 0.05), iron, box), 0, 0, z);
    at(mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.42, 8), iron, box), 0.2, 0.5, -0.1);
    this.fire = new THREE.MeshBasicMaterial();
    const mouth = new THREE.Shape();
    mouth.moveTo(-0.2, -0.14); mouth.lineTo(0.2, -0.14); mouth.lineTo(0.2, 0.05); mouth.absarc(0, 0.05, 0.2, 0, Math.PI); 
    at(mesh(new THREE.ShapeGeometry(mouth), this.fire, box), 0, 0, 0.286);
    for (const x of [-0.08, 0.08]) at(mesh(new THREE.BoxGeometry(0.025, 0.36, 0.02), iron, box), x, 0.03, 0.295);

    this.root.scale.setScalar(1.55);
    scene.add(this.root);
    if (ghost) {
      this.fire.color.setRGB(0.4, 0.95, 0.85);
      this.root.visible = false;
      return;
    }

    this.light = new THREE.PointLight(0xff8a2a, 0, 26, 1.6);
    this.light.position.set(0, -0.5, 3.2);
    this.root.add(this.light);

    const tex = glowTexture();
    const glowMat = (color, opacity) => new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity });
    this.halo = new THREE.Sprite(glowMat(0xff8420, 0.5));
    this.halo.position.set(0, 0.3, 2.2);
    this.root.add(this.halo);
    const lantern = new THREE.Sprite(glowMat(0xffc070, 0.9));
    lantern.position.set(0, 0.72, -0.95);
    lantern.scale.setScalar(0.9);
    this.root.add(lantern);

    // Flame ribbon: two vertices per step, widened towards the camera in the shader
    const flame = new THREE.BufferGeometry();
    const idx = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.flamePos = new THREE.Float32BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage);
    flame.setAttribute('position', this.flamePos);
    flame.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: TRAIL * 2 }, (_, i) => [(i >> 1) / (TRAIL - 1), i % 2 ? 1 : -1]).flat(), 2));
    flame.setIndex(idx);
    this.flame = new THREE.Mesh(flame, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, power: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 v = viewMatrix * vec4(position, 1.0);
          v.x += uv.y * mix(0.26, 0.7, smoothstep(0.0, 0.5, uv.x)) * (1.0 - uv.x * 0.6);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `varying vec2 vUv; uniform float time, power;
        float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float lick = n(vec2(vUv.x * 22.0 - time * 9.0, vUv.y * 2.2)) * 0.6 + n(vec2(vUv.x * 48.0 - time * 15.0, vUv.y * 4.0 + 9.0)) * 0.4;
          float core = 1.0 - abs(vUv.y);
          float a = smoothstep(0.0, 0.75, core + (lick - 0.62) * (0.5 + vUv.x * 1.6)) * pow(1.0 - vUv.x, 1.5);
          vec3 c = mix(vec3(0.85, 0.13, 0.02), vec3(1.9, 0.9, 0.28), clamp(a * 1.25 * core * 1.6, 0.0, 1.0));
          gl_FragColor = vec4(c, a * power);
        }`,
    }));
    this.flame.frustumCulled = false;
    scene.add(this.flame);

    // Embers
    const geo = new THREE.BufferGeometry();
    this.trailPos = new THREE.Float32BufferAttribute(new Float32Array(TRAIL * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.trailPos);
    geo.setAttribute('age', new THREE.Float32BufferAttribute(Array.from({ length: TRAIL }, (_, i) => i / TRAIL), 1));
    this.trail = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, power: { value: 0 }, scale: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float age; varying float vAge; uniform float scale;
        void main() {
          vAge = age;
          vec4 v = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * v;
          gl_PointSize = scale * mix(0.2, 0.11, age) / -v.z;
        }`,
      fragmentShader: `
        varying float vAge; uniform sampler2D map; uniform float power;
        void main() { gl_FragColor = vec4(vec3(2.4, 0.95, 0.25), texture2D(map, gl_PointCoord).a * power * (1.0 - vAge)); }`,
    }));
    this.trail.frustumCulled = false;
    scene.add(this.trail);
  }

  #pedal() {
    const foot = new THREE.Vector3(), knee = new THREE.Vector3();
    this.legs.forEach((leg, i) => {
      const a = this.#crank + i * Math.PI;
      foot.set(leg.side, CRANK.y - Math.cos(a) * 0.2, CRANK.z + Math.sin(a) * 0.2);
      // Two equal bones: the knee sits forward of the hip-to-foot midpoint.
      const reach = Math.min(leg.hip.distanceTo(foot), 0.94);
      const dy = foot.y - leg.hip.y, dz = foot.z - leg.hip.z, out = Math.sqrt(0.48 ** 2 - (reach / 2) ** 2) / reach;
      knee.set(leg.side * 1.25, leg.hip.y + dy / 2 + dz * out, leg.hip.z + dz / 2 + dy * out);
      leg.thigh(leg.hip, knee);
      leg.shin(knee, foot);
      leg.shoe.position.set(foot.x, foot.y - 0.03, foot.z - 0.05);
    });
  }

  update(dt, time, z, y, rpm, glowBoost, aside = 0) {
    const x = FLIGHT_X(z);
    const slope = (FLIGHT_X(z - 1.5) - x) / 1.5;
    this.root.position.set(x + aside, y + Math.sin(time * 1.7) * 0.18, z);
    this.root.rotation.set(0.04, -Math.atan(slope), -slope * 0.9);

    this.#crank += (rpm / 60) * Math.PI * 2 * dt; // legs turn at the rider's real cadence
    this.#pedal();
    this.wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (0.26 + Math.sin(this.#crank) * 0.16); });
    for (const w of this.wheels) w.rotation.x = -this.#crank;
    for (const m of this.cloth) {
      const p = m.geometry.attributes.position, { rest, len, lift, splay } = m.userData;
      for (let i = 0; i < p.count; i++) {
        const t = rest[i * 3 + 2] / len;
        p.setXYZ(i, rest[i * 3] + (splay * t + Math.sin(time * 5 - t * 4 + lift * 9) * 0.14 * t), lift * t + Math.sin(time * 8 - t * 7 + splay * 5) * 0.16 * t, rest[i * 3 + 2]);
      }
      p.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }

    if (this.ghost) return;

    const heat = Math.min(rpm / 90, 1.3);
    const flicker = 1 + Math.sin(time * 13) * 0.05 + Math.sin(time * 31) * 0.04;
    this.fire.color.setRGB(2.0, 0.8, 0.16).multiplyScalar((0.55 + heat * 0.45) * flicker);
    this.light.intensity = (60 + heat * 110) * flicker;
    this.halo.scale.setScalar((2.6 + heat * 1.3) * flicker * glowBoost);
    this.halo.material.opacity = 0.16 + heat * 0.12;
    this.flame.material.uniforms.power.value = Math.min(heat, 1.15) * 0.6;
    this.flame.material.uniforms.time.value = time % 1000;
    this.trail.material.uniforms.power.value = Math.min(heat, 1);

    for (let i = 0; i < TRAIL; i++) {
      const tz = z + 1.75 + i * TRAIL_STEP * (0.3 + heat * 0.6);
      const age = i / TRAIL;
      const px = FLIGHT_X(tz), py = this.root.position.y + 1.3 - age * 0.5;
      this.flamePos.setXYZ(i * 2, px, py, tz);
      this.flamePos.setXYZ(i * 2 + 1, px, py, tz);
      const spread = 0.3 + age * 2.4;
      this.trailPos.setXYZ(i, px + Math.sin(i * 12.9 + time * 1.3) * spread, py + Math.sin(i * 7.3 + time * 1.7) * spread * 0.7, tz);
    }
    this.trailPos.needsUpdate = this.flamePos.needsUpdate = true;
  }
}
