import * as THREE from "three";
import { StadiumId } from "../constants/stadiums";
import { HOME_GROUND_PITCH } from "../components/stadium/homeGroundLayout";
import { getLook } from "../constants/looks";
import { createTurfMaterial } from "../visuals/turf";

// One field layout shared by the mown bands and all painted markings.
export const FIELD = { width: 32, nearZ: -4.04, farZ: 40 };
const length = FIELD.farZ - FIELD.nearZ;
const centerZ = (FIELD.nearZ + FIELD.farZ) / 2;

export function createFieldGrass(stadiumId: StadiumId = "arena") {
  const group = new THREE.Group();
  if (stadiumId === "home-ground") {
    group.name = "home-ground-single-color-grass";
    const field = HOME_GROUND_PITCH;
    // One solid surface: no near-coplanar apron, mowing overlays or paving beneath its edges.
    const grass = new THREE.Mesh(new THREE.BoxGeometry(field.apronWidth, 0.12, field.apronDepth),
      createTurfMaterial({ ...getLook(stadiumId).grass, band: 0, origin: 0, halfWidth: 0, farZ: 0 }));
    grass.position.set(0, -0.06, (field.nearZ + field.farZ) / 2);
    grass.receiveShadow = true;
    group.add(grass);
    return group;
  }
  // Bands are part of the surface itself: one draw call and nothing coplanar.
  const field = new THREE.Mesh(new THREE.CircleGeometry(88, 64), createTurfMaterial({
    ...getLook(stadiumId).grass, floodlit: getLook(stadiumId).floodlit, band: 2, origin: FIELD.nearZ, halfWidth: FIELD.width / 2, farZ: FIELD.farZ,
  }));
  field.rotation.x = -Math.PI / 2;
  field.position.z = centerZ;
  field.receiveShadow = true;
  group.add(field);
  return group;
}

export function createFieldMarkings(stadiumId: StadiumId = "arena") {
  const group = new THREE.Group();
  group.name = "pitch-markings";
  // Paint is lit like the grass around it, so it does not glow at night or inside shadows.
  const material = new THREE.MeshLambertMaterial({ color: 0xf4f7ef });
  const segments: [number, number, number, number][] = [];
  const line = (x: number, z: number, width: number, depth: number) => segments.push([x, z, width, depth]);
  if (stadiumId === "home-ground") {
    const field = HOME_GROUND_PITCH;
    // Keep the white boundary and goal-box lines on the compact garden pitch.
    const center = (field.nearZ + field.farZ) / 2;
    line(0, field.nearZ, field.width, 0.09);
    line(0, field.farZ, field.width, 0.09);
    for (const side of [-1, 1]) {
      line(side * field.width / 2, center, 0.09, field.farZ - field.nearZ);
      line(side * 5.7, field.nearZ + 1.97, 0.09, 3.94);
    }
    line(0, field.nearZ + 3.94, 11.4, 0.09);
    const lines = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, segments.length);
    const dummy = new THREE.Object3D();
    segments.forEach(([x, z, width, depth], index) => {
      dummy.position.set(x, 0.025, z); dummy.scale.set(width, 0.02, depth); dummy.updateMatrix();
      lines.setMatrixAt(index, dummy.matrix);
    });
    lines.receiveShadow = true;
  group.add(lines);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), material);
    spot.rotation.x = -Math.PI / 2; spot.position.set(0, 0.04, 2); group.add(spot);
    return group;
  }
  line(0, FIELD.nearZ, FIELD.width, 0.12);
  line(0, FIELD.farZ, FIELD.width, 0.12);
  line(-FIELD.width / 2, centerZ, 0.12, length);
  line(FIELD.width / 2, centerZ, 0.12, length);
  line(0, centerZ, FIELD.width, 0.12);
  for (const end of [FIELD.nearZ, FIELD.farZ]) {
    const direction = end === FIELD.nearZ ? 1 : -1;
    for (const [width, depth] of [[20, 10], [11.4, 3.94]]) {
      line(-width / 2, end + direction * depth / 2, 0.12, depth);
      line(width / 2, end + direction * depth / 2, 0.12, depth);
      line(0, end + direction * depth, width, 0.12);
    }
  }
  const lines = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, segments.length);
  const dummy = new THREE.Object3D();
  segments.forEach(([x, z, width, depth], index) => {
    dummy.position.set(x, 0.025, z);
    dummy.scale.set(width, 0.02, depth);
    dummy.updateMatrix();
    lines.setMatrixAt(index, dummy.matrix);
  });
  lines.receiveShadow = true;
  group.add(lines);
  const circle = new THREE.Mesh(new THREE.RingGeometry(4.4, 4.5, 48), material);
  circle.rotation.x = -Math.PI / 2;
  circle.position.set(0, 0.04, centerZ);
  group.add(circle);
  const spotGeometry = new THREE.CircleGeometry(0.11, 20);
  for (const z of [2, centerZ, FIELD.farZ - (2 - FIELD.nearZ)]) {
    const spot = new THREE.Mesh(spotGeometry, material);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.04, z);
    group.add(spot);
  }
  return group;
}
