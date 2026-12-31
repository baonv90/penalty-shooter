// player.js — stylized procedural soccer player for three.js (no external assets)
//
//   import { createPlayer } from './player.js';
//   const player = createPlayer({ jersey: '#0055a4', number: 7, name: 'MBAPPE', hairStyle: 'quiff' });
//   scene.add(player.object);
//   player.play('run');
//   player.play('kick', { onEvent: e => e === 'strike' && launchBall(), then: 'celebrate' });
//   player.dive({ x: 2.4, y: 1.1, stretch: 0.36 });   // hands reach (x, y) after `stretch` seconds; stays down until play()
//   // every frame: player.update(deltaSeconds)
//   player.setConfig({ hairStyle: 'long', jersey: '#ffffff' });   // rebuilds the look, keeps the animation
//
// Animations: idle · run · kick · celebrate · dejected · celebratePump · celebrateFlip · keeperReady (plus dive(), built per target)
// Events:     kick → 'strike' (foot meets ball)
// Units: about 1.6 tall at height = 1 (multiply with `height`, e.g. 1.12 ≈ 1.8 m if 1 unit = 1 m).
// Facing: +Z. The player's own left is +X.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const PLAYER_DEFAULTS = {
  skin: '#e0ac69',
  hair: '#3b2414',
  hairStyle: 'short', // 'short' | 'quiff' | 'curly' | 'long' | 'buzz' | 'bald'
  beard: false,
  jersey: '#d62828',
  trim: '#ffffff',
  shorts: '#ffffff',
  socks: '#d62828',
  boots: '#151515',
  number: 10,
  name: 'PLAYER',
  height: 1, // overall scale
  build: 1, // torso / shoulder width (0.85 slim … 1.2 stocky)
  outline: true,
  outlineColor: '#1b1b1b',
};

// ---------- shared helpers ----------
let _gradient;
function gradientMap() {
  if (_gradient) return _gradient;
  const data = new Uint8Array([70, 160, 255]); // 3 shading bands
  _gradient = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  _gradient.minFilter = _gradient.magFilter = THREE.NearestFilter;
  _gradient.needsUpdate = true;
  return _gradient;
}

function outlineMaterial(color, thickness = 0.011) {
  return new THREE.ShaderMaterial({
    uniforms: { thickness: { value: thickness }, color: { value: new THREE.Color(color) } },
    vertexShader: `uniform float thickness;
      void main(){ vec3 p = position + normal * thickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }`,
    side: THREE.BackSide,
  });
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Head: sphere with a narrower jaw and flatter back
function headGeometry(r, seg = 40) {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const below = Math.max(0, -y / r);
    x *= 1 - 0.2 * below * below;
    z *= 1 - 0.06 * below;
    if (z < 0) z *= 0.9;
    if (y < 0) y *= 0.97;
    y *= 1.14; // oval, clearly taller than wide
    p.setXYZ(i, x, y, z);
  }
  return g;
}

// A shell that hugs the head: where mask(dir) ≈ 1 it sits `volume(dir)` above the skin,
// elsewhere it sinks inside the head (hidden). Used for hair and beard.
function shellGeometry(r, mask, volume) {
  let g = headGeometry(r, 64);
  const p = g.attributes.position;
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.set(p.getX(i), p.getY(i), p.getZ(i));
    const len = d.length();
    d.divideScalar(len);
    const c = mask(d);
    const k = c * (1 + volume(d)) + (1 - c) * 0.88;
    p.setXYZ(i, d.x * len * k, d.y * len * k, d.z * len * k);
  }
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g); // weld the UV seam so normals are smooth
  g.computeVertexNormals();
  return g;
}

// Hairline: high on the forehead, above the ears, low at the nape
const hairline = (d) => 0.42 * Math.max(0, d.z) - 0.55 * Math.max(0, -d.z) + 0.22 * d.x * d.x;
const strands = (d, k = 1) => 0.012 * k * Math.sin(Math.atan2(d.x, d.z) * 22 + d.y * 7);

const HAIR = {
  short: {
    mask: (d) => sstep(hairline(d) - 0.04, hairline(d) + 0.03, d.y),
    volume: (d) => 0.05 + 0.07 * Math.max(0, d.y) + strands(d),
  },
  buzz: {
    mask: (d) => sstep(hairline(d) - 0.02, hairline(d) + 0.02, d.y),
    volume: () => 0.022,
  },
  quiff: { // short sides, volume swept up at the front
    mask: (d) => sstep(hairline(d) - 0.04, hairline(d) + 0.03, d.y),
    volume: (d) => 0.035 + 0.1 * Math.max(0, d.y) ** 2 + 0.28 * Math.max(0, d.z) ** 1.5 * Math.max(0, d.y) ** 0.7 + strands(d, 1.4),
  },
  curly: {
    mask: (d) => sstep(hairline(d) - 0.05, hairline(d) + 0.03, d.y),
    volume: (d) => 0.12 + 0.08 * Math.max(0, d.y) + 0.035 * Math.sin(d.x * 31) * Math.sin(d.y * 29) * Math.sin(d.z * 27),
  },
  long: {
    mask: (d) => {
      const t = 0.42 * Math.max(0, d.z) - 0.95 * Math.max(0, -d.z) + 0.05 * d.x * d.x;
      return sstep(t - 0.04, t + 0.03, d.y);
    },
    volume: (d) => 0.07 + 0.05 * Math.max(0, d.y) + 0.06 * Math.max(0, -d.z) + strands(d, 1.6),
  },
};

const BEARD = {
  mask: (d) => {
    const jaw = sstep(0.12, 0.0, d.y) * sstep(-0.35, -0.15, d.z); // lower face, not the back of the neck
    const mouth = sstep(0.7, 0.85, d.z) * sstep(-0.62, -0.5, d.y) * sstep(-0.22, -0.32, d.y) * sstep(0.35, 0.2, Math.abs(d.x));
    const cheeks = sstep(0.55, 0.35, d.y + 0.25 * d.z); // keep upper cheeks clear
    return jaw * cheeks * (1 - mouth);
  },
  volume: (d) => 0.045 + strands(d, 0.6),
};

function jerseyBackTexture(cfg) {
  const c = document.createElement('canvas');
  c.width = 768; c.height = 480;
  const ctx = c.getContext('2d');
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.fillStyle = cfg.trim;
  ctx.font = 'bold 72px "Arial Black", Arial, sans-serif';
  ctx.lineWidth = 8;
  const name = String(cfg.name || '').toUpperCase().slice(0, 12);
  ctx.strokeText(name, 384, 95); ctx.fillText(name, 384, 95);
  ctx.font = 'bold 300px "Arial Black", Arial, sans-serif';
  ctx.lineWidth = 14;
  const num = String(cfg.number ?? '').slice(0, 2);
  ctx.strokeText(num, 384, 400); ctx.fillText(num, 384, 400);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- poses & animations ----------
const JOINTS = ['hips', 'spine', 'neck', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR'];

// Conventions (character faces +Z):
//  hip/shoulder X < 0 swings limb forward · knee X > 0 bends shin back · elbow X < 0 bends forearm forward
//  spine X > 0 leans forward · shoulderL Z > 0 raises left arm sideways (right arm: Z < 0)
//  hips Z < 0 rolls the whole body towards +X (its left) · pose.x / pose.y move the hips
function pose(over = {}) {
  const p = { x: 0, y: 0 };
  for (const j of JOINTS) p[j] = [0, 0, 0];
  p.shoulderL = [0, 0, 0.12]; p.shoulderR = [0, 0, -0.12];
  p.elbowL = [-0.2, 0, 0]; p.elbowR = [-0.2, 0, 0];
  for (const k in over) p[k] = typeof over[k] === 'number' ? over[k] : [...over[k]];
  return p;
}
const smooth = (t) => t * t * (3 - 2 * t);
function lerpPose(a, b, t, out = pose()) {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  for (const j of JOINTS) for (let i = 0; i < 3; i++) out[j][i] = a[j][i] + (b[j][i] - a[j][i]) * t;
  return out;
}
function copyPose(src, out = pose()) { return lerpPose(src, src, 0, out); }
function sampleKeys(keys, t) {
  if (t <= keys[0].t) return keys[0].p;
  for (let i = 0; i < keys.length - 1; i++) {
    if (t <= keys[i + 1].t) {
      const k = (t - keys[i].t) / (keys[i + 1].t - keys[i].t);
      return lerpPose(keys[i].p, keys[i + 1].p, smooth(k));
    }
  }
  return keys[keys.length - 1].p;
}
// mirror a pose left↔right (used for dives to the player's right)
function mirror(p) {
  const m = pose();
  m.x = -p.x; m.y = p.y;
  for (const j of JOINTS) {
    const src = j.endsWith('L') ? j.slice(0, -1) + 'R' : j.endsWith('R') ? j.slice(0, -1) + 'L' : j;
    const [rx, ry, rz] = p[src];
    m[j] = [rx, -ry, -rz];
  }
  return m;
}

const KICK_KEYS = [
  { t: 0.0, p: pose() },
  { t: 0.3, p: pose({ y: -0.03, spine: [-0.05, 0.25, 0], hipR: [0.9, 0, 0], kneeR: [1.5, 0, 0], hipL: [-0.15, 0, 0], kneeL: [0.3, 0, 0], shoulderL: [-0.3, 0, 1.1], elbowL: [-0.4, 0, 0], shoulderR: [0.4, 0, -0.5] }) },
  { t: 0.42, p: pose({ y: -0.05, spine: [0.08, -0.1, 0], hipR: [-0.7, 0, 0], kneeR: [0.25, 0, 0], ankleR: [0.45, 0, 0], hipL: [-0.1, 0, 0], kneeL: [0.35, 0, 0], shoulderL: [-0.2, 0, 1.2], shoulderR: [0.6, 0, -0.6] }) },
  { t: 0.64, p: pose({ y: 0.03, spine: [-0.15, -0.25, 0], hipR: [-1.6, 0, 0], kneeR: [0.05, 0, 0], ankleR: [0.3, 0, 0], kneeL: [0.1, 0, 0], shoulderL: [-0.5, 0, 1.3], shoulderR: [0.9, 0, -0.8] }) },
  { t: 1.1, p: pose() },
];

const CROUCH = pose({ y: -0.08, spine: [0.25, 0, 0], head: [-0.15, 0, 0], hipL: [-0.5, 0, 0], hipR: [-0.5, 0, 0], kneeL: [1.0, 0, 0], kneeR: [1.0, 0, 0], ankleL: [-0.5, 0, 0], ankleR: [-0.5, 0, 0], shoulderL: [-0.4, 0, 0.5], shoulderR: [-0.4, 0, -0.5], elbowL: [-0.9, 0, 0], elbowR: [-0.9, 0, 0] });
const AIR = pose({ y: 0.22, spine: [-0.1, 0, 0], head: [-0.3, 0, 0], hipL: [0.1, 0, 0.05], hipR: [0.1, 0, -0.05], kneeL: [0.7, 0, 0], kneeR: [0.7, 0, 0], shoulderL: [-2.6, 0, 0.5], shoulderR: [-2.6, 0, -0.5], elbowL: [-0.2, 0, 0], elbowR: [-0.2, 0, 0] });
const PUMP_UP = pose({ y: -0.02, spine: [-0.08, 0, 0], head: [-0.25, 0, 0], hipL: [-0.1, 0, 0.12], hipR: [-0.1, 0, -0.12], kneeL: [0.2, 0, 0], kneeR: [0.2, 0, 0], shoulderL: [-2.7, 0, 0.35], shoulderR: [-2.7, 0, -0.35], elbowL: [-0.4, 0, 0], elbowR: [-0.4, 0, 0] });
const PUMP_DOWN = pose({ y: -0.1, spine: [0.2, 0, 0], head: [-0.1, 0, 0], hipL: [-0.5, 0, 0.15], hipR: [-0.5, 0, -0.15], kneeL: [0.95, 0, 0], kneeR: [0.95, 0, 0], ankleL: [-0.45, 0, 0], ankleR: [-0.45, 0, 0], shoulderL: [-0.5, 0, 0.5], shoulderR: [-0.5, 0, -0.5], elbowL: [-2.1, 0, 0], elbowR: [-2.1, 0, 0] });
const PUMP_KEYS = [{ t: 0, p: PUMP_DOWN }, { t: 0.16, p: PUMP_UP }, { t: 0.3, p: PUMP_UP }, { t: 0.5, p: PUMP_DOWN }];
const TUCK = pose({ spine: [0.35, 0, 0], head: [0.2, 0, 0], hipL: [-1.7, 0, 0.05], hipR: [-1.7, 0, -0.05], kneeL: [2, 0, 0], kneeR: [2, 0, 0], shoulderL: [-1.1, 0, 0.2], shoulderR: [-1.1, 0, -0.2], elbowL: [-0.6, 0, 0], elbowR: [-0.6, 0, 0] });
const FLIP_KEYS = [{ t: 0, p: CROUCH }, { t: 0.2, p: CROUCH }, { t: 0.3, p: { ...AIR, y: 0 } }, { t: 0.48, p: TUCK }, { t: 0.66, p: TUCK }, { t: 0.86, p: { ...CROUCH, y: -0.02 } }, { t: 0.94, p: CROUCH }, { t: 1.1, p: { ...AIR, y: 0 } }, { t: 1.4, p: { ...AIR, y: 0 } }];
// Fists drive up past the chest, so the arms never sweep out sideways.
const DRIVE = pose({ y: 0.08, spine: [0.02, 0, 0], head: [-0.2, 0, 0], hipL: [-0.1, 0, 0.05], hipR: [-0.1, 0, -0.05], kneeL: [0.3, 0, 0], kneeR: [0.3, 0, 0], shoulderL: [-1.5, 0, 0.35], shoulderR: [-1.5, 0, -0.35], elbowL: [-2, 0, 0], elbowR: [-2, 0, 0] });
const CELEBRATE_KEYS = [{ t: 0, p: CROUCH }, { t: 0.13, p: DRIVE }, { t: 0.3, p: AIR }, { t: 0.45, p: AIR }, { t: 0.6, p: DRIVE }, { t: 0.75, p: CROUCH }];

// goalkeeper
const READY = pose({ y: -0.1, spine: [0.32, 0, 0], head: [-0.3, 0, 0], hipL: [-0.45, 0, 0.12], hipR: [-0.45, 0, -0.12], kneeL: [0.9, 0, 0], kneeR: [0.9, 0, 0], ankleL: [-0.45, 0, 0], ankleR: [-0.45, 0, 0], shoulderL: [-0.5, 0, 0.55], shoulderR: [-0.5, 0, -0.55], elbowL: [-0.7, 0, 0], elbowR: [-0.7, 0, 0] });
// Dives are built per shot from these key shapes; the "side" poses go to the player's left (+X).
const DIVE_SIDE = {
  push: pose({ x: 0.06, y: -0.17, hips: [0, 0, -0.18], spine: [0.3, 0, -0.1], head: [-0.25, 0, 0], hipL: [-0.4, 0, 0.35], hipR: [-0.6, 0, -0.05], kneeL: [1.2, 0, 0], kneeR: [1.1, 0, 0], ankleL: [-0.5, 0, 0], ankleR: [-0.5, 0, 0], shoulderL: [-0.6, 0, 1.0], shoulderR: [-0.6, 0, -0.3], elbowL: [-0.6, 0, 0], elbowR: [-0.8, 0, 0] }),
  // Arms converge above the head so both hands arrive around the ball.
  stretch: pose({ hips: [0, 0, -1.35], spine: [0.05, 0, -0.1], neck: [0, 0, -0.1], head: [0, 0.3, 0], hipL: [-0.1, 0, 0.25], hipR: [0.1, 0, -0.15], kneeL: [0.25, 0, 0], kneeR: [0.7, 0, 0], ankleL: [0.3, 0, 0], ankleR: [0.3, 0, 0], shoulderL: [-0.1, 0, 3.3], shoulderR: [-0.1, 0, -3.3], elbowL: [-0.05, 0, 0], elbowR: [-0.05, 0, 0] }),
  land: pose({ y: -0.58, hips: [0, 0, -1.5], spine: [0.1, 0, -0.1], neck: [0, 0, -0.1], head: [0, 0.4, 0], hipL: [-0.3, 0, 0.2], hipR: [-0.1, 0, -0.1], kneeL: [0.6, 0, 0], kneeR: [0.9, 0, 0], ankleL: [0.2, 0, 0], ankleR: [0.2, 0, 0], shoulderL: [-0.3, 0, 3.25], shoulderR: [-0.4, 0, -2.8], elbowL: [-0.3, 0, 0], elbowR: [-0.5, 0, 0] }),
  curl: pose({ y: -0.6, hips: [0, 0, -1.52], spine: [0.25, 0, -0.05], neck: [0, 0, -0.1], head: [0.1, 0.4, 0], hipL: [-0.6, 0, 0.15], hipR: [-0.4, 0, -0.1], kneeL: [1.1, 0, 0], kneeR: [1.2, 0, 0], ankleL: [0.1, 0, 0], ankleR: [0.1, 0, 0], shoulderL: [-0.3, 0, 3.2], shoulderR: [-1.4, 0, -0.3], elbowL: [-0.6, 0, 0], elbowR: [-0.9, 0, 0] }),
};
const DIVE_CENTER = {
  push: pose({ y: -0.2, spine: [0.35, 0, 0], head: [-0.3, 0, 0], hipL: [-0.7, 0, 0.1], hipR: [-0.7, 0, -0.1], kneeL: [1.4, 0, 0], kneeR: [1.4, 0, 0], ankleL: [-0.6, 0, 0], ankleR: [-0.6, 0, 0], shoulderL: [0.5, 0, 0.4], shoulderR: [0.5, 0, -0.4], elbowL: [-0.5, 0, 0], elbowR: [-0.5, 0, 0] }),
  high: pose({ spine: [-0.08, 0, 0], head: [-0.35, 0, 0], hipL: [0.05, 0, 0.05], hipR: [-0.5, 0, -0.05], kneeL: [0.3, 0, 0], kneeR: [1.3, 0, 0], ankleL: [0.3, 0, 0], ankleR: [0.3, 0, 0], shoulderL: [-2.9, 0, 0.1], shoulderR: [-2.9, 0, -0.1], elbowL: [-0.05, 0, 0], elbowR: [-0.05, 0, 0] }),
  low: pose({ y: -0.24, spine: [0.55, 0, 0], head: [-0.4, 0, 0], hipL: [-0.95, 0, 0.12], hipR: [-0.95, 0, -0.12], kneeL: [1.6, 0, 0], kneeR: [1.6, 0, 0], ankleL: [-0.65, 0, 0], ankleR: [-0.65, 0, 0], shoulderL: [-0.75, 0, -0.1], shoulderR: [-0.75, 0, 0.1], elbowL: [-0.15, 0, 0], elbowR: [-0.15, 0, 0] }),
};
// How far the hips can travel during a dive, in player units.
const DIVE_LIMITS = { x: 1.28, minY: -0.55, maxY: 0.42 };

const ANIMS = {
  idle: {
    loop: true,
    sample: (t) => {
      const b = Math.sin(t * 2.2);
      return pose({ y: 0.004 * b, spine: [0.02 * b, 0, 0], neck: [-0.02 * b, 0, 0], head: [0, 0.18 * Math.sin(t * 0.6), 0],
        shoulderL: [0.03 * b, 0, 0.14 + 0.02 * b], shoulderR: [0.03 * b, 0, -0.14 - 0.02 * b] });
    },
  },
  run: {
    loop: true,
    sample: (t) => {
      const w = t * 10, s = Math.sin(w), c = Math.cos(w);
      return pose({
        y: 0.035 * Math.abs(s), spine: [0.18, 0.12 * s, 0], head: [-0.12, -0.1 * s, 0],
        hipL: [-0.75 * s, 0, 0], hipR: [0.75 * s, 0, 0],
        kneeL: [0.2 + 1.1 * Math.max(0, c), 0, 0], kneeR: [0.2 + 1.1 * Math.max(0, -c), 0, 0],
        shoulderL: [0.7 * s, 0, 0.15], shoulderR: [-0.7 * s, 0, -0.15],
        elbowL: [-1.3, 0, 0], elbowR: [-1.3, 0, 0],
      });
    },
  },
  // Head down, hands on hips, slow breaths.
  dejected: {
    loop: true,
    sample: (t) => {
      const b = Math.sin(t * 1.8);
      return pose({ y: -0.01, spine: [0.2 + 0.02 * b, 0, 0], neck: [0.2, 0, 0], head: [0.38, 0.1 * Math.sin(t * 0.9), 0],
        hipL: [-0.12, 0, 0.1], hipR: [-0.12, 0, -0.1], kneeL: [0.12, 0, 0], kneeR: [0.12, 0, 0],
        shoulderL: [0.35, 0, 0.75], shoulderR: [0.35, 0, -0.75], elbowL: [-1.5, 0, -0.9], elbowR: [-1.5, 0, 0.9] });
    },
  },
  kick: { duration: 1.1, events: [{ t: 0.42, name: 'strike' }], sample: (t) => sampleKeys(KICK_KEYS, t) },
  celebrate: { loop: true, duration: 0.75, sample: (t) => sampleKeys(CELEBRATE_KEYS, t) },
  celebratePump: { loop: true, duration: 0.5, sample: (t) => sampleKeys(PUMP_KEYS, t) },
  celebrateFlip: {
    loop: true, duration: 1.4,
    sample: (t) => {
      const p = copyPose(sampleKeys(FLIP_KEYS, t));
      const air = Math.min(1, Math.max(0, (t - 0.22) / 0.66));
      p.y += 0.8 * 4 * air * (1 - air);
      // One backward turn around the hips; a finished turn is the same as none.
      p.hips[0] = air < 1 ? -Math.PI * 2 * smooth(air) : 0;
      return p;
    },
  },
  keeperReady: {
    loop: true,
    sample: (t) => {
      const s = Math.sin(t * 7); // small bounce on the toes
      const p = copyPose(READY);
      p.y += 0.012 * s; p.x = 0.03 * Math.sin(t * 2.3);
      return p;
    },
  },
};

// ---------- the player ----------
export function createPlayer(initial = {}) {
  let cfg = { ...PLAYER_DEFAULTS, ...initial };
  const object = new THREE.Group();
  object.name = 'Player';
  let joints = {};
  let disposables = [];
  const HIPS_Y = 0.74;
  const HEAD_SCALE = 0.56; // head modelled at r=0.21, shown at ≈0.12 → ~6.5 heads tall

  function build() {
    for (const d of disposables) d.dispose();
    disposables = [];
    object.clear();
    joints = {};

    const toon = (color, extra = {}) => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...extra });
      disposables.push(m); return m;
    };
    const mat = {
      skin: toon(cfg.skin), hair: toon(cfg.hair), jersey: toon(cfg.jersey), trim: toon(cfg.trim),
      shorts: toon(cfg.shorts), socks: toon(cfg.socks), boots: toon(cfg.boots),
      white: toon('#f4f1ea'), pupil: toon('#2a1d14'), mouth: toon('#8a4a44'),
    };
    const outline = outlineMaterial(cfg.outlineColor);
    const outlineHead = outlineMaterial(cfg.outlineColor, 0.011 / HEAD_SCALE * 0.7);
    disposables.push(outline, outlineHead);

    const geo = (g) => { disposables.push(g); return g; };
    const part = (parent, g, m, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], line = true, lineMat = outline } = {}) => {
      const mesh = new THREE.Mesh(geo(g), m);
      mesh.position.set(...pos); mesh.rotation.set(...rot); mesh.scale.set(...scale);
      mesh.castShadow = true;
      if (line && cfg.outline) mesh.add(new THREE.Mesh(mesh.geometry, lineMat));
      parent.add(mesh);
      return mesh;
    };
    const joint = (name, parent, pos) => {
      const j = new THREE.Object3D(); j.name = name; j.position.set(...pos);
      parent.add(j); joints[name] = j; return j;
    };

    const B = cfg.build;
    object.scale.setScalar(cfg.height);

    // --- hips & legs ---
    const hips = joint('hips', object, [0, HIPS_Y, 0]);
    part(hips, new THREE.CylinderGeometry(0.17 * B, 0.18 * B, 0.13, 24), mat.shorts, { pos: [0, -0.02, 0], scale: [1, 1, 0.78] });
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const hip = joint('hip' + side, hips, [0.09 * sx * B, -0.03, 0]);
      part(hip, new THREE.CylinderGeometry(0.085, 0.095, 0.18, 16), mat.shorts, { pos: [0, -0.07, 0] });
      part(hip, new THREE.CapsuleGeometry(0.062, 0.2, 6, 14), mat.skin, { pos: [0, -0.19, 0] });
      const knee = joint('knee' + side, hip, [0, -0.34, 0]);
      part(knee, new THREE.CapsuleGeometry(0.053, 0.22, 6, 14), mat.socks, { pos: [0, -0.16, 0] });
      part(knee, new THREE.TorusGeometry(0.055, 0.011, 8, 18), mat.trim, { pos: [0, -0.04, 0], rot: [Math.PI / 2, 0, 0], line: false });
      const ankle = joint('ankle' + side, knee, [0, -0.33, 0]);
      part(ankle, new THREE.SphereGeometry(0.07, 20, 14), mat.boots, { pos: [0, -0.025, 0.035], scale: [0.8, 0.65, 1.55] });
    }

    // --- torso ---
    const spine = joint('spine', hips, [0, 0.03, 0]);
    const torso = new THREE.Group();
    torso.scale.set(B * 0.95, 1.15, 0.72);
    spine.add(torso);
    const profile = [[0.0, 0], [0.16, 0], [0.18, 0.08], [0.19, 0.22], [0.215, 0.32], [0.15, 0.38], [0.0, 0.39]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    part(torso, new THREE.LatheGeometry(profile, 32), mat.jersey);
    const backTex = jerseyBackTexture(cfg); disposables.push(backTex);
    const backMat = toon('#ffffff', { map: backTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    part(torso, new THREE.CylinderGeometry(0.214, 0.19, 0.24, 32, 1, true, Math.PI - 0.9, 1.8), backMat, { pos: [0, 0.19, 0], line: false });
    part(spine, new THREE.TorusGeometry(0.06, 0.016, 10, 24), mat.trim, { pos: [0, 0.43, 0], rot: [Math.PI / 2, 0, 0] });

    // --- arms ---
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const sh = joint('shoulder' + side, spine, [0.195 * sx * B, 0.36, 0]);
      part(sh, new THREE.CapsuleGeometry(0.06, 0.07, 6, 14), mat.jersey, { pos: [0, -0.05, 0] });
      part(sh, new THREE.TorusGeometry(0.052, 0.012, 8, 18), mat.trim, { pos: [0, -0.11, 0], rot: [Math.PI / 2, 0, 0], line: false });
      part(sh, new THREE.CapsuleGeometry(0.043, 0.12, 6, 12), mat.skin, { pos: [0, -0.15, 0] });
      const el = joint('elbow' + side, sh, [0, -0.25, 0]);
      part(el, new THREE.CapsuleGeometry(0.039, 0.13, 6, 12), mat.skin, { pos: [0, -0.1, 0] });
      part(el, new THREE.SphereGeometry(0.045, 16, 12), mat.skin, { pos: [0, -0.22, 0.005], scale: [0.85, 1.2, 0.65] });
    }

    // --- neck & head ---
    const neck = joint('neck', spine, [0, 0.43, 0]);
    part(neck, new THREE.CylinderGeometry(0.045, 0.052, 0.11, 14), mat.skin, { pos: [0, 0.04, 0] });
    const head = joint('head', neck, [0, 0.07, 0]);
    const H = new THREE.Group();
    H.position.set(0, 0.11, 0.01);
    // Narrower on X and slightly flatter on Z — gives a more oval, realistic head than a round one.
    H.scale.set(HEAD_SCALE * 0.86, HEAD_SCALE * 1.04, HEAD_SCALE * 0.94);
    head.add(H);
    const hp = (g, m, o = {}) => part(H, g, m, { lineMat: outlineHead, ...o });

    hp(headGeometry(0.21), mat.skin);
    for (const sx of [1, -1]) {
      hp(new THREE.SphereGeometry(0.042, 12, 10), mat.skin, { pos: [0.205 * sx, -0.01, -0.01], scale: [0.45, 1, 0.75] }); // ears
      hp(new THREE.SphereGeometry(0.032, 16, 12), mat.white, { pos: [0.07 * sx, 0.02, 0.19], scale: [1, 0.75, 0.45], line: false });
      hp(new THREE.SphereGeometry(0.019, 14, 10), mat.pupil, { pos: [0.069 * sx, 0.019, 0.198], scale: [1, 1, 0.6], line: false });
      hp(new THREE.SphereGeometry(0.006, 8, 6), mat.white, { pos: [0.063 * sx, 0.026, 0.207], line: false });
      hp(new THREE.BoxGeometry(0.07, 0.014, 0.014), mat.hair, { pos: [0.072 * sx, 0.07, 0.19], rot: [-0.2, 0.25 * sx, -0.12 * sx], line: false }); // brows
    }
    hp(new THREE.ConeGeometry(0.026, 0.075, 12), mat.skin, { pos: [0, -0.02, 0.215], rot: [0.35, 0, 0], scale: [1, 1, 0.8] }); // nose bridge
    hp(new THREE.SphereGeometry(0.024, 12, 10), mat.skin, { pos: [0, -0.055, 0.218], scale: [1.1, 0.85, 0.9] }); // nose tip
    hp(new THREE.TorusGeometry(0.03, 0.006, 6, 14, Math.PI), mat.mouth, { pos: [0, -0.105, 0.185], rot: [0.3, 0, Math.PI], scale: [1, 0.5, 1], line: false });

    const style = HAIR[cfg.hairStyle];
    if (style) hp(shellGeometry(0.21, style.mask, style.volume), mat.hair);
    if (cfg.hairStyle === 'long') { // hair falling behind the neck
      hp(new THREE.CapsuleGeometry(0.15, 0.16, 8, 18), mat.hair, { pos: [0, -0.2, -0.1], scale: [1.15, 1, 0.5] });
    }
    if (cfg.beard) {
      hp(shellGeometry(0.21, BEARD.mask, BEARD.volume), mat.hair);
      hp(new THREE.CapsuleGeometry(0.012, 0.06, 4, 8), mat.hair, { pos: [0, -0.083, 0.205], rot: [0, 0, Math.PI / 2], line: false }); // moustache
    }

    applyPose(applied);
  }

  // ----- animation state -----
  let diveAnim = null;
  let offsetX = 0, blendTime = 0.15;
  let current = 'idle', time = 0, blend = 1, then = null, onEvent = null;
  let fired = new Set();
  const applied = pose();
  let snapshot = pose();

  function applyPose(p) {
    for (const j of JOINTS) {
      const node = joints[j]; if (!node) continue;
      node.rotation.set(p[j][0], p[j][1], p[j][2]);
    }
    if (joints.hips) joints.hips.position.set(p.x, HIPS_Y + p.y, 0);
  }

  function play(name, opts = {}) {
    const a = name === 'dive' ? diveAnim : ANIMS[name];
    if (!a) throw new Error(`Unknown animation "${name}"`);
    snapshot = copyPose(applied);
    // `stay` keeps the character where the last animation left it; `blendTime` slows the change of pose.
    offsetX = opts.stay ? applied.x : 0;
    blendTime = opts.blendTime ?? 0.15;
    blend = 0; time = 0; current = name;
    then = 'then' in opts ? opts.then : a.loop || a.hold ? null : a.next ?? 'idle';
    onEvent = opts.onEvent ?? null;
    fired = new Set();
  }

  /** Hands' midpoint and lowest limb of a pose, relative to the player's feet and before `height` scaling. */
  function measure(p) {
    applyPose(p);
    object.updateMatrixWorld(true);
    const toLocal = object.matrixWorld.clone().invert();
    const point = new THREE.Vector3();
    const at = (name, y = 0) => joints[name].localToWorld(point.set(0, y, 0)).applyMatrix4(toLocal);
    const hands = new THREE.Vector3();
    let lowest = Infinity;
    for (const side of ['L', 'R']) {
      hands.addScaledVector(at('elbow' + side, -0.22), 0.5);
      lowest = Math.min(lowest, point.y);
      for (const name of ['elbow', 'shoulder', 'knee', 'ankle']) lowest = Math.min(lowest, at(name + side).y);
    }
    applyPose(applied);
    return { hands, lowest };
  }

  // Lift the hips just enough to keep every limb above the grass.
  function aboveGround(p) {
    p.y += Math.max(0, 0.055 - measure(p).lowest);
    return p;
  }

  /**
   * Goalkeeper dive: the hands reach (x, y) after `stretch` seconds. x > 0 is the player's left; units match
   * the player's parent. Targets beyond DIVE_LIMITS are reached for but not touched.
   */
  function dive({ x, y, stretch }) {
    const targetX = Math.abs(x) / cfg.height;
    const targetY = y / cfg.height;
    // Close shots are parried upright; the body only goes horizontal for wide ones.
    const reach = sstep(0.3, 0.75, targetX);
    const upright = lerpPose(DIVE_CENTER.low, DIVE_CENTER.high, sstep(0.45, 0.95, targetY));
    const extended = lerpPose(upright, DIVE_SIDE.stretch, reach);
    // High corners need a more upright body; low ones tip the hands down and the feet up.
    extended.hips[2] += reach * (0.45 * sstep(0.6, 1.25, targetY) - 0.3 * sstep(0.6, 0.2, targetY));
    const { hands } = measure(extended);
    extended.x = Math.min(DIVE_LIMITS.x, Math.max(0, extended.x + targetX - hands.x));
    extended.y = Math.min(DIVE_LIMITS.maxY, Math.max(DIVE_LIMITS.minY, extended.y + targetY - hands.y));
    aboveGround(extended);
    // A side step recovers to the ready stance; a real dive stays on the ground.
    const grounded = reach > 0.6;
    const land = copyPose(grounded ? DIVE_SIDE.land : READY);
    const rest = copyPose(grounded ? DIVE_SIDE.curl : READY);
    land.x = rest.x = extended.x + 0.1 * reach;
    aboveGround(land);
    aboveGround(rest);
    const keys = [
      { t: 0, p: READY },
      { t: 0.35 * stretch, p: lerpPose(DIVE_CENTER.push, DIVE_SIDE.push, reach) },
      { t: stretch, p: extended },
      { t: stretch + 0.35, p: land },
      { t: stretch + 0.85, p: rest },
    ];
    diveAnim = { duration: stretch + 0.85, hold: true, sample: (t) => sampleKeys(x < 0 ? mirrored : keys, t) };
    const mirrored = x < 0 ? keys.map(({ t, p }) => ({ t, p: mirror(p) })) : keys;
    play('dive');
  }

  function update(dt) {
    dt = Math.min(dt, 0.1);
    time += dt;
    const a = current === 'dive' ? diveAnim : ANIMS[current];
    for (const e of a.events ?? []) {
      if (!fired.has(e.name) && time >= e.t) { fired.add(e.name); onEvent?.(e.name); }
    }
    if (!a.loop && time >= a.duration && then) { play(then); return update(0); }
    const t = a.loop && a.duration ? time % a.duration : Math.min(time, a.duration ?? Infinity);
    const target = copyPose(a.sample(t));
    target.x += offsetX;
    if (blend < 1) {
      blend = Math.min(1, blend + dt / blendTime);
      lerpPose(snapshot, target, smooth(blend), applied);
    } else copyPose(target, applied);
    applyPose(applied);
  }

  function setConfig(partial) { cfg = { ...cfg, ...partial }; build(); }
  function dispose() { for (const d of disposables) d.dispose(); disposables = []; object.clear(); }

  build();
  return {
    object, play, dive, update, setConfig, dispose,
    joints: () => joints,
    get animation() { return current; },
    get config() { return { ...cfg }; },
    animations: Object.keys(ANIMS),
  };
}
