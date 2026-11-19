import * as THREE from "three";
import { cloneCharizardAsset } from "./charizardAssets";
import { disposeScene } from "./penaltyPhysics";

/** A small fixed particle pool: no allocations or new GPU resources during an attack. */
export function createCharizardFire() {
  const group = new THREE.Group();
  group.name = "charizard-fire-effects";
  const source = cloneCharizardAsset("fire");
  source.updateMatrixWorld(true);
  const flameGeometry = new THREE.BufferGeometry();
  const vertices: number[] = [];
  source.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const cutoff = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.48;
    const positions = geometry.attributes.position;
    const point = new THREE.Vector3();
    for (let i = 0; i < (geometry.index?.count ?? positions.count); i += 3) {
      const indices = [0, 1, 2].map(j => geometry.index ? geometry.index.getX(i + j) : i + j);
      if (indices.some(index => positions.getY(index) < cutoff)) continue;
      for (const index of indices) {
        point.fromBufferAttribute(positions, index);
        vertices.push(point.x, point.y, point.z);
      }
    }
    geometry.dispose();
  });
  disposeScene(source);
  flameGeometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  flameGeometry.computeBoundingBox();
  const bounds = flameGeometry.boundingBox!;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  flameGeometry.translate(-center.x, -bounds.min.y, -center.z);
  flameGeometry.scale(1 / Math.max(size.x, size.z), 1 / size.y, 1 / Math.max(size.x, size.z));
  const uniforms = { time: { value: 0 }, opacity: { value: 0 } };
  const flameMaterial = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `uniform float time; varying vec3 vPoint;
      void main() { vec3 p = position; vPoint = p;
        p.x += sin(p.y * 14.0 - time * 24.0) * p.y * .11;
        p.z += cos(p.y * 17.0 - time * 19.0) * p.y * .09;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float time; uniform float opacity; varying vec3 vPoint;
      void main() { float heat = clamp(1.0 - vPoint.y, 0.0, 1.0);
        vec3 color = mix(vec3(1.0,.12,.005), vec3(1.0,.85,.32), heat);
        float flicker = .75 + .25 * sin(time * 32.0 + vPoint.y * 18.0);
        gl_FragColor = vec4(color, opacity * flicker * (1.0 - vPoint.y * .6)); }`,
  });
  const flames = Array.from({ length: 10 }, () => {
    const mesh = new THREE.Mesh(flameGeometry, flameMaterial);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const makeParticles = (count: number, additive: boolean) => {
    const geometry = new THREE.BufferGeometry();
    const positions = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const sizes = new THREE.Float32BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
    const alphas = new THREE.Float32BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", positions);
    geometry.setAttribute("particleSize", sizes);
    geometry.setAttribute("particleAlpha", alphas);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { color: { value: new THREE.Color(additive ? 0xff9b20 : 0x777a7d) } },
      vertexShader: `attribute float particleSize; attribute float particleAlpha; varying float opacity;
        void main() { vec4 view = modelViewMatrix * vec4(position, 1.0); opacity = particleAlpha;
          gl_PointSize = min(160.0, particleSize * 700.0 / max(.5, -view.z)); gl_Position = projectionMatrix * view; }`,
      fragmentShader: `uniform vec3 color; varying float opacity;
        void main() { float r = length(gl_PointCoord - .5); float alpha = 1.0 - smoothstep(.08, .5, r);
          gl_FragColor = vec4(color, alpha * opacity); }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    group.add(points);
    return { positions, sizes, alphas, points };
  };
  const sparks = makeParticles(70, true);
  const smoke = makeParticles(32, false);
  const ash = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 1 }), 36);
  ash.name = "falling-ball-ash";
  ash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ash.frustumCulled = false;
  group.add(ash);
  const burningBall = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x322318 }));
  const emberShell = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8a12, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  burningBall.add(emberShell);
  group.add(burningBall);
  const light = new THREE.PointLight(0xff6a12, 0, 7, 2);
  const debris = Array.from({ length: ash.count }, (_, i) => ({
    x: Math.sin(i * 13.7) * (0.35 + i % 5 * 0.14),
    y: 0.7 + i % 7 * 0.23,
    z: Math.cos(i * 9.3) * (0.35 + i % 4 * 0.14),
  }));
  const origin = new THREE.Vector3();
  const impact = new THREE.Vector3();
  const end = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const transform = new THREE.Object3D();
  let age = -1;
  const reset = () => {
    age = -1;
    group.visible = false;
    light.intensity = 0;
  };
  reset();
  return { group, light, reset,
    destroyBall(position: THREE.Vector3) { impact.copy(position); age = 0; },
    update(delta: number, time: number, mouth: THREE.Object3D | undefined, ball: THREE.Vector3, breathing: boolean) {
      if (age >= 0) age += delta;
      const burning = age >= 0;
      group.visible = breathing || (burning && age < 2.7);
      if (!group.visible) { light.intensity = 0; return; }
      burningBall.visible = burning && age < 0.24;
      burningBall.position.copy(impact);
      burningBall.scale.setScalar(Math.max(0.001, 1 - age / 0.24));
      emberShell.scale.setScalar(1 + Math.sin(time * 80) * 0.2);
      mouth?.getWorldPosition(origin);
      end.copy(burning ? impact : ball);
      axis.subVectors(end, origin);
      const length = axis.length();
      axis.normalize();
      uniforms.time.value = time;
      uniforms.opacity.value = breathing ? (burning ? Math.max(0, 1 - age / 0.35) : 0.75) : 0;
      flames.forEach((flame, i) => {
        const t = i / flames.length;
        flame.position.lerpVectors(origin, end, t);
        flame.quaternion.setFromUnitVectors(up, axis);
        flame.rotateY(time * 7 + i * 2);
        const width = (0.22 + t * 0.66) * (1 + Math.sin(time * 35 + i) * 0.15);
        flame.scale.set(width, length / 5, width);
        flame.visible = uniforms.opacity.value > 0;
      });
      light.position.copy(burning ? impact : origin);
      light.intensity = breathing ? (burning ? Math.max(0, 12 * (1 - age / 0.5)) : 8) : 0;
      for (let i = 0; i < sparks.positions.count; i++) {
        const t = (time * 4 + i * 0.137) % 1;
        const r = (0.06 + t * 0.4) * Math.sin(i * 9.1);
        sparks.positions.setXYZ(i, origin.x + (end.x - origin.x) * t + r,
          origin.y + (end.y - origin.y) * t + Math.cos(i * 4 + time * 12) * r,
          origin.z + (end.z - origin.z) * t + Math.sin(i * 3 + time * 9) * r);
        sparks.sizes.setX(i, 0.04 + (i % 4) * 0.02);
        sparks.alphas.setX(i, breathing ? Math.max(0, 1 - Math.max(age, 0) / 0.7) : 0);
      }
      for (let i = 0; i < smoke.positions.count; i++) {
        const a = Math.max(0, age - i * 0.012);
        const spread = 0.08 + a * 0.22;
        smoke.positions.setXYZ(i, impact.x + Math.sin(i * 8.3 + a) * spread + a * 0.12,
          impact.y + a * (0.5 + i % 4 * 0.08), impact.z + Math.cos(i * 5.1) * spread);
        smoke.sizes.setX(i, 0.12 + a * 0.38);
        smoke.alphas.setX(i, burning ? Math.min(1, a * 8) * Math.max(0, 1 - a / 2.6) * 0.32 : 0);
      }
      ash.visible = burning;
      if (burning) {
        debris.forEach((velocity, i) => {
          const t = Math.max(0, age - 0.12 - i * 0.003);
          const landing = (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * 9.81 * Math.max(0, impact.y - 0.025))) / 9.81;
          const fall = Math.min(t, landing);
          transform.position.set(impact.x + velocity.x * fall, Math.max(0.025, impact.y + velocity.y * fall - 4.905 * fall * fall), impact.z + velocity.z * fall);
          transform.rotation.set(fall * 8 + i, fall * 5 + i * 2, fall * 11);
          const size = (0.025 + i % 4 * 0.012) * Math.max(0.01, Math.min(1, (2.7 - age) * 3));
          transform.scale.set(size, size * 0.35, size * 0.8);
          transform.updateMatrix();
          ash.setMatrixAt(i, transform.matrix);
        });
        ash.instanceMatrix.needsUpdate = true;
      }
      for (const particles of [smoke, sparks]) {
        particles.positions.needsUpdate = particles.sizes.needsUpdate = particles.alphas.needsUpdate = true;
      }
    },
  };
}
