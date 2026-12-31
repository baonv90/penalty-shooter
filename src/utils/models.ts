import { isTVMode } from "./tvPreset";
import * as THREE from "three";
import { createJerseyNumberGeometry, jerseyNumberColor } from "./jersey";
import { createCrowdDetails } from "../components/stadium/createCrowdDetails";
import { StadiumId } from "../constants/stadiums";
import { getStadiumRows } from "../components/stadium/stadiumLayout";
import { getLook } from "../constants/looks";
import { createCrowdStrips } from "../visuals/crowdStrips";

/** One supporter in this many holds a flag. */
const FLAG_EVERY = 18;

export interface StadiumData {
  updateCrowd?: (time: number, joy?: [number, number]) => void;
  stadiumGroup: THREE.Group;
  bodiesInstanced: THREE.InstancedMesh;
  headsInstanced: THREE.InstancedMesh;
  flagsInstanced: THREE.InstancedMesh;
  fanPositions: Array<{
    x: number;
    y: number;
    z: number;
    isHome: boolean;
    phase: number;
    facing: number;
  }>;
  flagCount: number;
}

export function createOptimizedStadium(
  homeColor: number,
  awayColor: number,
  seatColor?: number,
  stadiumId: StadiumId = "arena",
): StadiumData {
  const stadiumGroup = new THREE.Group();
  stadiumGroup.position.set(0, 0, -10);
  if (stadiumId === "home-ground") {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial();
    const empty = () => new THREE.InstancedMesh(geometry, material, 0);
    const bodiesInstanced = empty(), headsInstanced = empty(), flagsInstanced = empty();
    stadiumGroup.name = "home-ground-no-spectators";
    stadiumGroup.add(bodiesInstanced, headsInstanced, flagsInstanced);
    return { stadiumGroup, bodiesInstanced, headsInstanced, flagsInstanced, fanPositions: [], flagCount: 0 };
  }

  const fanPositions: Array<{
    x: number;
    y: number;
    z: number;
    isHome: boolean;
    phase: number;
    facing: number;
  }> = [];

  const tv = isTVMode();
  const brightness = getLook(stadiumId).crowd;
  const rows = getStadiumRows(stadiumId);
  // All north-stand floors share one draw call.
  const terraces = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(tv ? 0x5a6a82 : 0x3d4c62).multiplyScalar(brightness) }), rows.length);
  const terraceTransform = new THREE.Object3D();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const height = row.height - row.base;
    terraceTransform.position.set(0, row.base + height / 2, -row.offset);
    terraceTransform.scale.set(44, height, row.depth);
    terraceTransform.updateMatrix();
    terraces.setMatrixAt(i, terraceTransform.matrix);
    const addFan = (x: number, z: number, facing: number) => {
      if (tv && (i % 2 !== 0 || facing === Math.PI)) return;
      // Leave the seat lettering on the upper north bank visible, as in the reference.
      if (stadiumId === "stamford-bridge") {
        if (row.level === 1 && z <= -10 && Math.abs(x) < 14 && facing === 0) return;
        if (Math.abs(x) + Math.abs(z - 28) > 47 + row.offset * 2) return;
      }
      fanPositions.push({
        x, y: row.height + 0.65, z, facing,
        isHome: Math.random() > 0.5,
        phase: Math.random() * Math.PI * 2,
      });
    };
    const endSpan = stadiumId !== "arena" ? 21 + row.offset : 21;
    for (let j = -endSpan; j <= endSpan; j += tv ? 2.1 : 1.05) {
      addFan(j, -row.offset, 0);
      if (stadiumId !== "arena") {
        addFan(j, 58 + row.offset, Math.PI);
      }
    }
    if (stadiumId !== "arena") {
      const sideSpan = 27 + row.offset;
      for (let j = -sideSpan; j <= sideSpan; j += tv ? 2.1 : 1.05) {
        addFan(-23 - row.offset, 28 + j, Math.PI / 2);
        addFan(23 + row.offset, 28 + j, -Math.PI / 2);
      }
    }
  }

  if (stadiumId === "arena") stadiumGroup.add(terraces);
  else {
    terraces.geometry.dispose();
    terraces.material.dispose();
  }
  const totalFans = fanPositions.length;

  if (seatColor !== undefined) {
    const seatGeometry = new THREE.BoxGeometry(1, 1, 1);
    const seatMaterial = new THREE.MeshStandardMaterial({ color: new THREE.Color(seatColor).multiplyScalar(brightness), roughness: 0.9 });
    const cushions = new THREE.InstancedMesh(seatGeometry, seatMaterial, totalFans);
    const backs = new THREE.InstancedMesh(seatGeometry, seatMaterial, totalFans);
    const transform = new THREE.Object3D();
    fanPositions.forEach((position, index) => {
      transform.rotation.y = position.facing;
      transform.position.set(position.x, position.y - 0.35, position.z);
      transform.scale.set(0.7, 0.15, 0.65);
      transform.updateMatrix();
      cushions.setMatrixAt(index, transform.matrix);
      transform.position.set(position.x - Math.sin(position.facing) * 0.3, position.y - 0.08, position.z - Math.cos(position.facing) * 0.3);
      transform.scale.set(0.7, 0.5, 0.12);
      transform.updateMatrix();
      backs.setMatrixAt(index, transform.matrix);
    });
    stadiumGroup.add(cushions, backs);
  }

  // 2. Supporter Bodies & Heads
  const bodyGeo = new THREE.CylinderGeometry(0.22, 0.18, 0.7, 8);
  const bodyMat = new THREE.MeshStandardMaterial();
  const bodiesInstanced = new THREE.InstancedMesh(bodyGeo, bodyMat, totalFans);

  const headGeo = new THREE.SphereGeometry(0.18, tv ? 4 : 6, tv ? 3 : 4);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const headsInstanced = new THREE.InstancedMesh(headGeo, headMat, totalFans);

  // 3. Flags Geometry & Material
  const flagCount = Math.floor(totalFans / FLAG_EVERY);
  const flagGeo = new THREE.PlaneGeometry(0.95, 0.6);
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.6,
  });
  const flagsInstanced = new THREE.InstancedMesh(flagGeo, flagMat, flagCount);

  // The crowd is a backdrop: dimmer than the players, and dimmer still towards the back rows.
  bodyMat.color.setScalar(brightness);
  headMat.color.setScalar(brightness);
  flagMat.color.setScalar(Math.min(1, brightness * 1.25));
  const topRow = rows[rows.length - 1].height;
  const shade = (y: number) => 1 - 0.4 * Math.min(1, y / topRow);
  const neutrals = [0xe8e6df, 0x3a4250, 0x7d8794, 0x2b3444, 0xc9b28d];

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const accessoriesMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  accessoriesMat.color.setScalar(brightness * 0.85);
  const details = new THREE.InstancedMesh(createCrowdDetails(), accessoriesMat, totalFans);
  const heights = new Float32Array(totalFans);
  const offsets = new Float32Array(totalFans);
  const skinColors = [0xffdbac, 0xd4a17a, 0x996b4f, 0xe8bd99];
  let flagIndex = 0;
  fanPositions.forEach((pos, idx) => {
    const height = 0.9 + (idx % 7) * 0.025;
    heights[idx] = height;
    offsets[idx] = ((idx * 17 % 11) - 5) * 0.015;
    dummy.scale.set(1, height, 1);
    // Set initial Body transform
    dummy.position.set(pos.x, pos.y + 0.05, pos.z);
    dummy.updateMatrix();
    bodiesInstanced.setMatrixAt(idx, dummy.matrix);
    // A third of the crowd is in everyday clothes, which keeps team colours from filling the frame.
    const team = pos.isHome ? homeColor : awayColor;
    const flag = idx % FLAG_EVERY === 0;
    color.setHex(!flag && idx * 7 % 3 === 0 ? neutrals[idx * 13 % neutrals.length] : team);
    color.multiplyScalar(shade(pos.y) * (0.82 + (idx * 29 % 10) * 0.036));
    bodiesInstanced.setColorAt(idx, color);
    if (flag && flagIndex < flagCount) {
      flagsInstanced.setColorAt(flagIndex++, color.setHex(team));
    }

    // Set initial Head transform
    dummy.position.set(pos.x, pos.y + 0.55 * height, pos.z);
    dummy.updateMatrix();
    headsInstanced.setMatrixAt(idx, dummy.matrix);
    headsInstanced.setColorAt(idx, color.setHex(skinColors[idx % skinColors.length]).multiplyScalar(shade(pos.y)));
    dummy.position.set(pos.x, pos.y, pos.z);
    dummy.rotation.y = pos.facing + offsets[idx];
    dummy.updateMatrix();
    details.setMatrixAt(idx, dummy.matrix);
    dummy.rotation.y = 0;
  });

  // Per-instance seat data (phase, team) lets the GPU animate bodies and accessories together.
  const uniforms = { crowdBeat: { value: 0 }, crowdJoy: { value: new THREE.Vector2() } };
  const animateMaterial = (material: THREE.MeshStandardMaterial, arms = false) => {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = `attribute vec2 crowdSeat; ${arms ? "attribute float arm;" : ""} uniform float crowdBeat; uniform vec2 crowdJoy;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        float joy = mix(crowdJoy.x, crowdJoy.y, crowdSeat.y);
        ${arms ? `if (arm != 0.0) {
          // Arms hang at rest and swing up from the shoulder.
          float lift = arm * smoothstep(0.1, 0.8, joy) * (2.3 + 0.35 * sin(crowdBeat * 0.8 + crowdSeat.x * 3.0));
          vec2 shoulder = vec2(arm * 0.23, 0.24);
          transformed.xy = shoulder + mat2(cos(lift), sin(lift), -sin(lift), cos(lift)) * (transformed.xy - shoulder);
        }` : ""}
        transformed.y += max(0.0, sin(crowdBeat + crowdSeat.x)) * mix(0.02, 0.24, joy);`);
    };
    material.customProgramCacheKey = () => `stadium-crowd-v3-${arms}`;
  };
  animateMaterial(bodyMat);
  animateMaterial(headMat);
  animateMaterial(accessoriesMat, true);
  const seats = new Float32Array(totalFans * 2);
  fanPositions.forEach((pos, i) => seats.set([pos.phase, pos.isHome ? 0 : 1], i * 2));
  for (const geometry of [bodyGeo, headGeo, details.geometry]) {
    geometry.setAttribute("crowdSeat", new THREE.InstancedBufferAttribute(seats, 2));
  }
  flagsInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  stadiumGroup.add(bodiesInstanced, headsInstanced, flagsInstanced, details);
  // Painted rows cost one draw call: they fill the rows a TV skips and the stands only a replay shows.
  const gaps = tv ? rows.filter((_, i) => i % 2 !== 0) : [];
  const bowl = stadiumId !== "arena";
  if (tv || !bowl) {
    stadiumGroup.add(createCrowdStrips(
      { behindGoal: gaps, sides: bowl ? gaps : rows, farEnd: rows },
      bowl, [homeColor, awayColor], brightness, uniforms,
    ));
  }
  // Only flags need matrix uploads; all other crowd movement uses two shared uniforms.
  let previousTime: number | undefined;
  /** `joy` is how much the home and away supporters are celebrating, from 0 to 1. */
  const updateCrowd = (time: number, joy: [number, number] = [0, 0]) => {
    // Joy rises fast and fades slowly; advancing the beat by its own speed keeps the motion continuous.
    const delta = previousTime === undefined ? 0 : Math.min(0.2, Math.max(0, time - previousTime));
    previousTime = time;
    const now = uniforms.crowdJoy.value;
    const ease = (from: number, to: number) => from + (to - from) * (1 - Math.exp(-delta * (to > from ? 7 : 1.6)));
    now.set(ease(now.x, joy[0]), ease(now.y, joy[1]));
    uniforms.crowdBeat.value += delta * (2.4 + Math.max(now.x, now.y) * 7.6);
    const beat = uniforms.crowdBeat.value;
    let flag = 0;
    for (let i = 0; i < totalFans && flag < flagCount; i += FLAG_EVERY) {
      const pos = fanPositions[i];
      const jump = Math.max(0, Math.sin(beat + pos.phase)) * (0.02 + (pos.isHome ? now.x : now.y) * 0.22) * heights[i];
      const wave = Math.sin(time * 6 + pos.phase) * 0.35;
      dummy.position.set(pos.x + 0.4, pos.y + jump + 0.8, pos.z + 0.2);
      dummy.scale.setScalar(1);
      dummy.rotation.set(0, pos.facing + wave, wave * 0.5);
      dummy.updateMatrix();
      flagsInstanced.setMatrixAt(flag++, dummy.matrix);
    }
    flagsInstanced.instanceMatrix.needsUpdate = true;
  };

  return {
    stadiumGroup,
    updateCrowd,
    bodiesInstanced,
    headsInstanced,
    flagsInstanced,
    fanPositions,
    flagCount,
  };
}

// Generates a 2D Canvas texture with the player number
export function createNumberTexture(
  numberStr: string,
  textColor = "#ffffff"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  // Transparent background so only the number renders
  ctx.clearRect(0, 0, 256, 256);

  // Draw Number
  ctx.fillStyle = textColor;
  ctx.font = "900 168px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(numberStr, 128, 136, 220);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function createHumanoid(
  skinMat: THREE.Material,
  shirtMat: THREE.Material,
  shortsMat: THREE.Material,
  hairColor: number,
  faceTex: THREE.Texture,
  isKicker: boolean,
  shirtNumber: string = "10"
) {
  const group = new THREE.Group();

  const skinDetail = new THREE.MeshStandardMaterial({ color: 0x6a4032, roughness: 0.8 });
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xf5eee5, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x202a38, roughness: 0.7 });
  const sphere = new THREE.SphereGeometry(1, 10, 8);
  const rounded = (parent: THREE.Object3D, material: THREE.Material,
    x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const mesh = new THREE.Mesh(sphere, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  };
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.55, 0);
  headGroup.scale.setScalar(0.82);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12),
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.75 }));
  head.scale.set(0.91, 1.1, 0.95);
  headGroup.add(head);
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.9 });
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.173, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.47), hairMat);
  hair.scale.set(0.94, 1.1, 0.95);
  hair.position.y = 0.035;
  headGroup.add(hair);
  const face = new THREE.Group();
  face.rotation.y = isKicker ? Math.PI : 0;
  headGroup.add(face);
  for (const side of [-1, 1]) {
    rounded(face, skinMat, side * 0.155, -0.005, 0, 0.025, 0.045, 0.025);
    rounded(face, eyeWhite, side * 0.055, 0.025, 0.145, 0.026, 0.014, 0.015);
    rounded(face, dark, side * 0.055, 0.025, 0.159, 0.01, 0.011, 0.006);
    rounded(face, hairMat, side * 0.055, 0.057, 0.145, 0.029, 0.007, 0.008);
  }
  rounded(face, skinMat, 0, -0.015, 0.158, 0.024, 0.037, 0.034);
  rounded(face, skinDetail, 0, -0.07, 0.143, 0.034, 0.006, 0.009);
  rounded(group, skinMat, 0, 1.37, 0, 0.065, 0.085, 0.065);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.65, 12), shirtMat);
  body.position.set(0, 0.99, 0);
  // Flatten geometry itself so child jersey numbers retain their own proportions.
  body.geometry.scale(1, 1, 0.7);
  const hips = new THREE.Group();
  hips.position.y = 0.65;
  const waistband = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.14, 12), shortsMat);
  waistband.geometry.scale(1, 1, 0.72);
  waistband.position.y = 0.025;
  hips.add(waistband);
  group.add(hips);
  const numberMaterial = new THREE.MeshBasicMaterial({
    map: createNumberTexture(shirtNumber),
    color: jerseyNumberColor(shirtMat instanceof THREE.MeshStandardMaterial ? shirtMat.color.getHex() : 0),
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const jerseyNumber = new THREE.Mesh(createJerseyNumberGeometry(isKicker ? 1 : -1), numberMaterial);
  jerseyNumber.name = "jersey-number";
  body.add(jerseyNumber);
  const sockMat = new THREE.MeshStandardMaterial({ color: isKicker ? 0xf1f5f9 : 0x263744, roughness: 0.8 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xe6e9da, roughness: 0.8 });
  const createArm = (x: number, y: number, radius: number, length: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    group.add(pivot);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.88, length / 2, 10), skinMat);
    upper.position.y = -length / 4;
    pivot.add(upper);
    // Shoulder caps overlap the torso and remain fixed at each rotation pivot.
    rounded(pivot, shirtMat, 0, 0, 0, radius * 1.3, radius * 1.3, radius * 1.3);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.25, radius * 1.15, 0.14, 10), shirtMat);
    sleeve.position.y = -0.055;
    pivot.add(sleeve);
    const joint = new THREE.Group();
    joint.position.y = -length / 2;
    pivot.add(joint);
    rounded(joint, skinMat, 0, 0, 0, radius * 0.9, radius * 0.9, radius * 0.9);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.65, length / 2, 10), skinMat);
    lower.position.y = -length / 4;
    joint.add(lower);
    const extremity = rounded(joint, isKicker ? skinMat : gloveMat,
      0, -length / 2 + 0.065, 0,
      isKicker ? 0.045 : 0.065,
      0.075, 0.03);
    return { pivot, joint, extremity };
  };
  const leftArm = createArm(-0.225, 1.235, 0.065, 0.58);
  const rightArm = createArm(0.225, 1.235, 0.065, 0.58);
  const createLeg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.105, 0.65, 0);
    group.add(pivot);
    // Each short leg overlaps the compact pelvis, leaving a natural crotch gap below it.
    rounded(pivot, shortsMat, 0, -0.025, 0, 0.105, 0.105, 0.11);
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.095, 0.19, 10), shortsMat);
    shorts.geometry.scale(1, 1, 1.05);
    shorts.position.y = -0.09;
    pivot.add(shorts);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.065, 0.325, 10), skinMat);
    thigh.position.y = -0.1625;
    pivot.add(thigh);
    const joint = new THREE.Group();
    joint.position.y = -0.325;
    pivot.add(joint);
    rounded(joint, skinMat, 0, 0, 0.005, 0.066, 0.065, 0.068);
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.043, 0.325, 10), skinMat);
    calf.position.y = -0.1625;
    joint.add(calf);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.067, 0.047, 0.2, 10), sockMat);
    sock.position.y = -0.17;
    joint.add(sock);
    rounded(joint, sockMat, 0, -0.07, 0, 0.068, 0.025, 0.068);
    const forward = isKicker ? -1 : 1;
    const extremity = rounded(joint, dark, 0, -0.26, forward * 0.08, 0.083, 0.06, 0.165);
    rounded(joint, dark, 0, -0.305, forward * 0.08, 0.085, 0.017, 0.16);
    rounded(joint, sockMat, 0, -0.207, forward * 0.095, 0.055, 0.009, 0.075);
    return { pivot, joint, extremity };
  };
  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);
  group.add(headGroup, body);
  group.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = true; });
  return { group, body, headGroup, hips, numberMaterial, shirtNumber,
    armL: leftArm.pivot, armR: rightArm.pivot,
    elbowL: leftArm.joint, elbowR: rightArm.joint,
    legL: leftLeg.pivot, legR: rightLeg.pivot,
    kneeL: leftLeg.joint, kneeR: rightLeg.joint,
    footL: leftLeg.extremity, footR: rightLeg.extremity };

}

// Keep the existing scene API; the full-field layout lives in one module.
export { createFieldGrass as createOptimizedPitch, createFieldMarkings as createPitchLines } from "./pitch";
