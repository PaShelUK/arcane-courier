import * as THREE from 'three';
import { FLIGHT_X, glowTexture } from './city.js';

const TRAIL = 70;
const TRAIL_STEP = 0.32;

/** The rider: a dark hunched silhouette on a winged frame, with the brick-oven box strapped behind. */
export class Courier {
  root = new THREE.Group();
  #crank = 0;

  /** A ghost is the same rider as a pale wisp. It carries no light or trail, so racing one costs little GPU time. */
  constructor(scene, ghost = false) {
    this.ghost = ghost;
    const wisp = new THREE.MeshBasicMaterial({ color: 0x9fe8dc, transparent: true, opacity: 0.28, side: THREE.DoubleSide });
    const dark = ghost ? wisp : new THREE.MeshStandardMaterial({ color: 0x090a0d, roughness: 0.55, metalness: 0.2 });
    const add = (geo, mat, x, y, z, rx = 0, rz = 0, parent = this.root) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      m.castShadow = !ghost;
      parent.add(m);
      return m;
    };
    add(new THREE.CapsuleGeometry(0.24, 0.75, 3, 8), dark, 0, 0.55, -0.2, -1.0); // torso leaning forward
    add(new THREE.SphereGeometry(0.2, 10, 8), dark, 0, 0.98, -0.78);
    add(new THREE.CylinderGeometry(0.34, 0.36, 0.05, 12), dark, 0, 1.08, -0.78, -0.15); // hat brim
    add(new THREE.ConeGeometry(0.2, 0.5, 8), dark, 0, 1.32, -0.7, 0.35);
    add(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6), dark, 0, 0.05, 0, Math.PI / 2); // frame spine
    this.wheels = [-1.15, 1.15].map((z) => {
      const w = add(new THREE.TorusGeometry(0.42, 0.045, 5, 18), dark, 0, 0, z);
      w.rotation.y = Math.PI / 2;
      return w;
    });
    this.wings = [-1, 1].map((s) => {
      const shape = new THREE.Shape([[0, -0.45], [1.75, 0.1], [1.35, 0.35], [0.9, 0.3], [0.5, 0.6], [0, 0.45]].map(([x, y]) => new THREE.Vector2(x * s, y)));
      return add(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), ghost ? wisp : new THREE.MeshStandardMaterial({ color: 0x0c0d12, roughness: 0.5, side: THREE.DoubleSide }), s * 0.1, 0.12, 0.1);
    });
    this.legs = [-1, 1].map((s) => add(new THREE.CapsuleGeometry(0.08, 0.5, 2, 6), dark, s * 0.17, 0.12, 0.05));

    const box = new THREE.Group();
    box.position.set(0, 0.72, 0.62);
    this.root.add(box);
    add(new THREE.BoxGeometry(0.86, 0.5, 0.8), ghost ? wisp : new THREE.MeshStandardMaterial({ color: 0x3a1a10, roughness: 0.9 }), 0, 0, 0, 0, 0, box);
    this.fire = new THREE.MeshBasicMaterial();
    add(new THREE.BoxGeometry(0.5, 0.24, 0.05), this.fire, 0, 0, 0.41, 0, 0, box); // oven mouth
    add(new THREE.BoxGeometry(0.34, 0.05, 0.12), this.fire, 0, 0.26, 0.12, 0, 0, box); // vent

    this.root.scale.setScalar(1.55);
    scene.add(this.root);
    if (ghost) {
      this.fire.color.setRGB(0.4, 0.95, 0.85);
      this.root.visible = false;
      return;
    }

    this.light = new THREE.PointLight(0xff8a2a, 0, 26, 1.6);
    this.light.position.set(0, 0.6, 2.4);
    this.root.add(this.light);

    const tex = glowTexture();
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xff8420, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.halo.position.set(0, -1.1, 1.3); // below the rider, so the figure reads as a dark cut-out
    this.root.add(this.halo);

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
          gl_PointSize = scale * mix(1.7, 0.35, age) / -v.z;
        }`,
      fragmentShader: `
        varying float vAge; uniform sampler2D map; uniform float power;
        void main() {
          vec3 c = mix(vec3(1.0, 0.52, 0.14), vec3(0.75, 0.13, 0.02), vAge);
          gl_FragColor = vec4(c, texture2D(map, gl_PointCoord).a * power * pow(1.0 - vAge, 1.6));
        }`,
    }));
    this.trail.frustumCulled = false;
    scene.add(this.trail);
  }

  update(dt, time, z, y, rpm, glowBoost, aside = 0) {
    const x = FLIGHT_X(z);
    const slope = (FLIGHT_X(z - 1.5) - x) / 1.5;
    this.root.position.set(x + aside, y + Math.sin(time * 1.7) * 0.18, z);
    this.root.rotation.set(0, -Math.atan(slope), -slope * 0.9);

    this.#crank += (rpm / 60) * Math.PI * 2 * dt; // legs turn at the rider's real cadence
    this.legs.forEach((leg, i) => {
      const a = this.#crank + i * Math.PI;
      leg.position.y = 0.12 + Math.sin(a) * 0.17;
      leg.rotation.x = 0.35 + Math.cos(a) * 0.45;
    });
    this.wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (0.16 + Math.sin(this.#crank) * 0.12); });
    for (const w of this.wheels) w.rotation.z = -this.#crank;

    if (this.ghost) return;

    const heat = Math.min(rpm / 90, 1.3);
    const flicker = 1 + Math.sin(time * 13) * 0.05 + Math.sin(time * 31) * 0.04;
    this.fire.color.setRGB(2.6, 0.95, 0.2).multiplyScalar((0.55 + heat * 0.6) * flicker);
    this.light.intensity = (70 + heat * 110) * flicker;
    this.halo.scale.setScalar((3.4 + heat * 1.6) * flicker * glowBoost);
    this.halo.material.opacity = 0.5 + heat * 0.25;
    this.trail.material.uniforms.power.value = Math.min(heat, 1) * 0.5;

    for (let i = 0; i < TRAIL; i++) {
      const tz = z + 2 + i * TRAIL_STEP * (0.35 + heat * 0.65);
      const age = i / TRAIL;
      this.trailPos.setXYZ(i, FLIGHT_X(tz) + Math.sin(i * 12.9 + time * 5) * age * 0.3, this.root.position.y + 0.9 + Math.sin(i * 7.3 + time * 4) * age * 0.3, tz);
    }
    this.trailPos.needsUpdate = true;
  }
}
