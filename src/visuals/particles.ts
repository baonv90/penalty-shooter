import * as THREE from "three";

/**
 * Particles whose whole flight is a formula of their age, evaluated in the vertex shader.
 * The CPU only sets a clock and a few uniforms, whatever the number of particles.
 */
function createSheets(count: number, random: () => number) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute("position", base.attributes.position);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  return geometry;
}

const SPIN = `
  mat3 tumble(float a, float b) {
    float ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
    return mat3(cb, 0.0, -sb, sa * sb, ca, sa * cb, ca * sb, -sa, ca * cb);
  }`;

/** Paper fired from both sides of the goal after a goal. */
export function createConfetti(tv: boolean) {
  const uniforms = {
    age: { value: -1 },
    colors: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
  };
  const mesh = new THREE.Mesh(
    createSheets(tv ? 110 : 260, Math.random),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      transparent: true,
      toneMapped: false,
      vertexShader: `attribute vec4 seed; uniform float age; uniform vec3 colors[3]; varying vec3 vColor; varying float vFade; ${SPIN}
        void main() {
          float side = seed.x < 0.5 ? -1.0 : 1.0;
          float life = max(0.0, age - seed.w * 0.22);
          // Air drag: paper leaves fast, then flutters down at a steady speed.
          float travelled = (1.0 - exp(-life * 2.6)) / 2.6;
          vec3 launch = vec3(-side * (2.0 + seed.y * 8.5), 9.0 + seed.z * 9.0, 1.0 + seed.w * 9.0);
          vec3 place = vec3(side * 5.2, 0.4, -4.6) + launch * travelled;
          place.y -= max(0.0, life - 0.35) * (0.9 + seed.y * 0.7);
          place.x += sin(life * (2.0 + seed.z * 3.0) + seed.w * 20.0) * 0.28;
          mat3 turn = tumble(life * (5.0 + seed.x * 9.0) + seed.y * 6.0, life * (3.0 + seed.z * 7.0));
          vec3 paper = turn * (position * vec3(0.1, 0.17, 1.0));
          vec3 facing = turn * vec3(0.0, 0.0, 1.0);
          float pick = fract(seed.w * 7.31) * 3.0;
          vColor = (pick < 1.0 ? colors[0] : pick < 2.0 ? colors[1] : colors[2]) * (0.72 + 0.45 * abs(facing.y));
          vFade = step(0.001, life) * (1.0 - smoothstep(2.6, 3.4, life)) * step(0.0, place.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(place + paper, 1.0);
        }`,
      fragmentShader: `varying vec3 vColor; varying float vFade;
        void main() { if (vFade <= 0.01) discard; gl_FragColor = vec4(vColor, vFade);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.name = "confetti";
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    object: mesh,
    fire(shirt: number) {
      uniforms.colors.value[0].setHex(shirt);
      uniforms.colors.value[1].setHex(0xffd34d);
      uniforms.colors.value[2].setHex(0xffffff);
      uniforms.age.value = 0;
      mesh.visible = true;
    },
    clear() {
      mesh.visible = false;
    },
    update(delta: number) {
      if (!mesh.visible) return;
      uniforms.age.value += delta;
      if (uniforms.age.value > 3.7) mesh.visible = false;
    },
  };
}

/** Blades and soil thrown up where the boot meets the ball. */
export function createTurfBurst(grass: number) {
  const uniforms = { age: { value: -1 }, grass: { value: new THREE.Color(grass) } };
  const mesh = new THREE.Mesh(
    createSheets(34, Math.random),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `attribute vec4 seed; uniform float age; uniform vec3 grass; varying vec3 vColor; ${SPIN}
        void main() {
          vec3 velocity = vec3((seed.x - 0.5) * 2.6, 1.2 + seed.y * 2.6, -0.6 - seed.z * 3.4);
          vec3 place = vec3((seed.w - 0.5) * 0.2, 0.03, 2.05) + velocity * age;
          place.y -= 4.9 * age * age;
          float size = (0.018 + seed.w * 0.032) * step(0.0, place.y) * (1.0 - smoothstep(0.55, 0.9, age));
          vec3 clod = tumble(age * 11.0 + seed.x * 6.0, age * 8.0 * seed.y) * (position * vec3(size, size * 2.4, 1.0));
          vColor = mix(grass, vec3(0.13, 0.08, 0.035), step(0.72, seed.z)) * (0.7 + seed.x * 0.6);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(place + clod, 1.0);
        }`,
      fragmentShader: `varying vec3 vColor; void main() { gl_FragColor = vec4(vColor, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.name = "turf-burst";
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    object: mesh,
    /** Seconds since the strike; anything outside the burst hides it. */
    setAge(age: number) {
      mesh.visible = age >= 0 && age < 0.9;
      uniforms.age.value = age;
    },
  };
}

/** Cherry petals drifting across the garden. */
export function createPetals(tv: boolean) {
  const uniforms = { time: { value: 0 } };
  const mesh = new THREE.Mesh(
    createSheets(tv ? 36 : 80, Math.random),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `attribute vec4 seed; uniform float time; varying float vShade; ${SPIN}
        void main() {
          float fall = fract(seed.x + time * (0.045 + seed.y * 0.035));
          vec3 place = vec3((seed.z - 0.5) * 24.0 + fall * 3.0, 6.5 * (1.0 - fall), -9.0 + seed.w * 15.0);
          place.x += sin(time * (0.8 + seed.y) + seed.w * 30.0) * 0.5;
          float size = 0.075 * smoothstep(0.0, 0.08, fall) * (1.0 - smoothstep(0.94, 1.0, fall));
          mat3 turn = tumble(time * (1.4 + seed.z * 2.0) + seed.x * 9.0, time * (1.0 + seed.y * 2.0));
          vShade = 0.8 + 0.2 * abs((turn * vec3(0.0, 0.0, 1.0)).y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(place + turn * (position * vec3(size, size * 1.35, 1.0)), 1.0);
        }`,
      fragmentShader: `varying float vShade; void main() { gl_FragColor = vec4(vec3(0.95, 0.62, 0.71) * vShade, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.name = "cherry-petals";
  mesh.frustumCulled = false;
  return { object: mesh, update: (delta: number) => { uniforms.time.value += delta; } };
}
