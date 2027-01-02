import * as THREE from 'three';

const COUNT = 1400;
const BOX = new THREE.Vector3(56, 46, 64);
const FALL = new THREE.Vector3(-9, -46, 5);

/** Rain that lives in world space but wraps around the camera's view; all motion is in the vertex shader. */
export class Rain {
  #drift = new THREE.Vector3();

  constructor(scene) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.instanceCount = COUNT;
    const seeds = new Float32Array(COUNT * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));

    this.uniforms = {
      centre: { value: new THREE.Vector3() },
      drift: { value: this.#drift },
      box: { value: BOX },
      fall: { value: FALL.clone().normalize() },
    };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec4 seed;
        uniform vec3 centre, drift, box, fall;
        varying float vFade;
        void main() {
          vec3 local = mod(seed.xyz * box + drift - centre, box) - 0.5 * box;
          vec3 head = centre + local;
          vec3 side = normalize(cross(fall, head - cameraPosition));
          vec3 p = head - fall * position.y * (1.1 + seed.w * 1.5) + side * position.x * 0.018;
          vFade = (0.10 + 0.24 * seed.w) * (1.0 - position.y) * (1.0 - smoothstep(0.35, 0.5, abs(local.z) / box.z))
            * smoothstep(6.0, 18.0, distance(head, cameraPosition));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying float vFade;
        void main() { gl_FragColor = vec4(0.78, 0.7, 0.95, vFade); }`,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(dt, centre) {
    this.#drift.addScaledVector(FALL, dt);
    for (const k of ['x', 'y', 'z']) this.#drift[k] %= BOX[k]; // keep the numbers small for mobile GPU precision
    this.uniforms.centre.value.copy(centre);
  }
}
