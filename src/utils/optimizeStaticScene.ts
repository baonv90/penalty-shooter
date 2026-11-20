import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Merge opaque static meshes by material and spatial cell, keeping useful culling. */
export function optimizeStaticScene(root: THREE.Group) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const batches = new Map<string, THREE.Mesh[]>();
  const instances = new Map<string, THREE.InstancedMesh[]>();
  const removedGeometry = new Set<THREE.BufferGeometry>();
  const position = new THREE.Vector3();
  root.traverse(object => {
    if (object instanceof THREE.InstancedMesh && !Array.isArray(object.material) && !object.material.transparent) {
      const key = `${object.geometry.uuid}/${object.material.uuid}/${Boolean(object.instanceColor)}`;
      const batch = instances.get(key) ?? [];
      batch.push(object); instances.set(key, batch);
      return;
    }
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh ||
        object instanceof THREE.SkinnedMesh || Array.isArray(object.material) ||
        object.material.transparent || object.children.length || object.geometry.morphAttributes.position ||
        object.matrixWorld.determinant() <= 0) return;
    object.getWorldPosition(position);
    const attributes = Object.keys(object.geometry.attributes).map(name => `${name}:${object.geometry.getAttribute(name).itemSize}`).sort().join();
    const key = `${object.material.uuid}/${Math.floor(position.x / 35)}/${Math.floor(position.z / 35)}/${attributes}`;
    const meshes = batches.get(key) ?? [];
    meshes.push(object); batches.set(key, meshes);
  });
  for (const meshes of batches.values()) {
    if (meshes.length < 2) continue;
    const geometries = meshes.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
    });
    const geometry = mergeGeometries(geometries, false);
    geometries.forEach(item => item.dispose());
    if (!geometry) continue;
    geometry.computeBoundingSphere();
    const merged = new THREE.Mesh(geometry, meshes[0].material);
    merged.name = "tv-static-batch";
    root.add(merged);
    meshes.forEach(mesh => { removedGeometry.add(mesh.geometry); mesh.removeFromParent(); });
  }
  const matrix = new THREE.Matrix4(), local = new THREE.Matrix4(), color = new THREE.Color();
  for (const meshes of instances.values()) {
    if (meshes.length < 2) continue;
    const merged = new THREE.InstancedMesh(meshes[0].geometry, meshes[0].material, meshes.reduce((total, mesh) => total + mesh.count, 0));
    merged.name = "tv-static-instances";
    let index = 0;
    for (const mesh of meshes) {
      local.multiplyMatrices(inverse, mesh.matrixWorld);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        merged.setMatrixAt(index, matrix.premultiply(local));
        if (mesh.instanceColor) { mesh.getColorAt(i, color); merged.setColorAt(index, color); }
        index++;
      }
      mesh.removeFromParent();
      mesh.dispose();
    }
    merged.computeBoundingSphere();
    root.add(merged);
  }
  root.traverse(object => { if (object instanceof THREE.Mesh) removedGeometry.delete(object.geometry); });
  removedGeometry.forEach(geometry => geometry.dispose());
  root.traverse(object => { object.updateMatrix(); object.matrixAutoUpdate = false; });
  return root;
}
