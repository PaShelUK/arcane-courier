import * as THREE from 'three';
import { NIGHT } from './palette.js';

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }`;

function skylineTexture(seed, tall) {
  const c = Object.assign(document.createElement('canvas'), { width: 2048, height: 256 });
  const g = c.getContext('2d');
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const lights = [];
  g.fillStyle = '#fff';
  for (let x = 0; x < 2048;) {
    const w = 18 + rnd() * 46, spire = rnd() < tall, h = spire ? 105 + rnd() * 110 : 34 + rnd() * 62;
    const body = h * (spire ? 0.6 : 0.75);
    g.fillRect(x, 256 - body, w, body);
    g.beginPath(); g.moveTo(x - 3, 256 - body); g.quadraticCurveTo(x + w * 0.42, 256 - body - 4, x + w / 2, 256 - h); g.quadraticCurveTo(x + w * 0.58, 256 - body - 4, x + w + 3, 256 - body); g.fill();
    if (!spire) g.fillRect(x + w * 0.7, 256 - h * 0.98, 5, h * 0.3);
    for (let k = 0; k < 7; k++) if (rnd() < 0.5) lights.push([x + 3 + rnd() * (w - 8), 256 - body + 6 + rnd() * body * 0.8]);
    x += w * (0.7 + rnd() * 0.3);
  }
  g.fillStyle = '#f00'; // red keeps alpha but marks a window
  for (const [x, y] of lights) g.fillRect(x, y, 2.4, 3.6);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Everything behind and between the houses: sky, moon, far skylines and low mist. */
export class Backdrop {
  constructor(scene) {
    const colour = (hex) => ({ value: new THREE.Color(hex) });
    this.flash = { value: 0 };
    this.time = { value: 0 };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(185, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { horizon: colour(NIGHT.horizon), zenith: colour(NIGHT.zenith), moon: colour(NIGHT.moon), flash: this.flash, time: this.time },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform vec3 horizon, zenith, moon; uniform float flash, time; ${NOISE}
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = mix(horizon, zenith, smoothstep(0.0, 0.42, d.y));
          float m = acos(clamp(dot(d, normalize(vec3(-0.3, 0.165, -1.0))), -1.0, 1.0));
          vec2 p = d.xz / max(d.y + 0.16, 0.05);
          float cloud = smoothstep(0.4, 0.75, fbm(p * 1.3 + time * 0.012));
          float lip = smoothstep(0.35, 0.55, fbm(p * 1.3 + time * 0.012)) - cloud;
          float disc = smoothstep(0.088, 0.083, m);
          float seas = 0.78 + 0.3 * fbm(d.xy * 38.0);
          c += moon * (exp(-m * 6.0) * 0.26 + exp(-m * 16.0) * 0.3) * (1.0 - cloud * 0.35);
          c = mix(c, moon * 1.1 * seas, disc * (1.0 - cloud * 0.8));
          c = mix(c, zenith * 1.3 + horizon * 0.16, cloud * 0.72 * smoothstep(0.02, 0.2, d.y));
          c += moon * lip * exp(-m * 3.0) * 0.35;
          c += moon * flash * (0.25 + cloud) * 0.3;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    this.ridges = [[172, 50, 0.92, 11, 0.25], [140, 38, 0.8, 29, 0.14]].map(([far, high, haze, seed, tall], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(520, high), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { map: { value: skylineTexture(seed, tall) }, horizon: colour(NIGHT.horizon), zenith: colour(NIGHT.zenith), haze: { value: haze }, shift: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec3 horizon, zenith; uniform float haze, shift;
          void main() {
            vec4 t = texture2D(map, vec2(vUv.x * 1.4 + shift, vUv.y));
            vec3 c = mix(mix(zenith, horizon, haze), horizon, smoothstep(0.55, 0.0, vUv.y));
            c += vec3(1.5, 0.75, 0.25) * (1.0 - t.g) * t.a * 0.8;
            gl_FragColor = vec4(c, t.a);
          }`,
      }));
      m.userData = { far, high };
      m.renderOrder = -9 + i;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });

    this.mists = [[3, 0.5, 0xc87a34], [6.5, 0.34, NIGHT.mist], [9.5, 0.2, NIGHT.mist]].map(([y, power, hex], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { tint: colour(hex), power: { value: power }, time: this.time, seed: { value: i * 17 } },
        vertexShader: 'varying vec2 vP; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; vD = distance(w.xyz, cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `varying vec2 vP; varying float vD; uniform vec3 tint; uniform float power, time, seed; ${NOISE}
          void main() {
            float n = smoothstep(0.35, 0.8, fbm(vP * 0.055 + seed + vec2(time * 0.05, time * 0.02)));
            gl_FragColor = vec4(tint * 0.55, n * power * smoothstep(8.0, 24.0, vD) * (1.0 - smoothstep(70.0, 125.0, vD)));
          }`,
      }));
      m.position.y = y;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });
  }

  update(dt, camera, flash) {
    this.time.value += dt;
    this.flash.value = flash;
    this.sky.position.copy(camera.position);
    for (const r of this.ridges) {
      r.position.set(camera.position.x, r.userData.high / 2 - 2, camera.position.z - r.userData.far);
      r.material.uniforms.shift.value = camera.position.x / 2400 - camera.position.z / 60000;
    }
    for (const m of this.mists) { m.position.x = camera.position.x; m.position.z = camera.position.z; }
  }
}
