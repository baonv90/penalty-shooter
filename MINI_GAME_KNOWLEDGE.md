# Reusable knowledge for lightweight English-learning mini games

This guide extracts implementation knowledge from `penalty-game` for use in another project. It covers gameplay physics, procedural environments, reusable character models, performance, and an adaptation path for children's English-learning games. Copy this document with the selected source files and assets; this document alone is not a game engine.

Prepared from the local source on 2026-11-23. **Existing behavior** below describes this repository; **adaptation suggestions** describe future work, not features already implemented. Numeric values are game tuning, not requirements for the next project.

## 1. Architecture and source map

The application uses React 18, TypeScript, Vite, imperative Three.js, and Zustand. It does not use React Three Fiber or a general-purpose physics engine. Framer Motion drives the separate 2D mode. Versions in `package.json` are ranges; retain the lockfile when reproducing this snapshot.

| Responsibility | Source | Knowledge to carry forward |
| --- | --- | --- |
| Screen and mode selection | `src/App.tsx` | Menu → playing → gameover; keyed match component resets local state |
| Active 3D interaction | `src/components/GameBoard3D.tsx` | Aim → timing → shooting → result; controls in refs; one result per shot |
| Scene construction and ownership | `src/components/Penalty3D.tsx` | Create renderer, camera, scene, objects, loading state, resize and cleanup |
| Runtime simulation | `src/hooks/usePenaltyPhysics.ts` | Animation clock, launch timing, collision ordering, ball motion and effects |
| Shot calculations | `src/utils/shotSimulation.ts` | Aim mapping, trajectory, keeper choice, goal test and net constraints |
| Collision and disposal | `src/utils/penaltyPhysics.ts` | Swept ball contact, posed mesh collision, resource deduplication |
| Procedural humans and crowd | `src/utils/models.ts` | Pivot-based human rig; instanced crowd and seats |
| Character interface and animation | `src/utils/goalkeepers.ts`, `src/utils/playerAnimation.ts` | Character factory, idle/dive poses, kick synchronization |
| Imported models | `src/utils/charizardAssets.ts`, `src/utils/pokemonModel.ts`, `src/utils/*Keeper.ts`, `src/utils/pokemonKeepers.ts` | Cached loading, skeleton-safe cloning, orientation and bone posing |
| Environment | `src/constants/stadiums.ts`, `src/components/stadium/`, `src/utils/pitch.ts` | Data-driven themes; separate static scenery and moving activity |
| Performance and framing | `src/utils/tvPreset.ts`, `src/utils/optimizeStaticScene.ts`, `src/utils/tvProfiler.ts`, `src/utils/gameViewport.ts` | Resolution caps, batching, diagnostics and responsive camera |
| Session protection | `src/store/gameStore.ts` | Match ID rejects stale results after exit or restart |
| Alternative lightweight rendering | `src/components/PenaltySpot.tsx`, `src/components/PitchBackground.tsx` | 2D presentation with preselected results and animated feedback |

`src/hooks/usePenaltyGame.ts` is an older, separate implementation with a `power` phase and timeout-based results; it is not the controller used by `GameBoard3D`. Likewise, `src/constants/gameConfig.ts` is not the authority for the active 3D timing loop. Read the callers before reusing a constant or hook.

## 2. Physics: use a small simulation for a small interaction

### Coordinates and shared dimensions

Three.js uses Y as up here. Positive X is right; the shot travels toward negative Z. Treat units as meter-like units consistently.

| Item | Current value | Source |
| --- | --- | --- |
| Ball radius | `0.15` | `BALL_RADIUS` in `penaltyPhysics.ts` |
| Ball starting center | `(0, 0.15, 2)` | `usePenaltyPhysics.ts` |
| Goal plane | `z = -4.04` | `GOAL` in `shotSimulation.ts` |
| Goal half-width / height / depth | `3.66 / 2.44 / 1.5` | `GOAL` |
| Goal frame tube radius | `0.08` | `Penalty3D.tsx` |
| Keeper root | `(0, 0, -3.9)` | `Penalty3D.tsx`, reset in physics loop |
| Gravity | `9.81` | `SHOT_GRAVITY` |
| Kick contact time | `0.72 seconds` after shooting starts | `KICK_CONTACT_TIME` in `playerAnimation.ts` |

Keep visual geometry and collision dimensions in one configuration when extracting this code. Some frame and starting-position values remain literal numbers in this repository; moving just the goal mesh would desynchronize the shot math.

### Input becomes a trajectory, not a predetermined 3D result

1. The aim value sweeps from 0 to 1. `getAimTargetX` currently maps it to `-3.66 … +3.66` and is shared by the arrow and shot selection.
2. The first input locks the aim. `randomizeShotQuality` starts the timing ring at scale `1.95 … 3`, with a random direction, so an immediate second input does not guarantee best timing.
3. The timing ring oscillates between scales 1 and 3. Smaller is better: green through 1.3, yellow through 1.8, otherwise red in the 3D loop.
4. The second input calls `createShot(targetX, scale)`. Timing error increases spread, height and outward mishit; it decreases forward speed. The current speed equation is `26 - 12 × clamp((scale - 1) / 2, 0, 1)`, giving 26 through 14 units/second across scales 1–3.
5. A keeper target is chosen once. The ball launches only when the kick reaches contact time. Collision and goal crossing determine the outcome.

The aim sweep uses a base increment of `0.018` per nominal 60 Hz frame. Ring increments are `0.035 / 0.05 / 0.075` for easy/medium/hard, multiplied by elapsed-frame scale. These are reflex-game settings; remove or slow them if they compete with language comprehension.

### Ballistic launch and integration

The shot targets a point on the goal plane. With start `(0, r, z0)`, forward speed `s`, gravity `g`, and target `(tx, ty, zg)`:

```text
T  = (z0 - zg) / s
vx = tx / T
vy = (ty - r + 0.5 * g * T²) / T
vz = -s
```

`launchShot` implements this for the current start point. This is enough for a readable arc without a rigid-body engine. For a new start X, use `(tx - startX) / T` instead of `tx / T`.

Each rendered frame advances the ball in steps no larger than `1/120` second:

```text
nextPosition = position + velocity * dt
nextPosition.y -= 0.5 * gravity * dt²
velocity.y -= gravity * dt
```

The runtime caps gameplay frame delta at `0.1` seconds, pauses updates while the document is hidden, and resets its frame clock on visibility changes. This avoids huge jumps after a tab switch. The step loop consumes each frame's capped delta; it is bounded substepping, not a persistent fixed-timestep accumulator. On very slow frames the simulation intentionally loses elapsed time. Entrance/scenery updates can use uncapped elapsed time separately.

Ground contact clamps the center to the ball radius, retains 45% of vertical speed upward, and multiplies X/Z speeds by `0.96`. Ball rotation is visual, derived from velocity/radius; spin does not affect trajectory. There is no aerodynamic drag, Magnus effect, or full rigid-body solver.

### Collision and resolution order

`createKeeperCollision(root)` tests a swept sphere from the old to the next ball position against mesh triangles. Sweeping prevents fast balls from skipping thin limbs between frames. A single whole-character bounding box would incorrectly count empty spaces between arms and legs as saves.

The helper caches local triangle bounding trees per geometry using a `WeakMap`. Before testing, it updates world transforms; for skinned meshes it computes posed vertex positions and refits the tree. World bounds reject distant meshes, local bounds reject tree branches, then triangle/edge proximity handles narrow contact.

The runtime prepares colliders once per rendered frame and uses seven binary-search iterations to approximate the first contact fraction. It compares keeper and frame contact fractions, so the earlier contact wins. **Limit:** the ball sweeps against the keeper pose sampled for that frame; this is not a continuous sweep of both moving bodies. Skinned vertex updates are also expensive compared with simple proxy colliders.

The whole ball must cross the scoring plane at `GOAL.z - BALL_RADIUS`. Contact tests stop at that crossing; only then does `isInsideGoal` test the ball radius against the width, height and ground. Aiming exactly at a post center is therefore not a safe goal. A frame hit may rebound into the goal; a frame contact alone does not immediately end the shot.

Responses are deliberately simple:

- Keeper contact: reverse Z toward the player, reduce momentum, add a small sideways deflection and upward bounce; resolve `save`.
- Post/crossbar contact: reflect velocity around the nearest frame-axis contact normal, retain 65% speed, and apply a short contact cooldown.
- Goal: resolve once, reduce velocity, then constrain the ball inside the net using analytic side, roof and back boundaries.
- Unresolved flight: resolve a miss/frame outcome after the timeout or return-toward-player condition.

`constrainScoredBall` handles net rebound separately from the decorative rope geometry. `createGoalNet` renders a single `LineSegments` grid and changes its Z positions briefly for a bulge; it is not a cloth simulation.

There are two result guards: the physics loop's `resolved` flag and the controller's `shotResolved` ref. Results stay visible for 1.7 seconds, or 2.8 seconds for a destroyed ball. Timers are cleared on unmount; `recordShot(result, matchId)` rejects stale callbacks from another match.

### Keeper behavior and special effects

`chooseKeeperDive` guesses or imperfectly reads the shot, clamps the target to ±1.6 units (±3.2 for the human keeper, whose target is where the hands go), and commits once. Difficulty affects read probability, reading error and reaction delay; a character speed multiplier shortens reaction and dive duration. Psyduck stays still half the time and otherwise dives the wrong way.

The human dive is built per shot by `player.dive({ x, y, stretch })` in `src/characters/player.js`, so the hands reach the chosen side at the ball's height. `humanDiveStart` times it: the keeper leaves slightly before the kick, less the difficulty's reaction delay, and waits longer for slow shots. `HUMAN_DIVE_LEAD` and `HUMAN_DIVE_STRETCH` in `shotSimulation.ts` are the balance controls. `humanDiveY` keeps a full-stretch dive below the top corner, so high shots beat the keeper but go over when mistimed; low shots are safer but easier to save.

Special keepers can choose an attack instead of a dive. Fire/electric/psychic attacks hide the ball and resolve `burn`; wind/water attacks deflect it and resolve `save`. These attacks use scripted timing before goal crossing, not a simulated beam collision. The historical action name `fire` also covers non-fire attacks. These are optional spectacle and should not be dependencies of an extracted basic ball game.

**Adaptation suggestion:** for catching letters, throwing objects into vocabulary baskets, or selecting word targets, use a sphere against a small set of circles/boxes/capsules. Keep swept contact if objects move fast. Use the triangle-tree code only when precise visible limb contact matters. For answer selection, a planned arc with no collision simulation may be sufficient.

## 3. Stadiums and small environments

### Existing construction pattern

The stadiums are built mostly from code, not imported stadium models:

- `constants/stadiums.ts` supplies theme ID, names, sky and seat colors for Arena, San Siro, Stamford Bridge and Home ground.
- `stadiumLayout.ts` supplies tiers, rows, rises and roof dimensions. `getStadiumRows` drives consistent crowd/seat placement.
- `pitch.ts` owns grass and markings. The main field is 32 units wide and spans Z `-4.04 … 40`; Home ground is an 18-unit-wide court spanning Z `-4.04 … 10`, with its own apron.
- `createOptimizedStadium` in `models.ts` builds the crowd and some stand geometry. Its crowd root is translated to Z `-10`; its local row coordinates are not global field coordinates.
- `createStadiumSurroundings` builds static architecture, roofs, roads and landscape; landmark stadiums delegate to dedicated bowl/roof builders. Home ground delegates to its own residence/garden builders and has no crowd.
- `createStadiumActivity` owns moving people/traffic/railway separately from static architecture. `StadiumBackdrop`, the match, and miniatures reuse environment builders.

The crowd uses `InstancedMesh` bodies, heads, accessories and flags. Body/head movement uses per-instance phase attributes plus shared time/celebration shader uniforms. Flags alone need repeated matrix uploads. Seats, terraces and many architectural blocks share geometries/materials and use instancing.

Static surroundings call `updateMatrix()` before disabling `matrixAutoUpdate`. `optimizeStaticScene` further batches compatible opaque meshes by material and 35-unit spatial cells, and combines compatible instances. It skips skinned, transparent and other unsuitable mesh cases. Apply it only to an entirely static subtree: it freezes matrices throughout the supplied root.

### A lightweight environment recipe

For a learning mini game, preserve the builder pattern while reducing the scene to a ground surface, a small backdrop, answer targets, and one character. The existing Home ground demonstrates the compact-court layout, but its villas, foliage, neighborhood and traffic still add substantial detail; copying that entire scene is not a minimal option.

1. Define the play area and camera first; keep props outside target and character silhouettes.
2. Build one shared box, sphere or cylinder geometry per repeated prop family, with a few reused materials.
3. Instance repeated objects such as trees, seats or vocabulary tokens; keep only interactive objects individually addressable when necessary.
4. Separate `environment` from `actors` and `effects`. Freeze/batch the environment; update actors each frame; animate effects only while active.
5. Add one recognizable detail for the theme, such as a classroom board, garden tree, or basket. A full landmark stadium is unnecessary for the learning mechanic.

Avoid coplanar overlays: this repository deliberately separates markings from grass and removes overlapping edge surfaces in the garden court. Thin duplicate surfaces can flicker even when frame rate is healthy. Geometry placement is the first fix to investigate.

The game camera is near `(0, 3.5, 9)`, looking toward `(0, 1.2, -4)`. `gameViewport.ts` expands vertical FOV on narrow screens to preserve horizontal play space; a `ResizeObserver` updates aspect, projection and renderer size. Recalculate framing for the new game's targets and any prompt overlay instead of copying a football-specific FOV blindly.

## 4. Characters: reuse a model and adapt its behavior

### Procedural human: simplest self-contained starting point

`createHumanoid` uses cylinders and low-resolution spheres with explicit groups at shoulders, elbows, hips and knees. It returns named handles (`armL`, `elbowL`, `legR`, `kneeR`, `headGroup`, etc.). It is a pivot hierarchy, not a skinned animation rig, and needs no downloaded human model.

Build once and change shirt color, skin/hair materials, jersey text or proportions to create variants. `playerAnimation.ts` sets poses from elapsed time for approach, backswing, contact and follow-through; `animateGoalkeeper` handles idle and dive poses. Set absolute poses or start from stored rest poses each frame to prevent rotation drift.

Reusable animation techniques include `smoothstep` for transitions, sine waves for idle breathing/bobbing, exponential damping `1 - exp(-rate * delta)` for frame-rate-aware blends, and a shared contact-time constant to synchronize the visible action with object launch and sound.

For a learning character, reuse the rig for pointing, waving, nodding or collecting objects. Existing kick/dive animations are football-specific; a new gesture still needs its own pose design.

### Imported GLB pipeline

The special keepers demonstrate how to adapt an existing model instead of rebuilding its mesh:

1. `preloadCharizardAssets(selectedTypes)` maps selected characters to local GLBs under `public/assets/`; it loads only the required kinds and shared effects.
2. `GLTFLoader` uses the local Draco decoder at `/assets/draco/` and Three.js's Meshopt decoder. Retain required decoder files when moving compressed models.
3. A `pending` map deduplicates concurrent loads; a `templates` map keeps loaded scenes. A failed load clears its pending entry so it can be retried.
4. `cloneCharizardAsset` uses `SkeletonUtils.clone`, then clones geometry, materials and textures so disposing a live keeper does not invalidate the cached template. Texture cloning is deduplicated within each instance. This isolation has a memory cost.
5. `standPokemon` aligns an up direction from named bones to world Y, rotates the forward direction toward positive Z, calculates bounds, scales to a chosen height, and centers/grounds the model. Charizard has additional custom alignment/material handling.
6. Character builders find model-specific bones, save rest quaternions, and apply procedural poses. `pokemonKeepers.ts` also contains joint-pointing and a two-link arm solution. These bone names are asset-specific contracts, not portable rig names.
7. `createGoalkeeper` returns a common `GKData` interface: group, scale, speed, optional limb references, and optional character animation/effect hooks. The game can replace the keeper without rebuilding the field or renderer.

These builders primarily pose bones procedurally; the runtime does not depend on playing imported animation clips through `AnimationMixer`.

**Model reuse checklist for the next project:**

- Start with an existing model whose provenance and usage terms are recorded. Preserve its credits alongside the file.
- Inspect mesh count, materials, textures, bones, orientation and animation clips before integrating it. Download size alone does not measure runtime cost.
- Validate required bones and report a useful loading error. Existing adapters use non-null assertions on bone lookups; another model cannot safely be substituted without inspection.
- Normalize orientation, feet position and height once. Keep the asset under a wrapper group for gameplay movement; keep local bone posing inside the model.
- Prefer recoloring, resizing and a few gestures to creating a separate model for every word or reward.
- Choose one ownership policy: independently disposable clones as here, or shared immutable resources disposed only by an asset manager. Mixing shared resources with per-character disposal breaks other instances.
- The existing clone helper disables frustum culling on imported meshes. Reassess this for a many-character scene and establish reliable animated bounds before enabling culling.

The local Mewtwo GLB is about 7.2 MiB on disk, while the other character GLBs are roughly 52–172 KiB. Do not preload the whole roster for a small game. Keep a procedural or simple image fallback available in the new project; the current 3D scene shows a loading/error state rather than automatically substituting a human after a model failure.

`public/assets/CREDITS.md` records model sources and explicitly says Pokémon model publication licensing remains unverified. It separately records the Campfire attribution and decoder notices. Treat those assets as technical examples with unresolved reuse terms; use an original or appropriately licensed mascot for the new project. This guide does not independently verify upstream licenses.

## 5. Performance and lifecycle knowledge worth retaining

- Keep frame-by-frame positions and controls in refs/Three.js objects. Use React state for phase, prompt, score, loading and settings; avoid a React render for every ball or ring movement.
- Keep one active renderer/scene for a game session. Change the keeper or material in place rather than rebuilding the stadium each turn.
- Preload selected assets and call `renderer.compileAsync(scene, camera)` before revealing play. This repository also warms selected keeper/effect shaders; loading the entire selection has a startup/memory cost.
- TV mode caps the drawing buffer inside 1280×720, uses pixel ratio 1, disables antialiasing and targets 30 FPS. Standard mode caps pixel ratio at 1.5. These are useful low-end rendering patterns, not measured guarantees for children's devices.
- The gameplay loop updates the crowd at 15 Hz in TV mode and 30 Hz otherwise. Less important background work need not run at the gameplay frame rate.
- Shadow flags are configured on objects/lights, but the inspected scene does not explicitly enable `renderer.shadowMap.enabled`. Do not infer that setting `castShadow` alone produces shadows. Start with simple lighting and add measured-cost shadows only if needed.
- Keep resize, hidden-tab handling and audio suspension. `StadiumBackdrop` also handles reduced-motion preference; equivalent gameplay support would need to be added for the new game.
- On exit, cancel animation frames/timers, disconnect observers, remove event listeners, stop audio/microphone tracks, dispose GPU resources and remove the canvas. `disposeScene` deduplicates geometries/materials/textures within a traversal; it does not replace an ownership policy for cross-scene caches.
- Measure on the intended phone/tablet/classroom hardware. `tvProfiler.ts` and `reviews/TV-PERFORMANCE.md` explain frame timing, draw calls, geometry and freeze-scenery diagnostics. A rendering preset alone does not establish a performance budget.

The referenced ball image `/assets/ball2.jpg` is absent from the inspected `public` tree. Supply a verified texture or use a plain-color/procedural ball when extracting the scene; copying the TypeScript alone leaves this dependency unresolved.

## 6. Adapting the interaction to English learning

The repository implements a football game, not a vocabulary curriculum, answer validator, pronunciation scorer or learning-progress system. The following is a proposed adaptation.

Use a short loop: **prompt → response → learning feedback → reward animation → next prompt**. For example, play “Find the apple,” show three picture/word targets, accept a selection, explain/replay the correct word, then let a mascot throw a ball into the selected basket. Correctness should come from the learning response; the reward animation should not randomly turn a correct answer into a failure.

| Mini game | Reuse from this project | Simplify |
| --- | --- | --- |
| Kick to the matching word/picture | Ball arc, target mapping, goal feedback | Replace keeper/timing ring with clearly separated answer zones |
| Catch the named object | Character rig, falling-object movement, swept contact if needed | Use sphere/box colliders; omit stadium |
| Sort colors, animals or classroom items | Instanced props, themed ground, character gestures | Use drag/select input and planned reward motion |
| Listen and choose left/right/center | Shared aim mapping, responsive framing, input guards | Use discrete answer positions and no reflex deadline |

Keep motor skill and language difficulty separate. Start with untimed selection, a replay-prompt button, short instructions and a small number of choices. Introduce timing or opponents only when they support the intended lesson. Keep important words and controls in accessible HTML over the canvas; result text in the existing 3D controller already uses a polite live status region. Pair color feedback with text/icons and retain keyboard/touch alternatives.

**Voice limitation:** `PenaltySpot.tsx` uses microphone frequency-bin amplitude and a threshold of 30 to trigger a shot. It detects loudness, not words or pronunciation. `GameBoard3D` currently handles click, Space and Enter; the voice setting is not wired into its interaction. Having `react-speech-recognition` installed does not provide an implemented language assessment pipeline. Add speech separately if required, with explicit listening state and a non-microphone path; do not grade a child's English from volume.

Track a learning response independently of the existing football scoreboard, for example:

```ts
// Proposed learning data, not an interface currently implemented here.
type LearningResponse = {
  promptId: string;
  selectedAnswerId: string;
  correct: boolean;
  attempt: number;
};
```

The current scoreboard compresses save/burn to `miss` and crossbar to `post`; it cannot represent vocabulary attempts. Preserve the session-ID guard pattern so a delayed reward cannot advance a lesson after the child has exited or restarted.

## 7. Extraction plan for the next project

Start with one scene and one learning mechanic. Use the current 2D approach if depth is unnecessary; it is an actual alternative implementation, but its random football result logic should be replaced with answer validation.

For a small 3D game:

1. Create a scene owner with one camera, renderer, resize handler, animation loop and cleanup. Use `Penalty3D` as a lifecycle reference rather than copying its full stadium setup.
2. Extract the trajectory math needed from `shotSimulation.ts`; replace imports of football store types with the new game's small local types.
3. Extract `createHumanoid` and only the gesture needed, or adapt one existing licensed GLB through the cached loader/clone/normalize pattern.
4. Build a small ground and target set. Separate static background, actors and temporary feedback effects.
5. Add a prompt controller whose answer evaluation is independent of physics and animation. Emit one response and one reward completion per attempt.
6. Add analytic collision helpers only if contact is part of the mechanic. Bring the triangle collision implementation later if visual accuracy requires it.
7. Check a full round, retry, resize, exit/restart, hidden-tab resume, asset-load failure and repeated scene disposal on the target device.

Copy source dependencies deliberately: `models.ts` currently combines humans and crowd and imports jersey, texture/theme and stadium helpers. A full-file copy pulls those dependencies too; extracting the human builder with its jersey helpers is smaller. `usePenaltyPhysics` imports football-specific audio, keepers, effects and profiling, so it is a reference implementation rather than a standalone reusable hook.

For imported characters, move only selected GLBs, necessary decoder files and credits; preserve or update root-relative `/assets/` paths for the new host. No new 3D framework or rigid-body library is needed to reproduce this project's basic trajectory and procedural-rig approach.

## 8. Verification and known limits of this snapshot

During preparation, the command below passed all six collision/disposal tests and one keeper-reading test, and failed three shot-simulation tests:

```sh
node --test tests/shotSimulation.test.mjs tests/penaltyPhysics.test.mjs
```

The failures were a speed expectation (`createShot(0, 1.8).speed < 20`, while the current equation yields 21.2), a poor-edge-shot outward-drift expectation, and an aiming endpoint expectation of ±4.2 versus the current implementation's ±3.66. Preserve the current code values as observations, not as fully validated tuning. Review intended behavior before porting or updating the assertions.

Other useful existing checks are in `tests/stadium.test.mjs`, `tests/stadiumEnvironments.test.mjs`, `tests/homeGround.test.mjs`, `tests/gameNavigation.test.mjs`, and `tests/charizard.test.mjs`; they were inspected for coverage but not run for this documentation task. No browser/device benchmark, full build, upstream license verification or learning-outcome validation was performed. No gameplay code was changed.

For the new project, prioritize checks that answers are evaluated correctly, one attempt cannot resolve twice, a stale callback cannot advance a new lesson, fast objects cannot pass through targets, model disposal cannot invalidate another instance, and the prompt/targets remain visible on narrow screens.
