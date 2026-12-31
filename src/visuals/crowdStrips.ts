import * as THREE from "three";

interface Row {
  height: number;
  offset: number;
}

const PEOPLE = 16;
const CELL = 32;

/** Which rows of each stand to paint. */
export interface CrowdStands {
  behindGoal: Row[];
  sides: Row[];
  /** The end behind the camera, seen in replays. */
  farEnd: Row[];
}

/** Rows of supporters painted into one small texture: a stand-in for hundreds of models on a TV. */
export function createCrowdStrips(
  stands: CrowdStands,
  /** Stands grow longer towards the back in a bowl. */
  bowl: boolean,
  teamColors: [number, number],
  brightness: number,
  uniforms: { crowdBeat: { value: number }; crowdJoy: { value: THREE.Vector2 } },
) {
  // Two pictures, one above the other: arms down, and arms up for a goal.
  const width = PEOPLE * CELL, height = CELL * 2;
  const data = new Uint8Array(width * height * 2 * 4);
  const skins = [0xffdbac, 0xd4a17a, 0x996b4f, 0xe8bd99];
  const neutrals = [0xe8e6df, 0x3a4250, 0x7d8794, 0xc9b28d];
  const hair = [0x2f2a29, 0x664631, 0x1c1a1a, 0xa88452];
  for (const cheering of [false, true]) for (let person = 0; person < PEOPLE; person++) {
    const shirt = person % 3 === 1 ? neutrals[person % 4] : person % 5 < 3 ? teamColors[0] : teamColors[1];
    const lift = (person * 5) % 4;
    for (let y = 0; y < height; y++) for (let x = 0; x < CELL; x++) {
      const px = x - CELL / 2 + 0.5, py = y - lift;
      let color = -1;
      if (py < 30 && Math.abs(px) < 8.5 - py * 0.02) color = shirt;
      else if (py >= 27 && py < 32 && Math.abs(px) < 3) color = skins[person % 4];
      const head = Math.hypot(px, (py - 38) * 0.9);
      if (head < 7) color = py > 40 ? hair[(person * 3) % 4] : skins[person % 4];
      const arm = cheering ? py > 22 && py < 54 && Math.abs(Math.abs(px) - 8.5 - (py - 24) * 0.12) < 2 : py > 6 && py < 28 && Math.abs(Math.abs(px) - 10.5) < 2;
      if (arm) color = skins[person % 4];
      if (color < 0) continue;
      // Rounded shading, darker where neighbours and seats block the light.
      const light = (0.62 + (py / height) * 0.55) * (1 - Math.abs(px) * 0.018);
      const offset = ((y + (cheering ? height : 0)) * width + person * CELL + x) * 4;
      data[offset] = Math.min(255, ((color >> 16) & 255) * light);
      data[offset + 1] = Math.min(255, ((color >> 8) & 255) * light);
      data[offset + 2] = Math.min(255, (color & 255) * light);
      data[offset + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(data, width, height * 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;

  const positions: number[] = [], uvs: number[] = [], normals: number[] = [], indices: number[] = [];
  const strip = (row: Row, index: number, length: number, place: (along: number) => [number, number]) => {
    const base = positions.length / 3;
    const [ax, az] = place(-length / 2), [bx, bz] = place(length / 2);
    const low = row.height + 0.1, high = low + 1.45;
    // Shift each row so that people do not line up in columns.
    const start = index * 0.37, repeat = length / (PEOPLE * 0.74);
    positions.push(ax, low, az, bx, low, bz, bx, high, bz, ax, high, az);
    uvs.push(start, 0, start + repeat, 0, start + repeat, 1, start, 1);
    for (let i = 0; i < 4; i++) normals.push(0, 1, 0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  stands.behindGoal.forEach((row, index) => {
    strip(row, index, (bowl ? 21 + row.offset : 21) * 2, (along) => [along, -row.offset]);
  });
  stands.farEnd.forEach((row, index) => {
    strip(row, index + 2, (bowl ? 21 + row.offset : 21) * 2, (along) => [-along, (bowl ? 58 : 56) + row.offset]);
  });
  stands.sides.forEach((row, index) => {
    const length = (bowl ? 27 + row.offset : 27) * 2;
    strip(row, index + 3, length, (along) => [-23 - row.offset, 28 - along]);
    strip(row, index + 5, length, (along) => [23 + row.offset, 28 + along]);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  material.color.setScalar(brightness * 0.8);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = "uniform float crowdBeat; uniform vec2 crowdJoy;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n transformed.y += abs(sin(crowdBeat * 0.5 + position.y * 2.0)) * mix(0.02, 0.2, max(crowdJoy.x, crowdJoy.y));",
    ).replace(
      "#include <uv_vertex>",
      // Each row throws its arms up at its own moment. The margins keep the two pictures from bleeding into each other.
      "#include <uv_vertex>\n vMapUv.y = 0.005 + vMapUv.y * 0.49 + step(0.25 + 0.3 * fract(position.z * 0.37), max(crowdJoy.x, crowdJoy.y)) * 0.5;",
    );
  };
  material.customProgramCacheKey = () => "crowd-strips-v3";
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "crowd-strips";
  return mesh;
}
