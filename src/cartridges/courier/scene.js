import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { City, FLIGHT_X } from './city.js';
import { Rain } from './rain.js';
import { Courier } from './courier.js';
import { Backdrop } from './sky.js';
import { LOOK } from './looks.js';

const CAMERA = LOOK.low ? new THREE.Vector3(2.4, 5, 14) : new THREE.Vector3(5, 23, 21);
const FOG = LOOK.fogAt;
const LOOK_AHEAD = LOOK.low ? 16 : 7;
const MIN_FPS = 45;
const FPS_WINDOW_S = 4;

/** Final grade: cool shadows and a vignette, plus ink outlines and banded light for the storybook look. */
const GRADE = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, texel: { value: new THREE.Vector2() }, ink: { value: LOOK.ink }, shade: { value: new THREE.Vector3(...LOOK.shade) } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform vec2 texel; uniform float ink; uniform vec3 shade;
    float far(vec2 o) { float d = texture2D(tDepth, vUv + o * texel).x; return 190.0 / (190.0 - d * 189.0); } // view depth for near 1, far 190
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      if (ink > 0.5) {
        float d = far(vec2(0));
        vec2 e = vec2(1.4, 0.0);
        float bend = abs(far(e.xy) + far(-e.xy) - 2.0 * d) + abs(far(e.yx) + far(-e.yx) - 2.0 * d);
        float line = smoothstep(0.012, 0.05, bend / d) * (1.0 - smoothstep(45.0, 110.0, d));
        float steps = l * 7.0, band = (floor(steps) + smoothstep(0.35, 0.65, fract(steps))) / 7.0;
        c *= mix(1.0, (band + 0.03) / (l + 0.03), 0.75);
        c = mix(vec3(l), c, 1.28);
        c = mix(c, vec3(0.02, 0.01, 0.045), line * 0.92);
      }
      c += shade * (1.0 - smoothstep(0.0, 0.45, l));
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.3);
      c *= 1.0 - 0.42 * smoothstep(0.35, 0.85, length(vUv - 0.5));
      gl_FragColor = vec4(c, 1.0);
    }`,
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Scene {
  z = 0;
  onThunder = () => {};
  #time = 0;
  #altitude = 14;
  #speed = 0;
  #reach = 1;
  #tier = 0; // 0: everything, 1: lower resolution, 2: also no bloom or shadows
  #frames = 0;
  #frameTime = 0;
  #strikeIn = 14;
  #flash = 0;
  #ghost = null; // { gapM, rpm } while racing one
  #ghostZ = 0;
  #focus = new THREE.Vector3();
  // ?quality=high stops the automatic downgrade, for screenshots and slow test machines.
  #pinned = new URLSearchParams(location.search).get('quality') === 'high';

  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(LOOK.horizon);
    this.scene.fog = new THREE.FogExp2(LOOK.horizon, FOG);
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 190);

    this.sky = new THREE.HemisphereLight(LOOK.sky, 0x2a1608, 1.3);
    this.moon = new THREE.DirectionalLight(LOOK.moon, LOOK.moonPower);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1024, 1024);
    Object.assign(this.moon.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 130 });
    this.moon.shadow.bias = -0.002;
    this.moon.shadow.normalBias = 0.08;
    this.scene.add(this.sky, this.moon, this.moon.target);

    this.street = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x0b0e12 }));
    this.scene.add(this.street);

    this.backdrop = new Backdrop(this.scene, LOOK);
    // Bake the sky once as a reflection, so wet slate and brass pick up the moonlight.
    const pmrem = new THREE.PMREMGenerator(this.renderer), skyOnly = new THREE.Scene();
    skyOnly.add(this.backdrop.sky);
    this.scene.environment = pmrem.fromScene(skyOnly, 0, 1, 400).texture;
    this.scene.add(this.backdrop.sky);
    pmrem.dispose();

    this.city = new City(this.scene);
    this.rain = new Rain(this.scene);
    this.courier = new Courier(this.scene);
    this.ghost = new Courier(this.scene, true);

    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(1, 1) }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.5, 0.9); // works at half resolution
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE);
    this.grade.uniforms.tDepth.value = this.composer.renderTarget2.depthTexture; // the buffer RenderPass draws into
    this.composer.addPass(this.grade);

    addEventListener('resize', () => this.#resize());
    this.#resize();
  }

  #resize() {
    const w = innerWidth, h = innerHeight;
    const ratio = Math.min(devicePixelRatio, this.#tier ? 1 : 1.5);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.grade.uniforms.texel.value.set(1 / (w * ratio), 1 / (h * ratio));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Portrait phones need the camera further back; thin the fog to match so the view is no murkier.
    this.#reach = Math.min(Math.max(1, 0.95 / this.camera.aspect), 1.6);
    this.scene.fog.density = FOG / this.#reach;
    const pointScale = (h * ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.courier.trail.material.uniforms.scale.value = pointScale;
  }

  setGhost(ghost) {
    this.#ghost = ghost;
    this.ghost.root.visible = Boolean(ghost);
  }

  /** The true gap can be hundreds of metres, so it is squeezed to keep the ghost in view; the HUD has the real figure. */
  #placeGhost(dt) {
    if (!this.#ghost) return;
    const { gapM, rpm } = this.#ghost;
    const want = (gapM > 0 ? 7 : 9) * Math.tanh(gapM / 90);
    this.#ghostZ += (want - this.#ghostZ) * (1 - Math.exp(-dt * 2));
    this.ghost.update(dt, this.#time + 2, this.z + this.#ghostZ, this.#altitude + 0.4, rpm, 1, 4.2);
  }

  /** Steps quality down, and never back up, when real frames average below 45 FPS. */
  #watchFrameRate(realDt) {
    this.#frames++;
    this.#frameTime += realDt;
    if (this.#frameTime < FPS_WINDOW_S) return;
    this.fps = `${Math.round(this.#frames / this.#frameTime)} FPS, quality ${3 - this.#tier} of 3`;
    if (!this.#pinned && this.#tier < 2 && this.#frames / this.#frameTime < MIN_FPS) {
      this.#tier++;
      if (this.#tier === 2) this.moon.castShadow = this.bloom.enabled = false;
      this.#resize();
    }
    this.#frames = this.#frameTime = 0;
  }

  #weather(dt) {
    this.#strikeIn -= dt;
    if (this.#strikeIn < 0) {
      this.#strikeIn = 28 + Math.random() * 45;
      this.#flash = calm.matches ? 0 : 1;
      this.onThunder();
    }
    this.#flash *= Math.exp(-dt * 3.2);
    this.sky.intensity = 1.3 + this.#flash * 2;
  }

  render(telemetry, realDt) {
    // Fast-forward keeps the clock honest but caps how far the picture may jump in one frame.
    const dt = Math.min(telemetry.dt, 0.1);
    const { smoothedRpm: rpm } = telemetry;
    this.#time += dt;
    this.#speed += (rpm * 0.15 + 1.2 - this.#speed) * (1 - Math.exp(-dt * 1.5));
    this.z -= this.#speed * dt;
    this.#altitude += (13.2 + Math.min(rpm, 110) * 0.045 - this.#altitude) * (1 - Math.exp(-dt * 0.8));

    this.city.update(this.z, dt);
    this.courier.update(dt, this.#time, this.z, this.#altitude, rpm, this.#tier === 2 ? 1.35 : 1);
    this.#placeGhost(dt);
    this.#weather(dt);

    this.#focus.set(FLIGHT_X(this.z - 4) * 0.85 + FLIGHT_X(this.z) * 0.15, LOOK.low ? this.#altitude + 1.3 : this.#altitude * 0.55, this.z - LOOK_AHEAD);
    if (LOOK.low) this.camera.position.set(FLIGHT_X(this.z + 3) + CAMERA.x, this.#altitude + CAMERA.y * this.#reach, this.z + CAMERA.z * this.#reach);
    else this.camera.position.set(this.#focus.x + CAMERA.x, 13 + CAMERA.y * this.#reach, this.z + CAMERA.z * this.#reach);
    this.camera.lookAt(this.#focus);
    this.backdrop.update(dt, this.camera, this.#flash);

    // Move the shadow frustum in whole steps, or shadow edges crawl as the city scrolls.
    const sx = Math.round(this.#focus.x / 4) * 4, sz = Math.round((this.z - 14) / 4) * 4;
    this.moon.target.position.set(sx, 0, sz);
    this.moon.position.set(sx - 34, 58, sz - 26);
    this.street.position.set(this.#focus.x, 0, this.z);
    this.rain.update(dt, this.#focus);

    this.composer.render(dt);
    this.#watchFrameRate(realDt);
  }
}
