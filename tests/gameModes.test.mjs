import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import * as THREE from 'three';

const bundle = await build({
  stdin: {
    contents: `export * from './src/utils/streak'; export * from './src/utils/shotResult'; export * from './src/utils/shotReplay';
      export { nextTargets, findHitTarget, TARGET_COUNT, TARGET_RADIUS } from './src/utils/trainingTargets';
      export { createShot, chooseKeeperDive, getAimTargetY, humanDiveY, isInsideGoal } from './src/utils/shotSimulation';
      export { useCareerStore } from './src/store/careerStore'; export { calcGoalScore, TOTAL_RANKS } from './src/constants/careerConfig';
      export * from './src/constants/rewards'; export * from './src/store/rewardStore'; export { useGameStore } from './src/store/gameStore'; export { getHexColor } from './src/utils/textures';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, write: false, format: 'esm', platform: 'node', external: ['three'],
  plugins: [{ name: 'no-react', setup(build) {
    build.onResolve({ filter: /^zustand$/ }, () => ({ path: 'zustand', namespace: 'test' }));
    build.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: `export const create = init => { let state;
      const listeners = [];
      const set = next => { state = { ...state, ...(typeof next === 'function' ? next(state) : next) }; listeners.forEach(f => f(state)); };
      state = init(set, () => state); return { getState: () => state, setState: set, subscribe: f => { listeners.push(f); } }; };` }));
  } }],
});
const source = bundle.outputFiles[0].text.replace(/"(three(?:\/[^"\n]+)?)"/g, (_, name) => JSON.stringify(import.meta.resolve(name)));
// Each load is a fresh page visit that finds whatever was saved before.
let visits = 0;
const visit = (saved = {}) => {
  globalThis.localStorage = {
    getItem: key => (key in saved ? saved[key] : null),
    setItem: (key, value) => { saved[key] = String(value); },
  };
  return import(`data:text/javascript;base64,${Buffer.from(`${source}\n//${visits++}`).toString('base64')}`);
};
const game = await visit();

const withRandom = (value, run) => {
  const original = Math.random;
  Math.random = typeof value === 'function' ? value : () => value;
  try { return run(); } finally { Math.random = original; }
};

test('a streak counts only the latest goals in a row and lights the ball from three', () => {
  assert.equal(game.goalStreak([]), 0);
  assert.equal(game.goalStreak(['goal', 'goal', 'miss', 'goal', 'goal']), 2);
  assert.equal(game.goalStreak(['goal', 'goal', 'goal', 'post']), 0);
  assert.equal(game.isOnFire(2), false);
  assert.equal(game.isOnFire(3), true);
  assert.equal(game.withStreakBonus(100, 2), 100);
  assert.equal(game.withStreakBonus(100, 3), 150);
});

test('a Solo League streak carries into the next rank, pays its bonus and ends on a miss', () => {
  const { getState } = game.useCareerStore;
  getState().startCareer('Bao');
  for (let i = 0; i < 5; i++) getState().recordCareerShot('goal', 1);
  assert.equal(getState().roundPhase, 'roundResult');
  const first = game.calcGoalScore(1, 1);
  // Three normal goals, then two on fire, plus the bonus for a perfect round.
  assert.equal(getState().score, first * 3 + first * 1.5 * 2 + 800);
  getState().continueAfterRound();
  assert.equal(getState().rank, 2);
  assert.equal(getState().streak, 5);
  getState().recordCareerShot('goal', 1);
  assert.equal(getState().roundScore, game.calcGoalScore(2, 1) * 1.5);
  getState().recordCareerShot('miss', 1);
  assert.equal(getState().streak, 0);
});

test('every aimed height is on target when green, and only high shots go over when mistimed', () => {
  for (const roll of [0, 0.5, 0.999]) withRandom(roll, () => {
    for (const aim of [0, 0.5, 1]) for (const x of [-3, 0.2, 3]) {
      const [shotX, shotY] = game.createShot(x, 1.3, game.getAimTargetY(aim)).target;
      assert.ok(game.isInsideGoal(shotX, shotY, 0.15), `aim ${aim} at ${x}: ${shotX},${shotY}`);
    }
    assert.ok(game.createShot(2.5, 1.7, game.getAimTargetY(0)).target[1] < 1.5);
    assert.ok(game.createShot(2.5, 1.7, game.getAimTargetY(1)).target[1] > 2.4);
  });
  const high = game.getAimTargetY(1);
  assert.ok(game.createShot(0, 1, high).speed < 12, 'a high shot down the middle is chipped');
  assert.ok(game.createShot(3, 1, high).speed > 20, 'a high corner is still struck hard');
});

test('a full-stretch dive cannot reach the top corner, but a jump in the middle can go high', () => {
  assert.ok(game.humanDiveY(3, 1.85) < 1.4);
  assert.ok(game.humanDiveY(-3, 1.85) < 1.4);
  assert.equal(game.humanDiveY(3, 0.4), 0.4);
  assert.equal(game.humanDiveY(0, 1.85), 1.85);
});

test('Psyduck freezes or dives away from the ball, never toward it', () => {
  const dives = [-2.5, 2.5].map(x => Array.from({ length: 200 }, () => game.chooseKeeperDive(x, 'easy', 'psyduck', 1.2)));
  assert.ok(dives[0].every(x => x >= 0) && dives[1].every(x => x <= 0));
  for (const list of dives) assert.ok(list.some(x => x === 0) && list.some(x => Math.abs(x) > 0.8));
});

test('only wide saves made by the keeper itself are replayed', () => {
  assert.equal(game.isBigSave('save', {}, 2.5), true);
  assert.equal(game.isBigSave('save', {}, 0.5), false);
  assert.equal(game.isBigSave('save', { attack: 'water' }, 2.5), false);
  assert.equal(game.isBigSave('goal', {}, 2.5), false);
});

test('training targets never overlap, survive misses and move after a hit', () => {
  for (let round = 0; round < 200; round++) {
    let targets = game.nextTargets([]);
    assert.equal(targets.length, game.TARGET_COUNT);
    for (const a of targets) for (const b of targets)
      if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > game.TARGET_RADIUS * 2);
    assert.deepEqual(game.nextTargets(targets), targets, 'a miss changes nothing');
    const hit = game.findHitTarget(targets, targets[1].x + 0.2, targets[1].y - 0.1);
    assert.equal(hit.id, targets[1].id);
    const next = game.nextTargets(targets, hit.id);
    assert.deepEqual([next[0], next[2]], [targets[0], targets[2]]);
    assert.notEqual(next[1].id, hit.id);
    assert.ok(next[1].x !== hit.x || next[1].y !== hit.y);
  }
  assert.equal(game.findHitTarget([{ id: 1, x: 2, y: 1, points: 10 }], 0, 1), undefined);
});

test('a replay reproduces recorded poses, blends between frames and starts afresh for each shot', () => {
  const replay = game.createShotReplay();
  assert.equal(replay.apply(1), undefined);
  const root = new THREE.Group();
  const joint = new THREE.Object3D();
  root.add(joint);
  replay.begin([root]);
  for (let i = 0; i <= 4; i++) {
    root.position.x = i;
    joint.rotation.z = i * 0.2;
    replay.record(1 + i * 0.1, { ballVisible: i < 4 });
  }
  root.position.x = 99;
  replay.apply(1.15);
  assert.ok(Math.abs(root.position.x - 1.5) < 1e-4);
  assert.ok(Math.abs(joint.rotation.z - 0.3) < 1e-4);
  assert.equal(replay.apply(5).ballVisible, false);
  assert.equal(root.position.x, 4);
  replay.begin([root]);
  assert.equal(replay.apply(1), undefined);
  // Long shots stop recording instead of growing without limit.
  for (let i = 0; i < 1000; i++) replay.record(i / 30, { ballVisible: true });
  assert.ok(replay.end < 6);
});

test('there is one reward for every Solo League rank, each with its own look', () => {
  assert.deepEqual(game.REWARDS.map(reward => reward.rank), Array.from({ length: game.TOTAL_RANKS }, (_, i) => i + 1));
  for (const { id } of game.REWARDS.filter(reward => reward.kind === 'kit')) {
    const hex = game.getHexColor(id);
    assert.notEqual(hex, game.getHexColor('unknown'));
    assert.equal(game.getKit(id, hex).jersey, '#' + hex.toString(16).padStart(6, '0'));
    assert.notEqual(game.getKit(id, hex).shorts, '#ffffff');
  }
});

test('beating a rank unlocks its reward once, and a failed round unlocks nothing', async () => {
  const page = await visit();
  const career = page.useCareerStore;
  const round = result => { for (let i = 0; i < 5; i++) career.getState().recordCareerShot(result, 1); };
  career.getState().startCareer('Bao');
  round('miss');
  assert.equal(career.getState().newReward, undefined);
  assert.equal(page.useRewardStore.getState().beaten, 0);
  career.getState().continueAfterRound();
  round('goal');
  assert.equal(career.getState().newReward.id, 'duck');
  career.getState().startCareer('Bao');
  round('goal');
  assert.equal(career.getState().newReward, undefined);
  assert.equal(page.useRewardStore.getState().beaten, 1);
});

test('a chosen look survives a reload, and switching it off returns to normal', async () => {
  const saved = {};
  let page = await visit(saved);
  const byId = id => page.REWARDS.find(reward => reward.id === id);
  page.toggleReward(byId('duck'), 0);
  assert.equal(page.useGameStore.getState().ballType, 'standard', 'a locked reward cannot be used');
  for (let rank = 1; rank <= 3; rank++) page.useRewardStore.getState().beatRank(rank);
  page.toggleReward(byId('duck'), 0);
  page.toggleReward(byId('pump'), 1);
  page.toggleReward(byId('bg-teal-500'), 1);

  page = await visit(saved);
  let state = page.useGameStore.getState();
  assert.equal(page.useRewardStore.getState().beaten, 3);
  assert.equal(state.ballType, 'duck');
  assert.equal(state.players[1].celebration, 'pump');
  assert.equal(state.players[1].jerseyColor, 'bg-teal-500');
  // Taking the kit for the other player never leaves both in the same shirt.
  page.toggleReward(byId('bg-teal-500'), 0);
  state = page.useGameStore.getState();
  assert.equal(state.players[0].jerseyColor, 'bg-teal-500');
  assert.notEqual(state.players[1].jerseyColor, 'bg-teal-500');
  page.toggleReward(byId('bg-teal-500'), 0);
  page.toggleReward(byId('duck'), 0);
  state = page.useGameStore.getState();
  assert.equal(state.ballType, 'standard');
  assert.ok(page.getKit(state.players[0].jerseyColor, 0).shorts === '#ffffff');
  assert.notEqual(state.players[0].jerseyColor, state.players[1].jerseyColor);
});

test('damaged, unknown or still locked saved choices are ignored', async () => {
  for (const text of ['{oops', 'null', '{"beaten":"x","ball":"nope","players":[{"color":"bg-pink-1","celebration":"fly"}]}',
    '{"beaten":0,"ball":"thunder","players":[{"color":"bg-yellow-600","celebration":"flip"}]}']) {
    const page = await visit({ penalty_rewards: text });
    const { ballType, players } = page.useGameStore.getState();
    assert.deepEqual([page.useRewardStore.getState().beaten, ballType, players[0].jerseyColor, players[0].celebration], [0, 'standard', 'bg-red-600', undefined], text);
  }
});

test('ranks beaten before rewards existed are counted from the leaderboard', async () => {
  const page = await visit({ penalty_career_lb: JSON.stringify([{ maxRank: 2 }, { maxRank: 5 }]) });
  assert.equal(page.useRewardStore.getState().beaten, 4);
});

test('the scoreboard can show a shot before it is recorded, and only once', async () => {
  const { useGameStore: store } = await visit();
  store.getState().startGame();
  store.getState().setLiveShot('goal');
  assert.equal(store.getState().liveShot, 'goal');
  assert.equal(store.getState().players[0].shots.length, 0);
  store.getState().recordShot('goal');
  assert.equal(store.getState().liveShot, null);
  assert.deepEqual(store.getState().players[0].shots, ['goal']);
  store.getState().setLiveShot('miss');
  store.getState().startGame();
  assert.equal(store.getState().liveShot, null);
});
