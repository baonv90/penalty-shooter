import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import * as THREE from 'three';

const bundle = await build({
  entryPoints: [new URL('../src/characters/player.js', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'node', external: ['three'],
});
const source = bundle.outputFiles[0].text.replace(/"(three(?:\/[^"\n]+)?)"/g, (_, name) => JSON.stringify(import.meta.resolve(name)))
  .replace(/'(three(?:\/[^'\n]+)?)'/g, (_, name) => JSON.stringify(import.meta.resolve(name)));
const { createPlayer } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const context = new Proxy({}, { get: () => () => {}, set: () => true });
const STRETCH = 0.36;
const dive = (x, y, seconds) => {
  const original = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  try {
    const player = createPlayer({ height: 1.5, build: 1.1 });
    player.play('keeperReady');
    for (let i = 0; i < 20; i++) player.update(0.02);
    player.dive({ x, y, stretch: STRETCH });
    for (let i = 0; i < Math.round(seconds * 100); i++) player.update(0.01);
    player.object.updateMatrixWorld(true);
    const joints = player.joints();
    const at = (name, offset = 0) => joints[name].localToWorld(new THREE.Vector3(0, offset, 0));
    const hands = at('elbowL', -0.22).add(at('elbowR', -0.22)).multiplyScalar(0.5);
    const limbs = ['L', 'R'].flatMap(side => [at('elbow' + side, -0.22), at('elbow' + side), at('knee' + side), at('ankle' + side)]);
    return { hands, lowest: Math.min(...limbs.map(point => point.y)), hips: at('hips') };
  } finally { globalThis.document = original; }
};

test('the hands meet the ball at full stretch, for high, middle and low shots on both sides', () => {
  for (const side of [-1, 1]) for (const [x, y] of [[2.8, 1.6], [2.8, 0.9], [2.8, 0.4], [1.8, 1]]) {
    const { hands } = dive(side * x, y, STRETCH);
    assert.ok(Math.hypot(hands.x - side * x, hands.y - y) < 0.2, `target ${side * x},${y}: hands ${hands.x.toFixed(2)},${hands.y.toFixed(2)}`);
  }
});

test('no limb sinks into the grass and a full dive ends lying down', () => {
  for (const [x, y] of [[3.2, 1.7], [3.2, 0.3], [1.2, 0.8], [0.7, 0.6], [0, 0.5], [0, 2]]) {
    for (const seconds of [STRETCH, STRETCH + 0.35, STRETCH + 0.9]) {
      assert.ok(dive(x, y, seconds).lowest > 0, `target ${x},${y} at ${seconds}s`);
    }
  }
  assert.ok(dive(3.2, 1, STRETCH + 0.9).hips.y < 0.6);
  assert.ok(dive(0, 1, STRETCH + 0.9).hips.y > 0.8);
});
