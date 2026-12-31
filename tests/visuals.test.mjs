import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import * as THREE from 'three';

const bundle = await build({
  stdin: {
    contents: `export * from './src/visuals/cameraDirector'; export { LOOKS, getLook } from './src/constants/looks';
      export { STADIUMS } from './src/constants/stadiums'; export { createCrowdStrips } from './src/visuals/crowdStrips';
      export { animateFinale, animateKicker, KICKER_START } from './src/utils/playerAnimation';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node', external: ['three'],
});
const source = bundle.outputFiles[0].text.replace(/"(three(?:\/[^"\n]+)?)"/g, (_, name) => JSON.stringify(import.meta.resolve(name)));
const visuals = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const { springTowards, createCameraDirector, STADIUMS, LOOKS, KICKER_START } = visuals;

const HOME = [0, 3.15, 9.4];
const cue = (more = {}) => ({ phase: 'aiming', aimX: 0, ball: new THREE.Vector3(0, 0.11, 0), struck: false, sinceOutcome: 0, ...more });
const film = (cues, { fps = 60, aspect = 16 / 9, reducedMotion = false } = {}) => {
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 500);
  const director = createCameraDirector(camera, HOME, { reducedMotion, baseFov: () => 45 });
  director.cut();
  const path = [];
  for (const [seconds, next] of cues) for (let i = 0; i < seconds * fps; i++) {
    director.update(1 / fps, next);
    path.push(camera.position.clone());
  }
  return { camera, path };
};

test('the camera spring settles on its target without overshooting, at any frame rate', () => {
  for (const fps of [15, 30, 60, 120]) {
    let state = { value: 0, velocity: 0 };
    for (let i = 0; i < fps * 3; i++) {
      state = springTowards(state.value, state.velocity, 1, 0.5, 1 / fps);
      assert.ok(state.value <= 1.001, `overshoot at ${fps} fps`);
    }
    assert.ok(Math.abs(state.value - 1) < 0.01);
  }
});

test('the camera never jumps between the moments of a shot', () => {
  const { path } = film([
    [1, cue()], [0.5, cue({ phase: 'height', aimX: 2 })], [0.6, cue({ phase: 'shooting', struck: true, ball: new THREE.Vector3(2.5, 1.5, -5) })],
    [1.5, cue({ phase: 'result', outcome: 'goal', aimX: 2.5, sinceOutcome: 1, struck: true })],
  ]);
  for (let i = 1; i < path.length; i++) assert.ok(path[i].distanceTo(path[i - 1]) < 0.3, `jump at frame ${i}`);
});

test('the finale brings the camera close to the player', () => {
  const { camera } = film([[0.5, cue()], [5, cue({ finale: true })]]);
  const player = new THREE.Vector3(KICKER_START.x, 1.2, KICKER_START.z);
  assert.ok(camera.position.distanceTo(player) < 4.5);
  const onScreen = player.clone().project(camera);
  assert.ok(onScreen.x > 0.15 && onScreen.x < 0.8, 'the player stands right of the result');
});

test('every stadium has a complete look', () => {
  for (const { id } of STADIUMS) {
    const look = LOOKS[id];
    assert.ok(look, id);
    for (const part of ['sky', 'key', 'fill', 'rim', 'fog', 'grass']) assert.ok(look[part], `${id} ${part}`);
    assert.ok(look.crowd > 0 && look.crowd <= 1 && look.scenery > 0 && look.scenery <= 1, id);
  }
});

test('the scorer celebrates facing the camera, and nobody else does', () => {
  const run = (mood, x = 2) => {
    const played = [];
    const kicker = { state: { current: 'idle' }, object: new THREE.Group(), update() {}, player: { play: name => played.push(name) } };
    const root = new THREE.Group();
    for (let t = 0; t < 4; t += 1 / 60) visuals.animateKicker(kicker, root, t, x, 1 / 60, mood);
    const facing = new THREE.Vector3(0, 0, 1).applyEuler(kicker.object.rotation);
    return { facing: facing.z, root, last: played.at(-1) };
  };
  for (const x of [-2, 2]) {
    const goal = run({ celebration: 'jump', dejected: false }, x);
    assert.ok(goal.facing > 0.7);
    assert.ok(Math.sign(goal.root.position.x) === -Math.sign(x), 'he clears the view of the ball');
    assert.equal(goal.last, 'celebrate');
  }
  const miss = run({ celebration: null, dejected: true });
  assert.ok(miss.facing < 0);
  assert.equal(miss.last, 'dejected');
});
