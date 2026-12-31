import * as THREE from "three";
import { isTVMode } from "../utils/tvPreset";
import type { StadiumId } from "../constants/stadiums";
import { getStadium } from "../constants/stadiums";
import { getStadiumLayout } from "../components/stadium/stadiumLayout";

/** Lamp glow, light shafts and camera flashes for floodlit grounds: sprites, not real lights. */
export function createFloodlightGlow(roofHeight: number, tv: boolean) {
  const group = new THREE.Group();
  group.name = "floodlight-glow";
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.12, "rgba(235,243,255,.75)");
  gradient.addColorStop(0.35, "rgba(190,214,255,.2)");
  gradient.addColorStop(1, "rgba(160,190,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const map = new THREE.CanvasTexture(canvas);
  const glow = new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.7, 0.2), lamp, 24);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 8.4;
    for (let part = 0; part < 4; part++) {
      dummy.position.set(x + (part - 1.5) * 1.7, roofHeight, -12.2);
      dummy.rotation.x = 0.5;
      dummy.updateMatrix();
      lamps.setMatrixAt(index++, dummy.matrix);
    }
    const sprite = new THREE.Sprite(glow);
    sprite.position.set(x, roofHeight - 0.1, -11.7);
    sprite.scale.set(11, 7, 1);
    group.add(sprite);
  }
  group.add(lamps);

  // Hazy beams crossing the air above the goal: large see-through layers, so not on a TV.
  const beam = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; void main() {
      float width = mix(0.5, 0.1, vUv.y);
      float core = 1.0 - smoothstep(0.0, width, abs(vUv.x - 0.5));
      gl_FragColor = vec4(vec3(0.72, 0.83, 1.0), core * core * pow(vUv.y, 1.6) * 0.2); }`,
  });
  const beamGeometry = new THREE.PlaneGeometry(9, 24);
  for (const [x, lean] of tv ? [] : [[-15, 0.62], [-7.5, 0.34], [7.5, -0.34], [15, -0.62]]) {
    const shaft = new THREE.Mesh(beamGeometry, beam);
    shaft.position.set(x, 9.5, -9.2);
    shaft.rotation.z = lean;
    group.add(shaft);
  }

  // Phones and cameras in the stand behind the goal.
  const count = tv ? 14 : 34;
  const places = new Float32Array(count * 3), seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const row = Math.random();
    places.set([(Math.random() - 0.5) * 44, 2.6 + row * 7.5, -10.5 - row * 13], i * 3);
    seeds[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(places, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
  const uniforms = { time: { value: 0 }, rate: { value: 0 }, pixelHeight: { value: 720 } };
  const flashes = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float seed; uniform float time; uniform float rate; uniform float pixelHeight; varying float vFlash;
      void main() {
        float beat = time * mix(0.22, 1.1, rate) + seed * 17.0;
        float on = step(fract(sin(floor(beat) * 91.7 + seed * 311.0) * 4375.5), mix(0.35, 0.8, rate));
        vFlash = on * smoothstep(0.0, 0.03, fract(beat)) * (1.0 - smoothstep(0.03, 0.16, fract(beat)));
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (0.35 + vFlash * 1.5) * pixelHeight * projectionMatrix[1][1] * 0.5 / max(1.0, -view.z);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `varying float vFlash;
      void main() { if (vFlash < 0.01) discard; float r = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), vFlash * (pow(max(0.0, 1.0 - r), 3.0) + (1.0 - smoothstep(0.0, 0.18, r)))); }`,
  }));
  flashes.frustumCulled = false;
  const buffer = new THREE.Vector2();
  flashes.onBeforeRender = (renderer) => {
    uniforms.pixelHeight.value = renderer.getDrawingBufferSize(buffer).y;
  };
  group.add(flashes);
  return {
    group,
    update(delta: number, excited: number) {
      uniforms.time.value += delta;
      uniforms.rate.value = excited;
    },
  };
}

const BOARD_HEIGHT = 0.92;

/** Scrolling LED perimeter boards. One texture holds the calm and the goal message, one row each. */
/** The unlit colour of a board, which matches the ends of its message. */
const BOARD_BASE = 0x0b1f2d;

export function createLedBoards(stadiumId: StadiumId) {
  const stadium = getStadium(stadiumId);
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const row = (y: number, background: [string, string], color: string, words: string[]) => {
    const fill = context.createLinearGradient(0, 0, canvas.width, 0);
    // Ends match, so the message wraps around without a seam.
    fill.addColorStop(0, background[0]);
    fill.addColorStop(0.5, background[1]);
    fill.addColorStop(1, background[0]);
    context.fillStyle = fill;
    context.fillRect(0, y, canvas.width, 128);
    context.fillStyle = color;
    context.font = 'italic 800 84px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    words.forEach((word, i) => {
      const x = ((i + 0.5) / words.length) * canvas.width;
      context.fillText(word, x, y + 69, canvas.width / words.length - 60);
      context.save();
      context.translate(((i + 1) / words.length) * canvas.width % canvas.width, y + 64);
      for (const shift of i === words.length - 1 ? [0, canvas.width] : [0]) {
        context.save();
        context.translate(shift, 0);
        context.transform(1, 0, -0.35, 1, 0, 0);
        context.globalAlpha = 0.85;
        for (const bar of [-16, 0, 16]) context.fillRect(bar - 4, -26, 8, 52);
        context.restore();
      }
      context.restore();
    });
  };
  const paint = () => {
    context.setTransform(1, 0, 0, 1, 0, 0);
  row(0, ["#0b1f2d", "#12384a"], stadium.color, ["PENALTY SHOOTOUT", stadium.name.toUpperCase()]);
  row(128, ["#0b1f2d", "#0f2c3c"], "#ffd34d", ["GOAL!", "GOAL!", "GOAL!", "GOAL!"]);
  // Dark gaps between LED modules.
  context.fillStyle = "rgba(0,0,0,.16)";
  for (let y = 0; y < canvas.height; y += 4) context.fillRect(0, y, canvas.width, 1);
  };
  paint();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.set(1, 0.5);
  map.offset.y = 0.5;
  map.anisotropy = isTVMode() ? 1 : 8;
  // The web font may arrive after the scene is built.
  document.fonts?.load('italic 800 84px "Barlow Condensed"').then(() => {
    paint();
    map.needsUpdate = true;
  }).catch(() => undefined);

  const group = new THREE.Group();
  group.name = "led-boards";
  const face = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const casing = new THREE.MeshLambertMaterial({ color: 0x0b1218 });
  const metresPerMessage = 17;
  const board = (width: number, x: number, z: number, turn: number, front = face) => {
    const geometry = new THREE.PlaneGeometry(width, BOARD_HEIGHT);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * width) / metresPerMessage);
    const mesh = new THREE.Mesh(geometry, front);
    mesh.position.set(x, BOARD_HEIGHT / 2 + 0.06, z);
    mesh.rotation.y = turn;
    const back = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, BOARD_HEIGHT + 0.12, 0.12), casing);
    back.position.z = -0.07;
    mesh.add(back);
    group.add(mesh);
  };
  // The stretch behind the goal stays dark and blank: net, ball and keeper need the contrast.
  // The board fades to its unlit colour there, so it stays one object.
  const goalFace = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  goalFace.onBeforeCompile = (shader) => {
    shader.uniforms.blank = { value: new THREE.Color(BOARD_BASE) };
    shader.vertexShader = "varying float boardX;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n boardX = position.x;");
    shader.fragmentShader = "varying float boardX; uniform vec3 blank;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
      // Still, unlike the side boards: one whole name on each side of the goal.
      float message = 0.75 + (boardX - sign(boardX) * 9.6) / ${metresPerMessage.toFixed(1)};
      float lit = smoothstep(5.2, 6.2, abs(boardX)) * (1.0 - smoothstep(17.6, 18.7, abs(boardX)));
      diffuseColor.rgb *= mix(blank, texture2D(map, vec2(message, vMapUv.y)).rgb, lit);`);
  };
  goalFace.customProgramCacheKey = () => "led-goal-face";
  board(37.4, 0, -7.6, 0, goalFace);
  board(46, -18.85, 15.5, Math.PI / 2);
  board(46, 18.85, 15.5, -Math.PI / 2);

  // A ribbon board along the front of the upper tier.
  const { levels, floorRise } = getStadiumLayout(stadiumId);
  if (levels > 1) {
    const geometry = new THREE.PlaneGeometry(44, 0.62);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * 44) / 12);
    const ribbon = new THREE.Mesh(geometry, face);
    ribbon.position.set(0, floorRise - 0.95, -9.4);
    group.add(ribbon);
  }

  // Coloured spill on the grass in front of the boards behind the goal.
  const spill = new THREE.Mesh(
    new THREE.PlaneGeometry(37.4, 2.2),
    new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(stadium.color) }, strength: { value: 0.16 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec2 vUv; uniform vec3 tint; uniform float strength; void main() { gl_FragColor = vec4(tint, vUv.y * vUv.y * strength); }",
    }),
  );
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, 0.03, -6.45);
  group.add(spill);
  const calm = new THREE.Color(stadium.color), goal = new THREE.Color(0xffd34d);
  return {
    group,
    update(delta: number, celebrating: boolean) {
      map.offset.x = (map.offset.x + delta * (celebrating ? 0.22 : 0.035)) % 1;
      map.offset.y = celebrating ? 0 : 0.5;
      // Quiet while the player aims, so that the goal keeps the attention.
      face.color.setScalar(celebrating ? 1 : 0.62);
      goalFace.color.copy(face.color);
      const { tint, strength } = spill.material.uniforms;
      tint.value.copy(celebrating ? goal : calm);
      strength.value = celebrating ? 0.34 : 0.16;
    },
  };
}
