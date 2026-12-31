import * as THREE from "three";

const LENGTH = 16;
/** Seconds of flight that stay visible behind the ball. */
const LIFE = 0.2;

/** A thin ribbon that follows a struck ball and always faces the camera. */
export function createBallTrail(radius: number) {
  const points = Array.from({ length: LENGTH }, () => ({ position: new THREE.Vector3(), age: LIFE }));
  const positions = new THREE.Float32BufferAttribute(new Float32Array(LENGTH * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const alphas = new THREE.Float32BufferAttribute(new Float32Array(LENGTH * 2), 1).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("strength", alphas);
  const indices: number[] = [];
  for (let i = 0; i < LENGTH - 1; i++) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `attribute float strength; varying float vStrength;
        void main() { vStrength = strength; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vStrength; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, vStrength * vStrength * 0.42); }`,
    }),
  );
  mesh.name = "ball-trail";
  mesh.frustumCulled = false;
  mesh.visible = false;
  const along = new THREE.Vector3(), toCamera = new THREE.Vector3(), across = new THREE.Vector3();
  let filled = 0;
  return {
    object: mesh,
    clear() {
      filled = 0;
      mesh.visible = false;
    },
    /** `active` is false whenever the ball is resting or its movement should not be drawn. */
    update(delta: number, ball: THREE.Object3D, camera: THREE.Camera, active: boolean) {
      if (delta <= 0) return;
      for (let i = 0; i < filled; i++) points[i].age += delta;
      if (active && ball.visible) {
        const last = points.pop()!;
        last.position.copy(ball.position);
        last.age = 0;
        points.unshift(last);
        filled = Math.min(LENGTH, filled + 1);
      }
      while (filled > 0 && points[filled - 1].age >= LIFE) filled--;
      mesh.visible = filled > 2;
      if (!mesh.visible) return;
      for (let i = 0; i < LENGTH; i++) {
        const { position, age } = points[Math.min(i, filled - 1)];
        const next = points[Math.min(i + 1, filled - 1)].position;
        const previous = points[Math.max(0, Math.min(i, filled - 1) - 1)].position;
        along.subVectors(previous, next);
        toCamera.subVectors(camera.position, position);
        across.crossVectors(along, toCamera).normalize();
        const strength = i < filled ? Math.max(0, 1 - age / LIFE) : 0;
        across.multiplyScalar(radius * (0.25 + strength * 0.6));
        positions.setXYZ(i * 2, position.x + across.x, position.y + across.y, position.z + across.z);
        positions.setXYZ(i * 2 + 1, position.x - across.x, position.y - across.y, position.z - across.z);
        alphas.setX(i * 2, strength);
        alphas.setX(i * 2 + 1, strength);
      }
      positions.needsUpdate = alphas.needsUpdate = true;
    },
  };
}
