import * as THREE from 'three';
import { FLIGHT_X, glowTexture } from './city.js';
import { boxPanel } from './signs.js';

const TRAIL = 70;
const TRAIL_STEP = 0.32;
const CRANK = new THREE.Vector3(0, 0.08, 0.05);
const POD = new THREE.Vector3(0.98, 0.42, 1.2); // where each engine's jet leaves the bike
const SCALE = 1.55;
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** The rider: helmet down on a hover bike, pedalling its generator, with the pizza in a glowing hot box behind. */
export class Courier {
  root = new THREE.Group();
  #crank = 0;

  /** A ghost is the same rider as a pale hologram. It carries no light or trail, so racing one costs little GPU time. */
  constructor(scene, ghost = false) {
    this.ghost = ghost;
    // Drawn as a solid so only its nearest surface shows, then added to the picture as light
    const holo = new THREE.MeshBasicMaterial({ color: 0x0d4753, blending: THREE.AdditiveBlending, fog: false });
    const solid = (color, more) => ghost ? holo : new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1, ...more });
    const lit = (r, g, b) => ghost ? holo : new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
    const leather = solid(0x15131b, { roughness: 0.42 }), paint = solid(0x2a2733, { metalness: 0.75, roughness: 0.26 }), iron = solid(0x111117, { metalness: 0.8, roughness: 0.35 });
    const shell = solid(0x35333d, { metalness: 0.5, roughness: 0.3 }), bag = solid(0x8a2206, { roughness: 0.7 });
    const pink = lit(2.2, 0.2, 0.7), red = lit(2.6, 0.1, 0.08);

    const mesh = (geo, mat, parent = this.root) => {
      const m = new THREE.Mesh(geo, mat);
      if (ghost) m.renderOrder = 11; // after the sky
      parent.add(m);
      return m;
    };
    const at = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; };
    const block = (w, h, d, mat, ...place) => at(mesh(new THREE.BoxGeometry(w, h, d), mat), ...place);
    /** A rod from a to b; the returned function re-aims it, which is how the legs pedal. */
    const rod = (r0, r1, mat, a, b) => {
      const m = mesh(new THREE.CylinderGeometry(r1, r0, 1, 9), mat);
      const d = new THREE.Vector3();
      const aim = (p, q) => { d.subVectors(q, p); m.position.copy(p).addScaledVector(d, 0.5); m.scale.y = d.length(); m.quaternion.setFromUnitVectors(UP, d.normalize()); };
      aim(a, b);
      return aim;
    };
    /** A side view, drawn as [z, y] points, given width. */
    const plate = (points, width, mat, x = 0) => {
      const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
      return at(mesh(geo.translate(0, 0, -width / 2).rotateY(-Math.PI / 2), mat), x, 0, 0);
    };

    // Bike: a long low hull, a split nose and two engine pods on stub wings
    plate([[-1.5, 0.3], [-1.05, 0.66], [-0.6, 0.78], [-0.1, 0.6], [0.55, 0.6], [1.3, 0.84], [1.38, 0.6], [0.75, 0.3], [-0.5, 0.16]], 0.24, paint);
    for (const s of [-1, 1]) {
      plate([[-2.5, 0.2], [-1.5, 0.44], [-0.7, 0.5], [-0.7, 0.26], [-1.5, 0.14]], 0.05, paint, s * 0.3);
      block(0.03, 0.03, 1.5, pink, s * 0.36, 0.36, -1.45, -0.14);
      block(0.72, 0.06, 0.62, paint, s * 0.55, 0.4, 0.72, 0, 0, s * 0.14);
      const pod = V(s * POD.x, POD.y, 0);
      at(mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.25, 14).rotateX(Math.PI / 2), paint), pod.x, pod.y, 0.55);
      at(mesh(new THREE.ConeGeometry(0.2, 0.5, 14).rotateX(-Math.PI / 2), iron), pod.x, pod.y, -0.32);
      at(mesh(new THREE.TorusGeometry(0.23, 0.045, 8, 20), iron), pod.x, pod.y, POD.z);
      plate([[0.1, 0.62], [0.9, 1.0], [1.25, 1.02], [1.1, 0.62]], 0.02, paint, pod.x);
      block(0.03, 0.03, 0.9, pink, pod.x + s * 0.24, pod.y + 0.04, 0.55);
      block(0.2, 0.05, 0.03, red, s * 0.24, 0.66, 1.42);
    }
    this.jet = new THREE.MeshBasicMaterial();
    for (const s of [-1, 1]) at(mesh(new THREE.CircleGeometry(0.17, 18), ghost ? holo : this.jet), s * POD.x, POD.y, POD.z + 0.01);
    rod(0.03, 0.03, iron, V(-0.36, 0.92, -0.72), V(0.36, 0.92, -0.72));
    rod(0.04, 0.04, iron, V(0, 0.7, -0.68), V(0, 0.92, -0.72));
    rod(0.03, 0.03, iron, V(-0.34, CRANK.y, CRANK.z), V(0.34, CRANK.y, CRANK.z));

    // Rider
    const hips = V(0, 0.8, 0.26), chest = V(0, 1.32, -0.2);
    rod(0.2, 0.27, leather, hips, chest);
    at(mesh(new THREE.SphereGeometry(0.27, 14, 10), leather), 0, 1.33, -0.2).scale.set(1.15, 0.9, 0.95);
    at(mesh(new THREE.TorusGeometry(0.15, 0.07, 7, 14), leather), 0, 1.5, -0.26, 1.3); // collar
    const helmet = at(mesh(new THREE.SphereGeometry(0.235, 18, 14), shell), 0, 1.72, -0.34, -0.2);
    helmet.scale.set(0.94, 1.02, 1.12);
    at(mesh(new THREE.SphereGeometry(0.225, 16, 10), iron), 0, 1.7, -0.4).scale.set(0.98, 0.72, 1.1); // visor
    at(mesh(new THREE.TorusGeometry(0.235, 0.014, 6, 24, Math.PI), pink), 0, 1.73, -0.32, 0.25, Math.PI / 2, 0).scale.set(1.12, 1.03, 1); // light over the crown
    block(0.24, 0.035, 0.02, red, 0, 1.63, -0.085, 0.1);
    for (const s of [-1, 1]) {
      const shoulder = V(s * 0.26, 1.36, -0.2), elbow = V(s * 0.44, 1.08, -0.36);
      rod(0.11, 0.085, leather, shoulder, elbow);
      rod(0.085, 0.065, leather, elbow, V(s * 0.31, 0.94, -0.7));
      rod(0.014, 0.014, pink, V(s * 0.3, 1.42, -0.12), V(s * 0.5, 1.12, -0.28)); // piping down the sleeve
    }
    this.legs = [-1, 1].map((s) => ({ hip: V(s * 0.17, 0.78, 0.22), side: s * 0.3, thigh: rod(0.13, 0.095, leather, hips, CRANK), shin: rod(0.09, 0.065, leather, hips, CRANK), shoe: mesh(new THREE.BoxGeometry(0.12, 0.09, 0.28), iron) }));

    // The hot box
    const box = new THREE.Group();
    box.position.set(0, 1.2, 0.98);
    this.root.add(box);
    mesh(new THREE.BoxGeometry(0.84, 0.62, 0.7), bag, box);
    for (const x of [-0.3, 0.3]) at(mesh(new THREE.BoxGeometry(0.06, 0.64, 0.72), iron, box), x, 0, 0);
    this.fire = new THREE.MeshBasicMaterial({ map: ghost ? null : boxPanel() });
    at(mesh(new THREE.PlaneGeometry(0.76, 0.54), ghost ? holo : this.fire, box), 0, 0, 0.363);
    this.seam = new THREE.MeshBasicMaterial();
    at(mesh(new THREE.BoxGeometry(0.86, 0.035, 0.72), ghost ? holo : this.seam, box), 0, 0.3, 0);
    at(mesh(new THREE.BoxGeometry(0.88, 0.06, 0.74), bag, box), 0, 0.345, 0);

    this.root.scale.setScalar(SCALE);
    scene.add(this.root);
    if (ghost) {
      this.root.visible = false;
      return;
    }

    this.light = new THREE.PointLight(0xff6a1e, 0, 22, 1.6);
    this.light.position.set(0, 1.6, 2.6);
    this.root.add(this.light);

    const tex = glowTexture();
    const glowMat = (color, opacity) => new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity });
    this.halo = new THREE.Sprite(glowMat(0xff6a1a, 0.5));
    this.halo.position.set(0, 1.2, 1.5);
    this.root.add(this.halo);
    const headlight = new THREE.Sprite(glowMat(0xbfe8ff, 0.8));
    headlight.position.set(0, 0.35, -2.6);
    headlight.scale.setScalar(1.6);
    this.root.add(headlight);

    // One jet ribbon per engine: two vertices per step, widened towards the camera in the shader
    const idx = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const uv = new THREE.Float32BufferAttribute(Array.from({ length: TRAIL * 2 }, (_, i) => [(i >> 1) / (TRAIL - 1), i % 2 ? 1 : -1]).flat(), 2);
    this.jetTrail = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, power: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 v = viewMatrix * vec4(position, 1.0);
          v.x += uv.y * mix(0.3, 0.42, smoothstep(0.0, 0.6, uv.x));
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `varying vec2 vUv; uniform float time, power;
        void main() {
          float core = 1.0 - abs(vUv.y), beat = 0.85 + 0.15 * sin(vUv.x * 60.0 - time * 30.0);
          float a = core * core * pow(1.0 - vUv.x, 1.2) * beat;
          gl_FragColor = vec4(mix(vec3(0.12, 0.45, 1.0), vec3(0.35, 1.5, 2.0), clamp(a * 1.6, 0.0, 1.0)), a * power);
        }`,
    });
    this.jets = [-1, 1].map((side) => {
      const geo = new THREE.BufferGeometry();
      const pos = new THREE.Float32BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', pos).setAttribute('uv', uv).setIndex(idx);
      const m = new THREE.Mesh(geo, this.jetTrail);
      m.frustumCulled = false;
      scene.add(m);
      return { side, pos };
    });

    // Sparks off the hot box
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
          gl_PointSize = scale * mix(0.16, 0.08, age) / -v.z;
        }`,
      fragmentShader: `
        varying float vAge; uniform sampler2D map; uniform float power;
        void main() { gl_FragColor = vec4(vec3(2.4, 0.8, 0.2), texture2D(map, gl_PointCoord).a * power * (1.0 - vAge)); }`,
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
      knee.set(leg.side * 1.3, leg.hip.y + dy / 2 + dz * out, leg.hip.z + dz / 2 + dy * out);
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

    if (this.ghost) return;

    const heat = Math.min(rpm / 90, 1.3);
    const flicker = 1 + Math.sin(time * 13) * 0.05 + Math.sin(time * 31) * 0.04;
    this.fire.color.setScalar((0.72 + heat * 0.25) * flicker);
    this.seam.color.setRGB(2.4, 0.7, 0.12).multiplyScalar((0.5 + heat * 0.6) * flicker);
    this.jet.color.setRGB(0.3, 1.3, 1.8).multiplyScalar(0.3 + heat * 0.7);
    this.light.intensity = (18 + heat * 30) * flicker;
    this.halo.scale.setScalar((2.6 + heat * 1.1) * flicker * glowBoost);
    this.halo.material.opacity = 0.08 + heat * 0.06;
    this.jetTrail.uniforms.power.value = Math.min(heat, 1.15) * 0.65;
    this.jetTrail.uniforms.time.value = time % 1000;
    this.trail.material.uniforms.power.value = Math.min(heat, 1) * 0.8;

    const roll = this.root.rotation.z, out = POD.x * SCALE, rootY = this.root.position.y;
    for (let i = 0; i < TRAIL; i++) {
      const age = i / TRAIL, back = i * TRAIL_STEP * (0.25 + heat * 0.6);
      const jz = z + POD.z * SCALE + back, px = FLIGHT_X(jz), lean = 1 - age;
      for (const { side, pos } of this.jets) {
        const jx = px + side * out * Math.cos(roll), jy = rootY + POD.y * SCALE + side * out * Math.sin(roll) * lean;
        pos.setXYZ(i * 2, jx, jy, jz);
        pos.setXYZ(i * 2 + 1, jx, jy, jz);
      }
      const spread = 0.35 + age * 2.2;
      this.trailPos.setXYZ(i, px + Math.sin(i * 12.9 + time * 1.3) * spread, rootY + 2 - age * 0.6 + Math.sin(i * 7.3 + time * 1.7) * spread * 0.7, jz + 0.3);
    }
    this.trailPos.needsUpdate = true;
    for (const { pos } of this.jets) pos.needsUpdate = true;
  }
}
