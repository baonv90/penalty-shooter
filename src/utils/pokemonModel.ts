import * as THREE from "three";

/** Imported rigs use different up axes; align the spine and face before sizing. */
export function standPokemon(model: THREE.Group, height: number, top: string, bottom: string, front: string, back: string) {
  const position = (name: string) => model.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
  model.updateMatrixWorld(true);
  const up = position(top).sub(position(bottom)).normalize();
  model.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(0, 1, 0)));
  model.updateMatrixWorld(true);
  const forward = position(front).sub(position(back));
  model.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -Math.atan2(forward.x, forward.z));
  model.updateMatrixWorld(true);
  model.traverse(object => {
    if (object instanceof THREE.SkinnedMesh) object.skeleton.update();
    if (object instanceof THREE.Mesh) object.castShadow = true;
  });
  const bounds = new THREE.Box3().setFromObject(model, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = height / bounds.getSize(new THREE.Vector3()).y;
  model.scale.multiplyScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  model.updateMatrixWorld(true);
  return scale;
}
