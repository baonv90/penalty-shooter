import * as THREE from "three";
import { BALL_RADIUS } from "../utils/penaltyPhysics";
import { GOAL } from "../utils/shotSimulation";
import type { ShotPhase } from "../hooks/useShotCycle";

/** Shared by the 3D guides; the matching CSS tokens live in index.css. */
export const GUIDE_COLORS = { good: 0x5df2a5, close: 0xffc94d, poor: 0xff6259, neutral: 0xffffff };

const DOTS = 15;
const CHEVRONS = 5;

function createChevron() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.3, 0);
  shape.lineTo(0, 0.3);
  shape.lineTo(0.3, 0);
  shape.lineTo(0.3, -0.2);
  shape.lineTo(0, 0.1);
  shape.lineTo(-0.3, -0.2);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/** One interface for the three decisions of a shot: direction, height and timing. */
export function createAimGuide() {
  const group = new THREE.Group();
  group.name = "aim-guide";
  const flat = (color: number, opacity = 1) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

  // Direction: chevrons that flow along the grass from the ball.
  const pointer = new THREE.Group();
  pointer.position.set(0, 0.05, 2);
  const chevron = createChevron();
  const chevrons = Array.from({ length: CHEVRONS }, () => {
    const mesh = new THREE.Mesh(chevron, flat(GUIDE_COLORS.close));
    mesh.rotation.x = -Math.PI / 2;
    pointer.add(mesh);
    return mesh;
  });

  // Height: a dotted flight path to the chosen spot.
  const dotGeometry = new THREE.CircleGeometry(0.045, 12);
  const path = Array.from({ length: DOTS }, () => new THREE.Mesh(dotGeometry, flat(GUIDE_COLORS.neutral)));

  const reticle = new THREE.Group();
  const overlay = (geometry: THREE.BufferGeometry, color: number, opacity: number) => {
    const material = flat(color, opacity);
    material.depthTest = false;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 10;
    reticle.add(mesh);
    return mesh;
  };
  overlay(new THREE.RingGeometry(0.235, 0.345, 40), 0x06141c, 0.5);
  const reticleRing = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const arc = overlay(new THREE.RingGeometry(0.255, 0.325, 12, 1, (i * Math.PI) / 2 + 0.2, Math.PI / 2 - 0.4), GUIDE_COLORS.close, 1);
    reticleRing.add(arc);
  }
  reticle.add(reticleRing);
  overlay(new THREE.CircleGeometry(0.055, 16), GUIDE_COLORS.neutral, 1);

  // Timing: a ring closes on a fixed band around the ball.
  const timing = new THREE.Group();
  timing.position.set(0, 0.05, 2);
  timing.rotation.x = -Math.PI / 2;
  const zone = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.36, 48), flat(GUIDE_COLORS.good, 0.32));
  const zoneEdge = new THREE.Mesh(new THREE.RingGeometry(0.352, 0.372, 48), flat(GUIDE_COLORS.good, 0.95));
  const closing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.285, 56), flat(GUIDE_COLORS.good));
  closing.position.z = 0.004;
  timing.add(zone, zoneEdge, closing);
  group.add(pointer, ...path, reticle, timing);

  const from = new THREE.Vector3(0, BALL_RADIUS, 2);
  return {
    group,
    update(time: number, camera: THREE.Camera, state: { phase: ShotPhase; visible: boolean; x: number; y: number; scale: number }) {
      const { phase, x, y, scale } = state;
      const aiming = state.visible && phase === "aiming";
      const height = state.visible && phase === "height";
      const timed = state.visible && phase === "timing";
      pointer.visible = aiming;
      reticle.visible = height || timed;
      timing.visible = timed;
      if (aiming) {
        pointer.rotation.y = Math.atan2(-x, 2 - GOAL.z);
        chevrons.forEach((mesh, i) => {
          const along = (i / CHEVRONS + time * 0.55) % 1;
          mesh.position.z = -0.4 - along * 2.9;
          mesh.scale.setScalar(1.1 - along * 0.35);
          (mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.sin(along * Math.PI) * 1.5);
        });
      }
      path.forEach((dot, i) => {
        dot.visible = height || timed;
        if (!dot.visible) return;
        const along = (i + 1 + ((time * 1.6) % 1)) / (DOTS + 2);
        const lift = Math.sin(along * Math.PI) * (0.18 + y * 0.22);
        dot.position.set(x * along, from.y + (y - from.y) * along + lift, from.z + (GOAL.z - from.z) * along);
        dot.quaternion.copy(camera.quaternion);
        dot.scale.setScalar(1.05 - along * 0.1);
        (dot.material as THREE.MeshBasicMaterial).opacity = Math.sin(Math.min(1, along * 1.05) * Math.PI) * (timed ? 0.4 : 0.85);
      });
      if (reticle.visible) {
        reticle.position.set(x, y, GOAL.z);
        reticle.quaternion.copy(camera.quaternion);
        reticleRing.rotation.z = time * 0.9;
        reticle.scale.setScalar(timed ? 0.92 : 1 + Math.sin(time * 7) * 0.04);
      }
      if (timed) {
        closing.scale.setScalar(scale);
        const quality = scale <= 1.3 ? "good" : scale <= 1.8 ? "close" : "poor";
        (closing.material as THREE.MeshBasicMaterial).color.setHex(GUIDE_COLORS[quality]);
        (zone.material as THREE.MeshBasicMaterial).opacity = quality === "good" ? 0.62 : 0.28;
      }
    },
  };
}
