import * as THREE from "three";
import { GOAL } from "../utils/shotSimulation";

/**
 * Rope grid whose back, sides and roof meet at the same edges. Hits travel through it as a damped
 * wave computed on the GPU from the impact point and its age, so a replay can show any moment again.
 */
export function createGoalNet() {
  const { halfWidth, height, depth } = GOAL;
  const vertices: number[] = [];
  const xs = Array.from({ length: 42 }, (_, i) => -halfWidth + (i / 41) * halfWidth * 2);
  const ys = Array.from({ length: 15 }, (_, i) => (i / 14) * height);
  const zs = Array.from({ length: 10 }, (_, i) => (-i / 9) * depth);
  // Ropes are split at every knot so that they can bend.
  const rope = (count: number, at: (t: number) => [number, number, number]) => {
    for (let i = 0; i < count; i++) vertices.push(...at(i / count), ...at((i + 1) / count));
  };
  const lerp = THREE.MathUtils.lerp;
  for (const x of xs) {
    rope(14, (t) => [x, t * height, -depth]);
    rope(4, (t) => [x, height, -t * depth]);
  }
  for (const y of ys) {
    rope(41, (t) => [lerp(-halfWidth, halfWidth, t), y, -depth]);
    for (const x of [-halfWidth, halfWidth]) rope(4, (t) => [x, y, -t * depth]);
  }
  for (const z of zs) {
    rope(21, (t) => [lerp(-halfWidth, halfWidth, t), height, z]);
    for (const x of [-halfWidth, halfWidth]) rope(7, (t) => [x, t * height, z]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeBoundingSphere();
  // The moving ropes must not be culled by their resting bounds.
  geometry.boundingSphere!.radius += 0.6;

  const uniforms = {
    hitPoint: { value: new THREE.Vector3() },
    hitPush: { value: new THREE.Vector3() },
    hitAge: { value: -1 },
  };
  const material = new THREE.LineBasicMaterial({ color: 0xf2f7f4, transparent: true, opacity: 0.62, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = "uniform vec3 hitPoint; uniform vec3 hitPush; uniform float hitAge;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      // Slack ropes hang a little between the frame and the ground.
      float slack = clamp(-position.z / ${depth.toFixed(2)}, 0.0, 1.0);
      transformed.y -= slack * (0.03 + 0.05 * abs(sin(position.x * 1.7))) * step(${(height - 0.01).toFixed(2)}, position.y);
      if (hitAge >= 0.0) {
        float reach = distance(position, hitPoint);
        float pull = exp(-reach * reach * 0.9) * exp(-hitAge * 3.2) * min(1.0, hitAge * 22.0);
        float wave = sin(reach * 4.2 - hitAge * 17.0) * exp(-reach * 0.75) * exp(-hitAge * 3.0) * smoothstep(0.0, 0.12, hitAge);
        // The front edge stays tied to the posts.
        transformed += hitPush * (pull * 0.62 + wave * 0.13) * smoothstep(0.0, 0.45, slack);
      }`,
    );
  };
  material.customProgramCacheKey = () => "goal-net-v2";
  const ropes = new THREE.LineSegments(geometry, material);
  const group = new THREE.Group();
  group.name = "goal-net";
  group.add(ropes);
  return {
    group,
    /** Where the ball struck, in the goal's own space, and the direction it was travelling. */
    hit(point: THREE.Vector3, direction: THREE.Vector3) {
      uniforms.hitPoint.value.copy(point);
      uniforms.hitPush.value.copy(direction).normalize();
    },
    /** Seconds since the hit; negative while the net is at rest. */
    setAge(age: number) {
      uniforms.hitAge.value = age > 2.5 ? -1 : age;
    },
  };
}
