# Replace the basic-shape player and keeper with `player.js`

## 1. Add the files
```
src/
  characters/
    player.js      ← required (plain three.js, works with or without React Three Fiber)
    Player.jsx     ← optional, only if your scene uses @react-three/fiber
```
`player.js` imports `three` and `three/addons/utils/BufferGeometryUtils.js`, which come with the `three` package you already have. Nothing else to install.

## 2. Find the old code
Search the project for the code that builds the characters from primitives, for example:
`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`, `createPlayer`, `createGoalkeeper`, `shooter`, `keeper`, `human`.
It's usually a function that makes a `THREE.Group`, adds meshes to it, and returns it. Delete that function (or keep it as a fallback) and replace the call.

## 3a. Plain three.js scene
```js
import { createPlayer } from './characters/player.js';

// shooter
const shooter = createPlayer({ jersey: '#0055a4', shorts: '#ffffff', socks: '#0055a4', number: 10, name: 'PLAYER', hairStyle: 'quiff' });
shooter.object.position.copy(penaltySpot).add(new THREE.Vector3(0.1, 0, -0.48)); // ball sits ~0.48 in front, slightly left of the hips
shooter.object.lookAt(goalCenter.x, 0, goalCenter.z);                             // the model faces +Z
scene.add(shooter.object);

// human keeper (if you have one; the Pokémon keeper stays as it is)
const keeper = createPlayer({ jersey: '#f5c400', socks: '#f5c400', number: 1, name: 'KEEPER' });
keeper.object.position.set(goalCenter.x, 0, goalCenter.z - 0.3);
keeper.object.lookAt(penaltySpot.x, 0, penaltySpot.z);
keeper.play('keeperReady');
scene.add(keeper.object);

// in your existing animation loop
const clock = new THREE.Clock();
function tick() {
  const dt = clock.getDelta();
  shooter.update(dt);
  keeper.update(dt);
  // ...your existing ball / camera / render code
}
```

## 3b. React Three Fiber scene
```jsx
import Player from './characters/Player.jsx';

<Player config={{ jersey: '#0055a4', number: 10 }} animation={anim} onEvent={(e) => e === 'strike' && shootBall()} position={[0, 0, -0.48]} />
```
Keep `config` stable (`useMemo` or a constant) because each new object rebuilds the model.

## 4. Connect the gameplay
```js
// shot sequence
shooter.play('run');                        // move shooter.object toward the ball yourself for ~1 s
// when it reaches the ball:
shooter.play('kick', {
  onEvent: (e) => { if (e === 'strike') launchBall(aimDirection); },   // ball leaves at the right frame
  then: 'idle',                                                        // or 'celebrate' after a goal
});

// keeper reaction (keeper's own left = +X of the keeper model, i.e. the shooter's right)
function keeperReact(side) {        // side: 'left' | 'right' | 'center'
  keeper.play(side === 'left' ? 'diveLeft' : side === 'right' ? 'diveRight' : 'diveCenter');
}
// diveLeft / diveRight stay on the ground. Reset for the next shot:
keeper.play('keeperReady');
```
The dive moves the body about 1.75 units sideways (the hips move inside `keeper.object`), so your collision check can use the keeper's hand world position:
```js
const hand = new THREE.Vector3();
keeper.joints().elbowL.getWorldPosition(hand);
```

## 5. Size and look
- `height: 1` is about 1.6 units. If 1 unit = 1 m in your stadium, use `height: 1.12` (about 1.8 m).
- Hair: `short`, `quiff`, `curly`, `long`, `buzz`, `bald`, plus `beard: true`.
- `build` from 0.85 (slim) to 1.2 (stocky).
- Your scene needs at least one light (a `HemisphereLight` + `DirectionalLight` work well). Shadows: `renderer.shadowMap.enabled = true` and `castShadow` on the light.
- Change the look at runtime with `player.setConfig({ jersey: '#fff' })`.

## Prompt to paste into Codex
> Replace the procedural basic-shape shooter (and human goalkeeper if any) with `createPlayer()` from `src/characters/player.js`. Don't modify player.js. Add the shooter behind the penalty spot facing the goal so the ball is ~0.48 units in front of the hips and slightly to its right foot side. Call `update(dt)` for each player in the existing render loop. Shot sequence: play('run') while moving to the ball, then play('kick', { onEvent }) and launch the ball only when the event 'strike' fires. For a human keeper use play('keeperReady') and play('diveLeft' | 'diveRight' | 'diveCenter') based on the keeper's decision, then play('keeperReady') on reset. Scale with height: 1.12 if the scene uses meters. Remove the old mesh-building code once it works.
