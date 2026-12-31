import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import * as THREE from 'three';

const bundle = await build({
  stdin: {
    contents: `export { usePenaltyPhysics } from './src/hooks/usePenaltyPhysics'; export { chooseCharizardAction } from './src/utils/charizardKeeper';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node', external: ['three'],
  plugins: [{ name: 'headless-physics', setup(build) {
    build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'test' }));
    build.onResolve({ filter: /\/audio$/ }, () => ({ path: 'audio', namespace: 'test' }));
    build.onResolve({ filter: /\/playerAnimation$/ }, () => ({ path: 'kicker', namespace: 'test' }));
    build.onResolve({ filter: /\/charizardFire$/ }, () => ({ path: 'fire', namespace: 'test' }));
    build.onLoad({ filter: /.*/, namespace: 'test' }, args => ({ contents: {
      react: 'export const useRef = current => ({ current }); export const useCallback = fn => fn;',
      audio: 'export const playCheer = () => {}; export const playChime = () => {}; export const playGroan = () => {}; export const playKick = () => {}; export const playFireBreath = () => {};',
      kicker: 'export const KICK_CONTACT_TIME = .72; export const KICKER_START = { x: 1, z: 4 }; export const animateKicker = () => {}; export const animateFinale = () => {};',
      fire: `import * as THREE from 'three'; export const createCharizardFire = () => ({ group:new THREE.Group(), light:new THREE.PointLight(), reset(){}, update(){}, destroyBall(position){ globalThis.burnedPosition = position.clone(); } });`,
    }[args.path] }));
  } }],
});
const source = bundle.outputFiles[0].text.replace(/"(three(?:\/[^"\n]+)?)"/g, (_, name) => JSON.stringify(import.meta.resolve(name)));
const { usePenaltyPhysics, chooseCharizardAction } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('Dracaufeu chooses fire on 33% of rolls', () => {
  const original = Math.random;
  try {
    const counts = { fly: 0, fire: 0 };
    for (let i = 0; i < 1000; i++) {
      Math.random = () => i / 1000;
      counts[chooseCharizardAction()]++;
    }
    assert.deepEqual(counts, { fly: 670, fire: 330 });
  } finally { Math.random = original; }
});

test('a fire attack burns once before the goal line, cannot score, and resets the ball for the next shot', async () => {
  const original = { random: Math.random, performance: globalThis.performance, document: globalThis.document,
    request: globalThis.requestAnimationFrame, cancel: globalThis.cancelAnimationFrame };
  let nextFrame;
  let now = 0;
  let rolls = 0;
  Math.random = () => { rolls++; return 0.1; };
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  globalThis.requestAnimationFrame = fn => { nextFrame = fn; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const results = [];
    const props = { current: { phase: 'aiming', gkType: 'charizard', players: [{ gkType: 'charizard' }],
      aimValue: 0.5, ballTarget: [0, 1, -4.04], shotSpeed: 25, difficulty: 'medium',
      jerseyColor: 'bg-red-600', onShotResolved: result => results.push(result) } };
    const keeper = new THREE.Group();
    const mouth = new THREE.Object3D();
    keeper.add(mouth);
    const ballGroup = new THREE.Group();
    const elements = {
      scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: { render() {}, async compileAsync() {} },
      ballGroup, pGroup: new THREE.Group(), gkGroup: new THREE.Group(), goalFrame: new THREE.Group(),
      kicker: {}, aimGuide: { group: new THREE.Group(), update() {} }, goalNet: { hit() {}, setAge() {} },
      confetti: { fire() {}, clear() {}, update() {} }, turfBurst: { setAge() {} }, ballTrail: { clear() {}, update() {} },
      director: { baseFov: () => 50, cut() {}, update() {} },
      gkData: { group: keeper, speedMultiplier: 1.65, scale: 1, pokemon: { mouth, animate() {} } },
      pShirtMat: new THREE.MeshStandardMaterial(), pNumberMat: new THREE.MeshBasicMaterial(),
      stadiumData: {},
    };
    elements.gkGroup.add(keeper);
    const stop = usePenaltyPhysics(props).startAnimation(elements);
    await Promise.resolve();
    rolls = 0;
    props.current.phase = 'shooting';
    for (let i = 0; i < 140; i++) { now += 1000 / 60; nextFrame(now); }
    assert.deepEqual(results, ['burn']);
    assert.equal(rolls, 1, 'the action is rolled once for the entire shot');
    assert.equal(ballGroup.visible, false);
    assert.ok(globalThis.burnedPosition.z > -4.04, 'ball is consumed before crossing the goal line');
    props.current.phase = 'aiming';
    now += 1000 / 60; nextFrame(now);
    assert.equal(ballGroup.visible, true);
    assert.deepEqual(ballGroup.position.toArray(), [0, 0.15, 2]);
    Math.random = () => 0.9;
    props.current.phase = 'shooting';
    for (let i = 0; i < 100; i++) { now += 1000 / 60; nextFrame(now); }
    assert.deepEqual(results, ['burn', 'goal'], 'a flying attempt still needs physical contact to save');
    stop();
  } finally {
    Math.random = original.random;
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: original.performance });
    globalThis.document = original.document;
    globalThis.requestAnimationFrame = original.request;
    globalThis.cancelAnimationFrame = original.cancel;
    delete globalThis.burnedPosition;
  }
});
