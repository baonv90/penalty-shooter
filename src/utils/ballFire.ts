import * as THREE from "three";

const COUNT = 40;
const LIFE = 0.42;

/** Flames that trail the ball while a player is on a goal streak: one small particle pool. */
export function createBallFire(ballMaterial: THREE.MeshStandardMaterial) {
  const geometry = new THREE.BufferGeometry();
  const attribute = (size: number) =>
    new THREE.Float32BufferAttribute(new Float32Array(COUNT * size), size).setUsage(THREE.DynamicDrawUsage);
  const positions = attribute(3);
  const heat = attribute(1);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("heat", heat);
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: { pixelHeight: { value: 720 } },
      vertexShader: `attribute float heat; varying float vHeat; uniform float pixelHeight;
        void main() { vHeat = heat; vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (0.12 + heat * 0.3) * pixelHeight * projectionMatrix[1][1] * .5 / max(.5, -view.z);
          gl_Position = projectionMatrix * view; }`,
      fragmentShader: `varying float vHeat;
        void main() { float r = length(gl_PointCoord - .5) * 2.0;
          float alpha = (1.0 - smoothstep(.15, 1.0, r)) * smoothstep(0.0, .35, vHeat);
          vec3 color = mix(vec3(.85,.12,.01), vec3(1.0,.78,.16), clamp(vHeat * 1.3 - r * .5, 0.0, 1.0));
          gl_FragColor = vec4(color, alpha * .85); }`,
    }),
  );
  points.name = "ball-fire";
  points.frustumCulled = false;
  points.visible = false;
  const buffer = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    points.material.uniforms.pixelHeight.value = renderer.getDrawingBufferSize(buffer).y;
  };
  const particles = Array.from({ length: COUNT }, () => ({ age: LIFE, x: 0, y: 0, z: 0 }));
  const baseEmissive = ballMaterial.emissive.clone();
  const baseIntensity = ballMaterial.emissiveIntensity;
  const previous = new THREE.Vector3();
  let next = 0;
  let debt = 0;
  let burning = false;
  return {
    points,
    update(delta: number, ball: THREE.Object3D, active: boolean) {
      const lit = active && ball.visible;
      if (lit !== burning) {
        burning = lit;
        ballMaterial.emissive.copy(baseEmissive);
        if (lit) ballMaterial.emissive.setHex(0xff5a08);
        ballMaterial.emissiveIntensity = lit ? 0.85 : baseIntensity;
        previous.copy(ball.position);
        if (lit) for (const particle of particles) particle.age = LIFE;
      }
      points.visible = lit;
      if (!lit) return;
      // Spread new flames along the ball's path so a fast shot leaves an unbroken trail.
      debt = Math.min(COUNT, debt + delta * (COUNT / LIFE));
      const spawned = Math.floor(debt);
      debt -= spawned;
      for (let i = 0; i < spawned; i++) {
        const along = (i + 1) / spawned;
        const particle = particles[next];
        next = (next + 1) % COUNT;
        particle.age = (1 - along) * delta;
        particle.x = previous.x + (ball.position.x - previous.x) * along + (Math.random() - 0.5) * 0.18;
        particle.y = previous.y + (ball.position.y - previous.y) * along + (Math.random() - 0.4) * 0.16;
        particle.z = previous.z + (ball.position.z - previous.z) * along + (Math.random() - 0.5) * 0.18;
      }
      previous.copy(ball.position);
      particles.forEach((particle, i) => {
        particle.age += delta;
        particle.y += delta * 0.9;
        positions.setXYZ(i, particle.x, particle.y, particle.z);
        heat.setX(i, Math.max(0, 1 - particle.age / LIFE));
      });
      positions.needsUpdate = heat.needsUpdate = true;
    },
  };
}
