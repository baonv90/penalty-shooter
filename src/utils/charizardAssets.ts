import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

let assets: Promise<void> | undefined;
let dragon: THREE.Group | undefined;
let fire: THREE.Group | undefined;

export function preloadCharizardAssets() {
  if (!assets) {
    const decoder = new DRACOLoader().setDecoderPath("/assets/draco/");
    const loader = new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder);
    assets = Promise.all([
      loader.loadAsync("/assets/charizard/charizard.glb"),
      loader.loadAsync("/assets/fire/campfire.glb"),
    ]).then(([character, flame]) => {
      dragon = character.scene;
      fire = flame.scene;
    }).catch(error => {
      assets = undefined;
      throw error;
    }).finally(() => decoder.dispose());
  }
  return assets;
}

/** Each keeper owns its resources; disposing a scene must not invalidate the cached model. */
export function cloneCharizardAsset(kind: "dragon" | "fire") {
  const template = kind === "dragon" ? dragon : fire;
  if (!template) throw new Error("Dracaufeu assets have not finished loading");
  const instance = clone(template) as THREE.Group;
  const textures = new Map<THREE.Texture, THREE.Texture>();
  instance.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry = object.geometry.clone();
    const copy = (material: THREE.Material) => {
      const result = material.clone();
      for (const [key, value] of Object.entries(result)) {
        if (!(value instanceof THREE.Texture)) continue;
        const texture = value as THREE.Texture;
        if (!textures.has(texture)) textures.set(texture, texture.clone());
        (result as unknown as Record<string, unknown>)[key] = textures.get(texture);
      }
      return result;
    };
    object.material = Array.isArray(object.material) ? object.material.map(copy) : copy(object.material);
    object.frustumCulled = false;
  });
  return instance;
}
