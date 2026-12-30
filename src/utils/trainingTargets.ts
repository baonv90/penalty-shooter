import * as THREE from "three";
import { GOAL } from "./shotSimulation";
import { BALL_RADIUS } from "./penaltyPhysics";

export const TRAINING_SECONDS = 60;
export const TARGET_RADIUS = 0.4;
export const TARGET_COUNT = 3;

export interface TrainingTarget {
  id: number;
  x: number;
  y: number;
  points: number;
}

// Farther from the middle is worth more; every spot is inside the aiming range.
const SPOTS = [
  [-2.85, 1.7, 30], [2.85, 1.7, 30], [-2.85, 0.55, 30], [2.85, 0.55, 30],
  [-1.45, 1.7, 20], [1.45, 1.7, 20], [-1.45, 0.55, 20], [1.45, 0.55, 20],
  [0, 1.7, 10], [0, 0.55, 10],
] as const;

/** Keep the targets still standing and hang new ones in free spots, never where one was just hit. */
export function nextTargets(current: TrainingTarget[], hitId?: number): TrainingTarget[] {
  let id = Math.max(0, ...current.map((target) => target.id));
  const result = current.map((target) => (target.id === hitId ? undefined : target));
  while (result.length < TARGET_COUNT) result.push(undefined);
  const free = SPOTS.filter(([x, y]) => !current.some((target) => target.x === x && target.y === y));
  return result.map((target) => {
    if (target) return target;
    const [[x, y, points]] = free.splice(Math.floor(Math.random() * free.length), 1);
    return { id: ++id, x, y, points };
  });
}

/** The target the ball touches as it crosses the goal line. */
export function findHitTarget(targets: TrainingTarget[], x: number, y: number) {
  return targets.find((target) => Math.hypot(target.x - x, target.y - y) < TARGET_RADIUS + BALL_RADIUS * 0.5);
}

function targetTexture(points: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const color = points === 30 ? "#dc2626" : points === 20 ? "#2563eb" : "#16a34a";
  [[63, "#ffffff"], [54, color], [38, "#ffffff"]].forEach(([radius, fill]) => {
    context.fillStyle = fill as string;
    context.beginPath();
    context.arc(64, 64, radius as number, 0, Math.PI * 2);
    context.fill();
  });
  context.fillStyle = color;
  context.font = 'bold 44px "Arial Black", Arial, sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(points), 64, 67);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Targets hung from the crossbar. Meshes are reused as targets are hit and replaced. */
export function createTrainingTargetMeshes() {
  const group = new THREE.Group();
  group.name = "training-targets";
  const materials = new Map(
    [10, 20, 30].map((points) => [points, new THREE.MeshBasicMaterial({ map: targetTexture(points), side: THREE.DoubleSide })]),
  );
  const discGeometry = new THREE.CircleGeometry(TARGET_RADIUS, 32);
  const ropeGeometry = new THREE.BufferGeometry();
  ropeGeometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.2, 0, 0, -0.2, 1, 0, 0.2, 0, 0, 0.2, 1, 0], 3));
  const ropeMaterial = new THREE.LineBasicMaterial({ color: 0xf1f5f9 });
  const pool = Array.from({ length: TARGET_COUNT }, () => {
    const disc = new THREE.Mesh(discGeometry, materials.get(10)!);
    const rope = new THREE.LineSegments(ropeGeometry, ropeMaterial);
    group.add(disc, rope);
    return { disc, rope, id: -1, age: 0, hitAge: 0 };
  });
  return {
    group,
    update(delta: number, targets: TrainingTarget[], hitId?: number) {
      pool.forEach((item, i) => {
        const target = targets[i];
        item.disc.visible = item.rope.visible = Boolean(target);
        if (!target) return;
        if (item.id !== target.id) {
          item.id = target.id;
          item.age = item.hitAge = 0;
          item.disc.material = materials.get(target.points)!;
          item.disc.position.set(target.x, target.y, GOAL.z);
          const top = target.y + TARGET_RADIUS * 0.85;
          item.rope.position.set(target.x, top, GOAL.z);
          item.rope.scale.y = Math.max(0.01, GOAL.height - top);
        }
        item.age += delta;
        if (hitId === target.id) item.hitAge += delta;
        const popped = THREE.MathUtils.smoothstep(item.age, 0, 0.25);
        const gone = THREE.MathUtils.clamp(item.hitAge / 0.45, 0, 1);
        item.disc.rotation.y = gone * Math.PI * 3;
        item.disc.scale.setScalar(Math.max(0.001, popped * (1 + Math.sin(gone * Math.PI) * 0.35) * (1 - gone * gone)));
        item.rope.visible = gone === 0;
      });
    },
  };
}
