# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Do not invent features if not specifically asked (e.g. do not add attack chances or special powers to a Pokemon keeper unless the user explicitly requests it).

## Commands

```bash
npm run dev       # Start Vite dev server (default port 5173)
npm run build     # tsc + Vite build (outputs to dist/)
npm run deploy    # build + Firebase Hosting deploy
npm run preview   # Preview production build locally
npm test          # Run the Node test suite in tests/
npm run photos    # Play and photograph every scene into photos/ (tools/photos/README.md)
```

Build target is Chrome 68 for LG TV webOS 5/6 compatibility — avoid modern JS/CSS that Chrome 68 doesn't support.

## Architecture

React + Three.js penalty shootout game. Zustand manages global state; Three.js scene runs imperatively via refs inside React components.

**Game flow:**
1. `HomeScreen` — player/difficulty/stadium setup, writes to Zustand store
2. `App.tsx` — switches between HomeScreen, GameBoard3D (or 2D fallback `PenaltySpot`), CareerBoard3D (Solo League) and TrainingBoard3D (Training Ground)
3. `useShotCycle` — shared by all three 3D boards: **aiming → height → timing → shooting → result → (replay)**; the boards only decide scoring, messages and which shots get a replay
4. `Penalty3D` — owns the Three.js `WebGLRenderer`, scene, camera, and animation loop; exposes imperative handles back to `GameBoard3D`
5. `usePenaltyPhysics` — per-frame physics tick: ballistic trajectory + swept-sphere collision against keeper mesh and goal frame

**Physics** (`src/utils/penaltyPhysics.ts`, `src/utils/shotSimulation.ts`): hand-rolled ballistic trajectory, no rigid-body engine. Keeper AI is deterministic: dive direction/speed is chosen at shot time based on difficulty, then animated via keyframes.

**Goalkeepers** (`src/utils/goalkeepers.ts`, `src/utils/pokemonKeepers.ts`, `src/utils/charizardKeeper.ts`): procedural humanoid meshes + imported glTF Pokémon models from `public/assets/`. Charizard has fire-breath VFX (`src/utils/charizardFire.ts`).

**Stadiums** (`src/components/stadium/`): fully procedural Three.js geometry — no external 3D assets. `stadiumLayout.ts` holds layout data; individual files (`createSanSiroBowl.ts`, etc.) build geometry. Crowd uses instanced meshes (`src/utils/models.ts`).

**Store** (`src/store/gameStore.ts`): single Zustand store — players, turn, difficulty, ball type, shoot method, game phase, selected stadium, TV render preset.

**TV optimization** (`src/utils/tvPreset.ts`, `src/utils/tvProfiler.ts`): resolution capping, reduced shadow maps, simplified materials. `tvProfiler` measures frame time and downgrades preset automatically.

**Audio** (`src/utils/audio.ts`): Web Audio API sound effects (crowd, kick, save, goal).

**Visuals** (`src/visuals/`): each effect is a small `createX()` module with an `update()`; `src/constants/looks.ts` holds the art direction of every stadium (sky, lights, fog, grass). `cameraDirector.ts` frames each phase with springs. HUD and dialogs share the tokens in `src/styles/hud.css`. Read `VISUAL_DESIGN_GUIDE.md` before changing how the game looks or moves.

**2D fallback** (`src/components/PenaltySpot.tsx`, `PitchBackground.tsx`): canvas-based fallback for devices that can't handle 3D.

## Key files

| File | Role |
|------|------|
| `src/store/gameStore.ts` | All game state |
| `src/hooks/useShotCycle.ts` | Shot phases, controls and timing for every 3D mode |
| `src/components/GameBoard3D.tsx` | Two-player match |
| `src/components/TrainingBoard3D.tsx` | Target practice; rules in `src/utils/trainingTargets.ts` |
| `src/utils/shotReplay.ts` | Records poses during a shot and plays them back |
| `src/constants/rewards.ts` | Solo League rewards: one ball, kit or celebration per rank |
| `src/store/rewardStore.ts` | Which rewards are unlocked, and the saved look of both players |
| `src/utils/streak.ts` | Goal streak rules (burning ball, bonus points) |
| `src/components/Penalty3D.tsx` | Three.js scene owner |
| `src/hooks/usePenaltyPhysics.ts` | Physics loop |
| `src/utils/shotSimulation.ts` | Trajectory + keeper AI |
| `src/utils/goalkeepers.ts` | Keeper mesh + animation |
| `src/constants/stadiums.ts` | Stadium theme definitions |
| `src/constants/gameConfig.ts` | Timing/speed tuning values |
| `src/utils/tvPreset.ts` | TV render quality presets |
| `src/constants/looks.ts` | Time of day, lights and colours per stadium |
| `src/visuals/cameraDirector.ts` | Camera moves for aiming, goals, saves and the finale |
| `src/styles/hud.css`, `src/styles/menu.css` | Shared look of HUD, dialogs, wipes and menu |

## Notes

- `MINI_GAME_KNOWLEDGE.md` in the repo root is a detailed implementation guide covering physics math, stadium construction patterns, and character reuse strategies — read it before making changes to the physics or stadium systems.
- `VISUAL_DESIGN_GUIDE.md` (Vietnamese) holds the design system, motion rules, TV performance lessons and review checklist.
- After a visual change, run `npm run photos -- <scene>` for desktop and TV and look at the `sheet-*.png` files.
- `usePenaltyGame.ts` is an older hook, effectively unused; prefer `usePenaltyPhysics`.
- TypeScript strict mode is **off** (`tsconfig.json`).
