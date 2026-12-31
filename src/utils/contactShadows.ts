import * as THREE from "three";
import type { GKData } from "./goalkeepers";

/** Soft dark patches on the grass: a cheap stand-in for shadow maps on TVs, and extra weight under the feet elsewhere. */
export function createContactShadows(
  ball: THREE.Object3D,
  kicker: THREE.Object3D,
  keeper: THREE.Object3D,
  strength = 1,
) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(0,0,0,1)");
  gradient.addColorStop(0.45, "rgba(0,0,0,0.7)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const map = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const group = new THREE.Group();
  group.name = "contact-shadows";
  const patch = (width: number, depth: number, opacity: number) => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ map, transparent: true, opacity: opacity * strength, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    // Just above the painted lines and penalty spot.
    mesh.position.y = 0.045;
    mesh.scale.set(width, depth, 1);
    group.add(mesh);
    return mesh;
  };
  const ballPatch = patch(0.5, 0.42, 0.6);
  const kickerPatch = patch(1.1, 0.8, 0.5);
  const keeperPatch = patch(1.4, 0.8, 0.5);
  const position = new THREE.Vector3();
  return {
    group,
    update(keeperData: GKData) {
      ballPatch.visible = ball.visible;
      ballPatch.position.x = ball.position.x;
      ballPatch.position.z = ball.position.z;
      ballPatch.material.opacity = (0.6 * strength) / (1 + Math.max(0, ball.position.y - 0.15) * 1.5);
      kickerPatch.position.x = kicker.position.x;
      kickerPatch.position.z = kicker.position.z;
      // The human dive moves the hips joint, while Pokémon move the whole group.
      const hips = keeperData.custom?.player.joints()["hips"];
      (hips ?? keeper).getWorldPosition(position);
      keeperPatch.visible = keeper.visible;
      keeperPatch.position.x = position.x;
      keeperPatch.position.z = position.z;
    },
  };
}
