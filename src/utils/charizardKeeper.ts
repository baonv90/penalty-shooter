import * as THREE from "three";
import type { GKData } from "./goalkeepers";
import { cloneCharizardAsset } from "./charizardAssets";

export type CharizardAction = "fly" | "fire";
export function chooseCharizardAction(): CharizardAction {
  return Math.random() < 0.33 ? "fire" : "fly";
}

export function createCharizardKeeper(): GKData {
  const group = new THREE.Group();
  group.name = "charizard-keeper";
  const model = cloneCharizardAsset("dragon");
  model.updateMatrixWorld(true);
  model.traverse(object => {
    if (object instanceof THREE.SkinnedMesh) object.skeleton.update();
    if (object instanceof THREE.Mesh) object.castShadow = true;
    if (object instanceof THREE.Mesh && !Array.isArray(object.material) &&
        ["Material_15", "Material_16"].includes(object.material.name)) {
      const material = object.material as THREE.MeshStandardMaterial;
      object.castShadow = false;
      material.transparent = true;
      material.depthWrite = false;
      material.blending = THREE.AdditiveBlending;
      material.emissive.setHex(0xff6a10);
      material.emissiveIntensity = 1.5;
      material.toneMapped = false;
      // The imported tail flame stores an inverted monochrome transparency mask.
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>",
          "#include <map_fragment>\n diffuseColor.rgb = vec3(1.0, .35, .015); diffuseColor.a = (1.0 - sampledDiffuseColor.r) * .8;");
      };
      material.customProgramCacheKey = () => "charizard-tail-flame";
    }
  });
  const head = model.getObjectByName("Head_25")!;
  const neck = model.getObjectByName("Neck1_28")!;
  const forward = head.getWorldPosition(new THREE.Vector3()).sub(neck.getWorldPosition(new THREE.Vector3()));
  model.rotation.y = -Math.atan2(forward.x, forward.z);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 2.15 / size.y;
  model.scale.multiplyScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale, 0);
  group.add(model);
  const mouth = new THREE.Object3D();
  mouth.name = "flame-mouth";
  // The jaw's child tongue provides the actual mouth opening in this imported rig.
  const tongue = model.getObjectByName("Tongue_23")!;
  tongue.add(mouth);
  const wingL = model.getObjectByName("LFeeler1_5")!;
  const wingR = model.getObjectByName("RFeeler1_11")!;
  const jaw = model.getObjectByName("Jaw_24")!;
  const armL = model.getObjectByName("LShoulder_21")!;
  const armR = model.getObjectByName("RShoulder_38")!;
  const tail = model.getObjectByName("Tail1_57")!;
  const parts = [wingL, wingR, jaw, armL, armR, head, tail];
  const rest = parts.map(part => part.quaternion.clone());
  const rotation = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const pose = (index: number, x: number, y: number, z: number, angle: number) => {
    axis.set(x, y, z);
    parts[index].quaternion.copy(rest[index]).multiply(rotation.setFromAxisAngle(axis, angle));
  };
  return {
    group, scale: 1, speedMultiplier: 1.65, diveHeight: 1.1,
    pokemon: { mouth, animate(time, elapsed, duration, targetY, targetX, action) {
      const flying = elapsed >= 0 && action === "fly";
      const push = flying ? THREE.MathUtils.smoothstep(elapsed / duration, 0, 1) : 0;
      const settle = flying ? 1 - THREE.MathUtils.smoothstep((elapsed - 0.65) / 0.7, 0, 1) : 1;
      const attacking = action === "fire" && elapsed >= 0;
      const flap = Math.sin(time * (attacking ? 14 : flying ? 22 : 5)) * (attacking ? 0.35 : flying ? 0.5 : 0.16);
      pose(0, 0, 0, 1, flap);
      pose(1, 0, 0, 1, -flap);
      pose(2, 1, 0, 0, action === "fire" && elapsed >= 0 ? 0.85 : 0.06);
      pose(3, 1, 0, 0, -push * 0.7);
      pose(4, 1, 0, 0, -push * 0.7);
      pose(5, 0, 1, 0, action === "fire" ? Math.atan2(targetX, 4) * 0.35 : 0);
      pose(6, 0, 0, 1, Math.sin(time * 3) * 0.08);
      group.position.y = flying
        ? push * Math.max(0.2, targetY - 1.05) * settle + Math.sin(Math.min(elapsed / 0.8, 1) * Math.PI) * 0.25
        : 0.025 + Math.sin(time * 3) * 0.02;
      group.rotation.z = flying ? -Math.sign(targetX) * push * 0.3 * settle : 0;
      group.rotation.x = flying ? -push * 0.15 * settle : attacking ? -0.12 : 0;
    } },
  };
}
