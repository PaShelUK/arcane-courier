import * as THREE from 'three';
import { NIGHT } from './palette.js';

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }`;

/** Far towers: red marks the shape, green a cool window, blue an amber one. */
function skylineTexture(seed, tall) {
  const c = Object.assign(document.createElement('canvas'), { width: 2048, height: 256 });
  const g = c.getContext('2d');
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let x = 0; x < 2048;) {
    const high = rnd() < tall, w = 16 + rnd() * (high ? 34 : 52), h = high ? 120 + rnd() * 110 : 40 + rnd() * 70;
    g.fillStyle = '#f00';
    g.fillRect(x, 256 - h, w, h);
    if (high) { g.fillRect(x + w * 0.2, 256 - h - 12, w * 0.6, 12); g.fillRect(x + w * 0.48, 256 - h - 24, 2, 14); }
    const cool = rnd() < 0.6;
    for (let y = 256 - h + 5; y < 250; y += 5) for (let k = x + 3; k < x + w - 4; k += 5) if (rnd() < 0.22) {
      g.fillStyle = (rnd() < 0.85) === cool ? '#ff0' : '#f0f';
      g.fillRect(k, y, 2.4, 2.4);
    }
    x += w * (0.75 + rnd() * 0.35);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Everything behind and between the towers: storm clouds, searchlights, far skylines, the wet street and low mist. */
export class Backdrop {
  constructor(scene) {
    const colour = (hex) => ({ value: new THREE.Color(hex) });
    this.flash = { value: 0 };
    this.time = { value: 0 };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(185, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { horizon: colour(NIGHT.horizon), zenith: colour(NIGHT.zenith), haze: colour(NIGHT.haze), cool: colour(NIGHT.mist), flash: this.flash, time: this.time },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform vec3 horizon, zenith, haze, cool; uniform float flash, time; ${NOISE}
        float beam(vec3 d, float x, float sway) {
          float up = max(d.y + 0.05, 0.0), centre = x + sin(time * 0.13 + x * 9.0) * sway * up;
          return exp(-abs(d.x - centre) / (0.008 + up * 0.05)) * smoothstep(0.55, 0.05, up) * step(d.z, 0.0);
        }
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = mix(horizon, zenith, smoothstep(0.0, 0.55, d.y));
          // Storm clouds: billows lit from below and behind, so each has a bright edge and a dark belly
          vec2 p = d.xz / max(d.y + 0.24, 0.08) * 1.5 + time * vec2(0.006, 0.012);
          p += fbm(p * 0.9) * 0.9;
          float n = fbm(p) + noise(p * 9.0) * 0.07, cloud = smoothstep(0.36, 0.66, n);
          float torn = clamp((n - fbm(p + vec2(0.05, 0.22))) * 3.2 + 0.12, 0.0, 1.0) * cloud;
          float low = exp(-max(d.y, 0.0) * 2.2);
          c = mix(c, zenith * 1.8 + horizon * 0.12, cloud * 0.7);
          c += cool * torn * (0.2 + 0.55 * low);
          c += mix(haze, cool, smoothstep(0.05, 0.5, abs(d.x + 0.12))) * exp(-abs(d.y) * 9.0) * 0.16 * step(d.z, 0.0);
          c += vec3(0.5, 0.75, 1.0) * (beam(d, -0.34, 0.9) + beam(d, 0.12, 1.2) + beam(d, 0.5, 0.8)) * 0.07 * (0.6 + cloud);
          c += vec3(0.7, 0.75, 1.0) * flash * (0.15 + torn * 1.6 + cloud * 0.4) * 0.4;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10; // after the city, so hidden sky costs nothing
    scene.add(this.sky);

    this.ridges = [[172, 74, 0.85, 11, 0.24], [150, 50, 0.62, 29, 0.16]].map(([far, high, haze, seed, tall], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(520, high), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { map: { value: skylineTexture(seed, tall) }, horizon: colour(NIGHT.horizon), zenith: colour(NIGHT.zenith), haze: { value: haze }, shift: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec3 horizon, zenith; uniform float haze, shift;
          void main() {
            vec4 t = texture2D(map, vec2(vUv.x * 1.4 + shift, vUv.y));
            vec3 c = mix(mix(zenith, horizon, haze * 0.8), horizon, smoothstep(0.5, 0.0, vUv.y));
            c += 0.75 * (vec3(0.3, 0.9, 1.0) * t.g + vec3(1.3, 0.62, 0.18) * t.b) * t.a * (1.0 - haze * 0.6);
            gl_FragColor = vec4(c, t.a);
          }`,
      }));
      m.userData = { far, high };
      m.renderOrder = -9 + i;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });

    const flat = (size, y, uniforms, fragmentShader, more) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        fog: false, uniforms: { time: this.time, ...uniforms }, fragmentShader: `varying vec2 vP; varying float vD; uniform float time; ${NOISE} ${fragmentShader}`, ...more,
        vertexShader: 'varying vec2 vP; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; vD = distance(w.xyz, cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
      }));
      m.position.y = y;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    // Wet tarmac: signs above smear into long streaks of colour towards the rider
    const street = flat(400, 0, { horizon: colour(NIGHT.horizon) }, `uniform vec3 horizon;
      void main() {
        float ripple = noise(vP * vec2(3.0, 9.0));
        float a = smoothstep(0.5, 0.85, noise(vP * vec2(0.55, 0.07) + ripple * 0.25)), b = smoothstep(0.55, 0.9, noise(vP * vec2(0.6, 0.06) + 40.0 + ripple * 0.25));
        vec3 c = vec3(0.012, 0.011, 0.022) + vec3(0.75, 0.05, 0.26) * a * (0.5 + ripple) * 0.7 + vec3(0.04, 0.5, 0.68) * b * (0.5 + ripple) * 0.7;
        float f = vD * 0.0115;
        gl_FragColor = vec4(mix(horizon, c, exp(-f * f)), 1.0);
      }`);
    const mists = [[3, 0.5, NIGHT.haze]].map(([y, power, hex], i) => flat(260, y, { tint: colour(hex), power: { value: power }, seed: { value: i * 17 } }, `uniform vec3 tint; uniform float power, seed;
      void main() {
        float n = smoothstep(0.35, 0.8, fbm(vP * 0.055 + seed + vec2(time * 0.05, time * 0.02)));
        gl_FragColor = vec4(tint * 0.4, n * power * smoothstep(8.0, 24.0, vD) * (1.0 - smoothstep(70.0, 125.0, vD)));
      }`, { transparent: true, depthWrite: false }));
    street.renderOrder = 5; // after the buildings, which cover most of it
    this.mists = mists;
    this.ground = [street, ...mists];
  }

  update(dt, camera, flash) {
    this.time.value += dt;
    this.flash.value = flash;
    this.sky.position.copy(camera.position);
    for (const r of this.ridges) {
      r.position.set(camera.position.x, r.userData.high / 2 - 2, camera.position.z - r.userData.far);
      r.material.uniforms.shift.value = camera.position.x / 2400 - camera.position.z / 60000;
    }
    for (const m of this.ground) { m.position.x = camera.position.x; m.position.z = camera.position.z; }
  }
}
