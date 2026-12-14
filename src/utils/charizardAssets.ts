import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

type AssetKind = "dragon" | "fire" | "pikachu" | "mewtwo" | "psyduck" | "pidgey" | "gyarados" | "gengar";
const templates = new Map<AssetKind, THREE.Group>();
const pending = new Map<AssetKind, Promise<void>>();

export function preloadCharizardAssets(types: readonly string[] = ["charizard"]) {
  const kinds = new Set<AssetKind>();
  for (const type of types) {
    if (type === "charizard") kinds.add("dragon");
    if (type === "pikachu" || type === "mewtwo" || type === "psyduck" || type === "pidgey" || type === "gyarados" || type === "gengar") kinds.add(type);
    if (type === "charizard" || type === "pikachu" || type === "mewtwo" || type === "gengar") kinds.add("fire");
  }
  return Promise.all([...kinds].map(kind => {
    if (pending.has(kind)) return pending.get(kind)!;
    const decoder = new DRACOLoader().setDecoderPath("/assets/draco/");
    const loader = new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder);
    const path = kind === "dragon" ? "charizard/charizard" : kind === "fire" ? "fire/campfire" : `${kind}/${kind}`;
    const loaded = loader.loadAsync(`/assets/${path}.glb`).then(asset => {
      templates.set(kind, asset.scene);
    }).catch(error => {
      pending.delete(kind);
      throw error;
    }).finally(() => decoder.dispose());
    pending.set(kind, loaded);
    return loaded;
  })).then(() => {});
}

/** Each keeper owns its resources; disposing a scene must not invalidate the cached model. */
export function cloneCharizardAsset(kind: AssetKind) {
  const template = templates.get(kind);
  if (!template) throw new Error(`${kind} assets have not finished loading`);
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
