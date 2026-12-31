import { useCallback, useRef } from "react";
import type { Penalty3DProps } from "../components/Penalty3D";
import {
  createGoalkeeper,
  animateGoalkeeper,
  type GKData,
} from "../utils/goalkeepers";
import {
  BALL_RADIUS,
  createKeeperCollision,
  disposeScene,
} from "../utils/penaltyPhysics";
import * as THREE from "three";
import { getHexColor } from "../utils/textures";
import {
  animateFinale, animateKicker,
  KICK_CONTACT_TIME,
  type KickerCharacter,
} from "../utils/playerAnimation";
import {
  GOAL,
  KEEPER_DIVE_REACH,
  HUMAN_DIVE_STRETCH,
  humanDiveStart,
  humanDiveY,
  SHOT_GRAVITY,
  launchShot,
  keeperReaction,
  isInsideGoal,
  constrainScoredBall,
  getAimTargetX,
  getAimTargetY,
} from "../utils/shotSimulation";
import { playCheer, playChime, playGroan, playKick } from "../utils/audio";
import { StadiumData } from "../utils/models";
import {
  chooseCharizardAction,
  type CharizardAction,
} from "../utils/charizardKeeper";
import { createCharizardFire } from "../utils/charizardFire";
import { createKeeperPushEffects } from "../utils/keeperPushEffects";
import { playFireBreath } from "../utils/audio";
import { getKit } from "../constants/rewards";
import { createTVProfiler } from "../utils/tvProfiler";
import { createShotReplay } from "../utils/shotReplay";
import { findHitTarget, type TrainingTarget } from "../utils/trainingTargets";
import type { ShotDetail } from "../utils/shotResult";
import type { ShotOutcome } from "../utils/penaltyPhysics";
import type { createAimGuide } from "../visuals/aimGuide";
import type { createBallTrail } from "../visuals/ballTrail";
import type { createCameraDirector } from "../visuals/cameraDirector";
import type { createGoalNet } from "../visuals/goalNet";
import type { createConfetti, createTurfBurst } from "../visuals/particles";

const REPLAY_SPEED = 0.35;
/** Replays run from just before the strike until shortly after the ball is stopped or in the net. */
const REPLAY_LEAD = 0.18;
const REPLAY_TAIL = 0.55;

export interface PhysicsElements {
  tvMode?: boolean;
  diagnostics?: {
    output: HTMLElement;
    freezeScenery: () => boolean;
    onReady: (profiler: ReturnType<typeof createTVProfiler>) => void;
  };
  onReady?: () => void;
  onError?: (error: unknown) => void;
  updateContactShadows?: (keeper: GKData) => void;
  updateAmbience?: (
    time: number,
    entering: boolean,
    celebrating: boolean,
    excited: boolean,
  ) => void;
  updateSurroundings?: (delta: number, active: boolean) => void;
  updateEntrance?: (delta: number) => boolean;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  ballGroup: THREE.Group;
  pGroup: THREE.Group;
  gkGroup: THREE.Group;
  goalFrame: THREE.Group;
  aimGuide: ReturnType<typeof createAimGuide>;
  goalNet: ReturnType<typeof createGoalNet>;
  confetti: ReturnType<typeof createConfetti>;
  turfBurst: ReturnType<typeof createTurfBurst>;
  ballTrail: ReturnType<typeof createBallTrail>;
  director: ReturnType<typeof createCameraDirector>;
  /** Boards, lamps and drifting petals; `excitement` runs from 0 to 1. */
  updateVenue?: (delta: number, excitement: number, celebrating: boolean) => void;
  kicker: KickerCharacter;
  gkData: GKData;
  fan?: import("../utils/humanPlayer").HumanPlayer;
  updateBallFire?: (delta: number, active: boolean) => void;
  updateTargets?: (delta: number, targets: TrainingTarget[], hitId?: number) => void;
  stadiumData: StadiumData;
}

export function usePenaltyPhysics(
  propsRef: React.MutableRefObject<Penalty3DProps>,
) {
  const stateRef = useRef({
    hasBounced: false,
    ballStartKick: false,
    reboundVel: new THREE.Vector3(),
    currentJerseyHex: 0,
    currentName: "",
  });

  const startAnimation = useCallback(
    (elements: PhysicsElements) => {
      let animId: number;
      let stopped = false;
      let previousFrame: number | undefined;
      let lastRendered: number | undefined;
      let sceneTime = 0;
      const profiler = elements.diagnostics
        ? createTVProfiler(elements.renderer, elements.diagnostics.output)
        : undefined;
      if (profiler) elements.diagnostics?.onReady(profiler);
      const resetFrameClock = () => {
        previousFrame = lastRendered = undefined;
        profiler?.resetClock();
      };
      document.addEventListener("visibilitychange", resetFrameClock);
      const state = stateRef.current;

      // Khởi tạo màu áo gốc
      const kickerName = () =>
        propsRef.current.players[propsRef.current.turn ?? 0]?.name ?? "PLAYER";
      state.currentJerseyHex = getHexColor(propsRef.current.jerseyColor);
      state.currentName = kickerName();

      let fanState: "idle" | "celebrate" = "idle";

      // --- KHAI BÁO CÁC BIẾN VA CHẠM VẬT LÝ ---
      const noCollision = Object.assign(() => false, { prepare() {} });
      const keeperCollision = () =>
        propsRef.current.keeperless ? noCollision : createKeeperCollision(elements.gkGroup);
      let collidesWithKeeper: ReturnType<typeof createKeeperCollision> = keeperCollision();
      const contactPoint = new THREE.Vector3();
      const frameCollision = createKeeperCollision(elements.goalFrame);
      let shotElapsed = 0;
      let flightElapsed = 0;
      let hitFrame: "post" | "crossbar" | null = null;
      let postCooldown = 0;
      const divePose = { elapsed: 0, duration: 0.4, targetY: 1, targetX: 0 };
      const findContact = (
        start: THREE.Vector3,
        end: THREE.Vector3,
        collide: typeof frameCollision,
      ) => {
        if (!collide(start, end, BALL_RADIUS, true)) return Infinity;
        let low = 0;
        let high = 1;
        for (let i = 0; i < 7; i++) {
          const middle = (low + high) / 2;
          contactPoint.lerpVectors(start, end, middle);
          if (collide(start, contactPoint, BALL_RADIUS, true)) high = middle;
          else low = middle;
        }
        return high;
      };
      const nextPosition = new THREE.Vector3();
      const direction = new THREE.Vector3();
      let keeperType = propsRef.current.gkType;
      let lastCrowdUpdate = -Infinity;
      let resolved = false;
      let resolvedAt = 0;
      let saved = false;
      let hitTargetId: number | undefined;
      const replay = createShotReplay();
      let recording = false;
      let replayTime: number | null = null;
      let replayEnded = false;
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      let goalScored = false;
      let outcomeShown: ShotOutcome | undefined;
      /** Shot time at which the ball reached the net. */
      let netHitAt: number | undefined;
      const netDirection = new THREE.Vector3();
      let excitement = 0;
      let charizardAction: CharizardAction | null = null;
      let ballBurned = false;
      const fire = propsRef.current.players.some((player) =>
        ["charizard", "pikachu", "mewtwo", "gengar"].includes(player.gkType),
      )
        ? createCharizardFire()
        : undefined;
      if (fire) elements.scene.add(fire.group, fire.light);
      const pushEffects = propsRef.current.players.some(
        (player) => player.gkType === "pidgey" || player.gkType === "gyarados",
      )
        ? createKeeperPushEffects()
        : undefined;
      if (pushEffects) elements.scene.add(pushEffects.group);
      const resolve = (
        outcome: import("../utils/penaltyPhysics").ShotOutcome,
        detail: ShotDetail = {},
      ) => {
        if (resolved) return;
        resolved = true;
        resolvedAt = shotElapsed;
        saved = outcome === "save" || outcome === "burn";
        goalScored = outcome === "goal";
        outcomeShown = outcome;
        if (goalScored && !propsRef.current.targets) elements.confetti.fire(getHexColor(propsRef.current.jerseyColor));
        propsRef.current.onShotResolved?.(outcome, detail);
      };

      const phaseIsGoal = () =>
        propsRef.current.phase === "result" && goalScored;
      const celebration = () =>
        propsRef.current.players[propsRef.current.turn ?? 0]?.celebration ?? "jump";
      /** How loud each end of the ground is, from 0 to 1: the scorer's fans, or the keeper's after a save. */
      const crowdJoy = (): [number, number] => {
        const { phase, turn = 0, onFire, finale } = propsRef.current;
        const shooter = phaseIsGoal() || finale === "win" ? 1 : onFire && phase !== "result" ? 0.45 : 0;
        const other = phase === "result" && saved ? 0.85 : 0;
        return turn === 0 ? [shooter, other] : [other, shooter];
      };
      const animate = (timestamp: number) => {
        if (stopped) return;
        animId = requestAnimationFrame(animate);
        if (document.hidden) {
          previousFrame = lastRendered = undefined;
          profiler?.resetClock();
          return;
        }
        const interval = elements.tvMode ? 1000 / 30 : 0;
        if (
          previousFrame !== undefined &&
          timestamp - previousFrame < interval - 0.5
        )
          return;
        previousFrame =
          previousFrame === undefined || !interval
            ? timestamp
            : previousFrame +
              Math.max(
                1,
                Math.floor((timestamp - previousFrame + 0.5) / interval),
              ) *
                interval;
        profiler?.begin(timestamp);
        const elapsed =
          lastRendered === undefined ? 0 : (timestamp - lastRendered) / 1000;
        lastRendered = timestamp;
        const delta = Math.min(elapsed, 0.1);
        sceneTime += delta;
        const time = sceneTime;
        const frozen = elements.diagnostics?.freezeScenery() ?? false;
        const entering =
          elements.updateEntrance?.(frozen ? 0 : elapsed) ?? false;
        elements.updateSurroundings?.(frozen ? 0 : elapsed, entering);
        elements.updateAmbience?.(time, entering, phaseIsGoal(), propsRef.current.onFire ?? false);

        // Replace only the keeper; preserve the renderer, pitch, stadium and textures.
        if (propsRef.current.gkType !== keeperType) {
          keeperType = propsRef.current.gkType;
          elements.gkGroup.remove(elements.gkData.group);
          disposeScene(elements.gkData.group);
          elements.gkData = createGoalkeeper(keeperType);
          if (
            propsRef.current.destroyChanceOverride !== undefined &&
            elements.gkData.pokemon
          ) {
            elements.gkData.pokemon.destroyChance =
              propsRef.current.destroyChanceOverride;
          }
          elements.gkData.group.scale.setScalar(elements.gkData.scale);
          elements.gkGroup.position.set(0, 0, -3.9);
          elements.gkGroup.add(elements.gkData.group);
          collidesWithKeeper = keeperCollision();
        }
        const { phase, ballTarget, gkTargetX, jerseyColor, finale } = propsRef.current;
        const {
          scene,
          camera,
          renderer,
          ballGroup,
          pGroup,
          gkGroup,
          kicker,
          gkData,
        } = elements;

        const aimValue =
          propsRef.current.controlsRef?.current.aimValue ??
          propsRef.current.aimValue;
        const scaleValue =
          propsRef.current.controlsRef?.current.scaleValue ??
          propsRef.current.scaleValue;

        // Xử lý áo thay đổi màu
        const targetHex = getHexColor(jerseyColor);
        const targetName = kickerName();
        if (
          state.currentJerseyHex !== targetHex ||
          state.currentName !== targetName
        ) {
          state.currentJerseyHex = targetHex;
          state.currentName = targetName;
          kicker.setKit(getKit(jerseyColor ?? "", targetHex), targetName);
        }

        if (phase === "replay") {
          if (replayTime === null) {
            replayTime = Math.max(replay.start, KICK_CONTACT_TIME - REPLAY_LEAD);
            replayEnded = false;
            elements.confetti.clear();
            elements.ballTrail.clear();
            // Put the flames out, so that they start again on the ball instead of where the shot ended.
            elements.updateBallFire?.(0, false);
            elements.aimGuide.group.visible = false;
          }
          const last = Math.min(replay.end, resolvedAt + REPLAY_TAIL);
          const progress = THREE.MathUtils.clamp(
            (replayTime - replay.start) / Math.max(0.01, last - replay.start),
            0,
            1,
          );
          // Behind the net, drifting across from the side the ball is heading for.
          const side = Math.sign(ballTarget[0]) || 1;
          const drift = reducedMotion ? 0.5 : THREE.MathUtils.smootherstep(progress, 0, 1);
          // Pokémon are far wider than a person, so the camera stands back for them.
          const back = gkData.pokemon ? 1 : 0;
          camera.position.set(side * (2.7 + back * 0.9 - drift * 2.1), 1.55 + back * 0.6 + drift * 0.35, GOAL.z - GOAL.depth - 1.75);
          camera.fov = elements.director.baseFov() * (1.12 + back * 0.16 - drift * 0.1);
          camera.updateProjectionMatrix();
          const frame = replay.apply(replayTime);
          if (frame) ballGroup.visible = frame.ballVisible;
          // Pan with the ball once it is struck, so that it never leaves the picture.
          const follow = THREE.MathUtils.smoothstep(replayTime, KICK_CONTACT_TIME, KICK_CONTACT_TIME + 0.3) * 0.6;
          camera.lookAt(
            THREE.MathUtils.lerp(ballTarget[0] * (0.25 + drift * 0.4), THREE.MathUtils.clamp(ballGroup.position.x, -4, 4), follow),
            THREE.MathUtils.lerp(1.15, THREE.MathUtils.clamp(ballGroup.position.y, 0.4, 2.6), follow),
            GOAL.z + 1.4,
          );
          elements.goalNet.setAge(netHitAt === undefined ? -1 : replayTime - netHitAt);
          elements.turfBurst.setAge(replayTime - KICK_CONTACT_TIME);
          elements.ballTrail.update(delta * REPLAY_SPEED, ballGroup, camera, replayTime > KICK_CONTACT_TIME && !propsRef.current.onFire);
          elements.updateVenue?.(delta, 1, goalScored);
          elements.updateContactShadows?.(gkData);
          elements.updateBallFire?.(delta * REPLAY_SPEED, propsRef.current.onFire ?? false);
          profiler?.beforeRender();
          renderer.render(scene, camera);
          profiler?.end("replay");
          replayTime += delta * REPLAY_SPEED;
          if (replayTime >= last && !replayEnded) {
            replayEnded = true;
            propsRef.current.onReplayEnd?.();
          }
          return;
        }
        if (replayTime !== null) {
          replayTime = null;
          elements.aimGuide.group.visible = true;
        }

        const shooting = phase === "shooting" || phase === "result";
        const wasKicked = state.ballStartKick;
        if (shooting) {
          if (
            gkData.pokemon &&
            !gkData.pokemon.passive &&
            !charizardAction
          ) {
            charizardAction =
              gkData.pokemon.destroyChance === undefined
                ? chooseCharizardAction()
                : Math.random() < gkData.pokemon.destroyChance
                  ? "fire"
                  : "fly";
          }
          shotElapsed += delta;
          animateKicker(kicker, pGroup, shotElapsed, ballTarget[0], delta, {
            celebration: phaseIsGoal() ? celebration() : null,
            dejected: resolved && !goalScored && !propsRef.current.targets,
          });
          if (!state.ballStartKick && shotElapsed >= KICK_CONTACT_TIME) {
            state.ballStartKick = true;
            launchShot(
              state.reboundVel,
              ballTarget,
              propsRef.current.shotSpeed ?? 19,
            );
            playKick();
            if (charizardAction === "fire" && !gkData.pokemon?.attack)
              playFireBreath();
          }
        } else {
          shotElapsed = 0;
          flightElapsed = 0;
          hitFrame = null;
          postCooldown = 0;
          state.ballStartKick = false;
          state.hasBounced = false;
          if (outcomeShown) {
            // A new shot opens on a clean frame.
            // Practice carries straight on; matches cut behind the wipe.
            if (!propsRef.current.targets) elements.director.cut();
            elements.confetti.clear();
            elements.ballTrail.clear();
            outcomeShown = undefined;
          }
          netHitAt = undefined;
          resolved = false;
          saved = false;
          recording = false;
          hitTargetId = undefined;
          goalScored = false;
          charizardAction = null;
          ballBurned = false;
          fire?.reset();
          pushEffects?.reset();
          ballGroup.visible = true;
          ballGroup.position.set(0, BALL_RADIUS, 2);
          ballGroup.rotation.set(0, 0, 0);
          state.reboundVel.set(0, 0, 0);
          if (finale) animateFinale(kicker, pGroup, finale === "win" ? celebration() : null, delta);
          else animateKicker(kicker, pGroup, -1, 0, delta);
          gkGroup.position.set(0, 0, -3.9);
          gkGroup.rotation.x = 0;
        }

        // A committed, delayed push-off: the keeper cannot follow subsequent ball movement.
        const reaction = keeperReaction(
          propsRef.current.difficulty ?? "medium",
          gkData.speedMultiplier,
        );
        const diveElapsed = shotElapsed - KICK_CONTACT_TIME - reaction;
        const diveX = THREE.MathUtils.clamp(
          gkTargetX ?? 0,
          -KEEPER_DIVE_REACH,
          KEEPER_DIVE_REACH,
        );
        const diveY = THREE.MathUtils.clamp(ballTarget[1], 0.15, 1.9);
        if (gkData.pokemon) {
          divePose.duration = 0.4 / Math.sqrt(gkData.speedMultiplier);
          const progress = THREE.MathUtils.clamp(
            diveElapsed / divePose.duration,
            0,
            1,
          );
          const moves = charizardAction === "fly" || gkData.pokemon.passive;
          gkGroup.position.x =
            moves
              ? diveX * THREE.MathUtils.smoothstep(progress, 0, 1)
              : 0;
          gkData.pokemon.animate(
            time,
            shooting
              ? charizardAction === "fire"
                ? shotElapsed - KICK_CONTACT_TIME + 0.1
                : diveElapsed
              : -1,
            divePose.duration,
            diveY,
            moves ? diveX : ballTarget[0],
            charizardAction,
          );
          // Hop for joy once the save is made.
          const sinceSave = saved ? shotElapsed - resolvedAt - 0.9 : -1;
          // Beaten: the head and shoulders drop.
          const sinceGoal = goalScored ? shotElapsed - resolvedAt - 0.35 : -1;
          gkGroup.rotation.x = THREE.MathUtils.smoothstep(sinceGoal, 0, 0.45) * 0.3;
          gkGroup.position.y = sinceSave > 0 ? Math.abs(Math.sin(sinceSave * 7)) * 0.35 : 0;
        } else if (gkData.custom) {
          gkGroup.position.x = 0; // lateral motion is baked into the dive keyframes
          const sinceStart =
            shotElapsed -
            KICK_CONTACT_TIME -
            humanDiveStart(reaction, propsRef.current.shotSpeed ?? 19);
          if (saved && shotElapsed - resolvedAt > 0.7) {
            gkData.custom.celebrate();
            gkData.custom.update(delta);
          } else if (shooting && sinceStart >= 0) {
            gkData.custom.setDive({
              x: gkTargetX ?? 0,
              y: humanDiveY(gkTargetX ?? 0, ballTarget[1]),
              stretch: HUMAN_DIVE_STRETCH,
            });
            // Start mid-frame so the dive does not depend on the frame rate.
            gkData.custom.update(Math.min(delta, sinceStart));
          } else {
            if (!shooting) gkData.custom.setDive(null);
            gkData.custom.update(delta);
          }
        } else if (shooting && diveElapsed >= 0) {
          divePose.elapsed = diveElapsed;
          divePose.duration = 0.4 / Math.sqrt(gkData.speedMultiplier);
          divePose.targetX = diveX;
          divePose.targetY = diveY;
          const progress = THREE.MathUtils.clamp(
            diveElapsed / divePose.duration,
            0,
            1,
          );
          gkGroup.position.x =
            divePose.targetX * THREE.MathUtils.smoothstep(progress, 0, 1);
          animateGoalkeeper(
            gkData,
            time,
            delta,
            true,
            gkGroup.position.x,
            divePose,
          );
        } else {
          animateGoalkeeper(gkData, time, delta, false, 0);
        }

        if (state.ballStartKick && !ballBurned) {
          // Small integration steps keep gravity, ground bounces and collisions stable on slow frames.
          let remaining = wasKicked
            ? delta
            : Math.max(0, shotElapsed - KICK_CONTACT_TIME);
          if (!state.hasBounced) {
            collidesWithKeeper.prepare();
            frameCollision.prepare();
          }
          while (remaining > 0.000001) {
            const step = Math.min(remaining, 1 / 120);
            remaining -= step;
            flightElapsed += step;
            if (
              !resolved &&
              charizardAction === "fire" &&
              flightElapsed >=
                Math.min(
                  0.14,
                  ((2 - GOAL.z) / (propsRef.current.shotSpeed ?? 19)) * 0.55,
                )
            ) {
              const attack = gkData.pokemon?.attack;
              if (attack === "wind" || attack === "water") {
                state.hasBounced = true;
                state.reboundVel.set(
                  Math.sign(ballGroup.position.x || 1) * 9,
                  6,
                  20,
                );
                pushEffects?.deflect(ballGroup.position);
                resolve("save", { attack });
                playGroan();
              } else {
                // Consume the ball before goal-line/collision resolution; this shot can only be a save.
                ballBurned = true;
                ballGroup.visible = false;
                state.hasBounced = true;
                state.reboundVel.set(0, 0, 0);
                fire?.destroyBall(ballGroup.position);
                resolve("burn", { attack: attack ?? "fire" });
                playGroan();
                break;
              }
            }
            postCooldown = Math.max(0, postCooldown - step);
            nextPosition
              .copy(ballGroup.position)
              .addScaledVector(state.reboundVel, step);
            nextPosition.y -= 0.5 * SHOT_GRAVITY * step * step;
            state.reboundVel.y -= SHOT_GRAVITY * step;
            if (nextPosition.y < BALL_RADIUS) {
              nextPosition.y = BALL_RADIUS;
              state.reboundVel.y = Math.abs(state.reboundVel.y) * 0.45;
              state.reboundVel.x *= 0.96;
              state.reboundVel.z *= 0.96;
            }
            if (!state.hasBounced) {
              // Only check contacts up to the instant the whole ball crosses the goal line.
              const scoringZ = GOAL.z - BALL_RADIUS;
              const crossing =
                ballGroup.position.z > scoringZ && nextPosition.z <= scoringZ;
              const lineFraction = crossing
                ? (scoringZ - ballGroup.position.z) /
                  (nextPosition.z - ballGroup.position.z)
                : 1;
              if (crossing)
                nextPosition.lerpVectors(
                  ballGroup.position,
                  nextPosition,
                  lineFraction,
                );
              const keeperHit = findContact(
                ballGroup.position,
                nextPosition,
                collidesWithKeeper,
              );
              const postHit =
                postCooldown > 0
                  ? Infinity
                  : findContact(
                      ballGroup.position,
                      nextPosition,
                      frameCollision,
                    );
              if (keeperHit !== Infinity || postHit !== Infinity) {
                const save = keeperHit < postHit;
                ballGroup.position.lerp(
                  nextPosition,
                  Math.min(keeperHit, postHit),
                );
                state.hasBounced = save;
                if (save) {
                  // Parry follows incoming momentum, with a small sideways deflection.
                  state.reboundVel.x =
                    state.reboundVel.x * 0.35 +
                    Math.sign(ballGroup.position.x - gkGroup.position.x || 1) *
                      2;
                  state.reboundVel.y = Math.max(
                    1.5,
                    Math.abs(state.reboundVel.y) * 0.4,
                  );
                  state.reboundVel.z = Math.abs(state.reboundVel.z) * 0.4;
                } else {
                  postCooldown = 0.045;
                  // Reflect around the nearest post/crossbar axis instead of a random bounce.
                  const sidePost =
                    Math.abs(Math.abs(ballGroup.position.x) - GOAL.halfWidth) <
                    Math.abs(ballGroup.position.y - GOAL.height);
                  hitFrame = sidePost ? "post" : "crossbar";
                  contactPoint.set(
                    sidePost
                      ? Math.sign(ballGroup.position.x) * GOAL.halfWidth
                      : ballGroup.position.x,
                    sidePost
                      ? THREE.MathUtils.clamp(
                          ballGroup.position.y,
                          0,
                          GOAL.height,
                        )
                      : GOAL.height,
                    GOAL.z,
                  );
                  direction
                    .subVectors(ballGroup.position, contactPoint)
                    .normalize();
                  state.reboundVel.reflect(direction).multiplyScalar(0.65);
                }
                playGroan();
                if (save) resolve("save");
              } else {
                ballGroup.position.copy(nextPosition);
                if (crossing) {
                  state.hasBounced = true;
                  if (
                    isInsideGoal(
                      ballGroup.position.x,
                      ballGroup.position.y,
                      BALL_RADIUS,
                    )
                  ) {
                    const { targets, onFire } = propsRef.current;
                    if (targets) {
                      hitTargetId = findHitTarget(
                        targets,
                        ballGroup.position.x,
                        ballGroup.position.y,
                      )?.id;
                      if (hitTargetId !== undefined) playChime();
                    } else playCheer(onFire ? 1.7 : 1);
                    resolve("goal", { targetId: hitTargetId });
                    state.reboundVel.multiplyScalar(0.65);
                  } else {
                    resolve(hitFrame ?? "miss");
                    playGroan();
                  }
                }
              }
            } else {
              ballGroup.position.copy(nextPosition);
            }
            if (goalScored) netDirection.copy(state.reboundVel);
            if (
              goalScored &&
              constrainScoredBall(
                ballGroup.position,
                state.reboundVel,
                BALL_RADIUS,
              )
            ) {
              if (netHitAt === undefined) {
                netHitAt = shotElapsed - remaining;
                contactPoint.copy(ballGroup.position);
                contactPoint.z -= GOAL.z;
                elements.goalNet.hit(contactPoint, netDirection);
              }
            }
            if (ballGroup.position.y < BALL_RADIUS) {
              ballGroup.position.y = BALL_RADIUS;
              state.reboundVel.y = Math.abs(state.reboundVel.y) * 0.45;
              state.reboundVel.x *= 0.96;
              state.reboundVel.z *= 0.96;
            }
            ballGroup.rotation.x += (state.reboundVel.z * step) / BALL_RADIUS;
            ballGroup.rotation.z -= (state.reboundVel.x * step) / BALL_RADIUS;
            if (
              !resolved &&
              (flightElapsed > 3 ||
                (flightElapsed > 0.3 && ballGroup.position.z > 3.5))
            ) {
              state.hasBounced = true;
              resolve(hitFrame ?? "miss");
              playGroan();
            }
          }
        }

        const attack = gkData.pokemon?.attack;
        const pushing = attack === "wind" || attack === "water";
        pushEffects?.update(
          delta,
          time,
          gkData.pokemon?.mouth,
          ballGroup.position,
          pushing && charizardAction === "fire" && state.ballStartKick,
          attack === "water",
        );
        fire?.update(
          delta,
          time,
          gkData.pokemon?.mouth,
          ballGroup.position,
          !pushing && charizardAction === "fire" && state.ballStartKick,
          attack === "electric" || attack === "psychic",
          attack === "psychic",
        );

        if (elements.fan) {
          elements.fan.update(delta);
          const cheer = phaseIsGoal() && (propsRef.current.turn ?? 0) === 0;
          const want: "idle" | "celebrate" = cheer ? "celebrate" : "idle";
          if (fanState !== want) {
            fanState = want;
            elements.fan.play(want);
          }
        }

        elements.goalNet.setAge(netHitAt === undefined ? -1 : shotElapsed - netHitAt);
        elements.turfBurst.setAge(state.ballStartKick ? shotElapsed - KICK_CONTACT_TIME : -1);
        elements.confetti.update(delta);
        const rejoicing = phaseIsGoal() || finale === "win";
        if (finale === "win" && !elements.confetti.object.visible) elements.confetti.fire(getHexColor(jerseyColor));
        excitement += ((rejoicing ? 1 : 0) - excitement) * (1 - Math.exp(-delta * 4));
        elements.updateVenue?.(delta, excitement, rejoicing);
        elements.updateContactShadows?.(elements.gkData);
        elements.updateBallFire?.(delta, !entering && (propsRef.current.onFire ?? false));
        if (propsRef.current.targets)
          elements.updateTargets?.(delta, propsRef.current.targets, hitTargetId);

        if (shooting && shotElapsed >= KICK_CONTACT_TIME - REPLAY_LEAD - 0.1) {
          if (!recording) {
            recording = true;
            replay.begin([ballGroup, pGroup, gkGroup]);
          }
          if (!resolved || shotElapsed <= resolvedAt + REPLAY_TAIL + 0.1)
            replay.record(shotElapsed, {
              ballVisible: ballGroup.visible,
            });
        }

        // Reduce background uploads further on TV while keeping gameplay at the render rate.
        if (
          !frozen &&
          time - lastCrowdUpdate >= (elements.tvMode ? 1 / 15 : 1 / 30)
        ) {
          lastCrowdUpdate = time;
          elements.stadiumData.updateCrowd?.(
            time,
            crowdJoy(),
          );
        }

        if (!entering) {
          elements.director.update(delta, {
            finale: finale !== undefined,
            phase,
            aimX: shooting ? ballTarget[0] : getAimTargetX(aimValue),
            ball: ballGroup.position,
            struck: state.ballStartKick,
            outcome: outcomeShown,
            sinceOutcome: shotElapsed - resolvedAt,
          });
        }
        elements.aimGuide.update(time, camera, {
          phase,
          visible: !entering && !propsRef.current.introActive && !finale,
          x: getAimTargetX(aimValue),
          y: getAimTargetY(propsRef.current.controlsRef?.current.heightValue ?? 0.5),
          scale: scaleValue ?? 1,
        });
        const speed = state.reboundVel.length();
        elements.ballTrail.update(delta, ballGroup, camera,
          state.ballStartKick && speed > 7 && !ballBurned && !propsRef.current.onFire);

        profiler?.beforeRender();
        renderer.render(scene, camera);
        profiler?.end(
          `${entering ? "entrance" : phase}${frozen ? " (scenery frozen)" : ""}`,
        );
      };

      // Include attack materials and every selected keeper before the first entrance frame.
      const warmKeepers = [
        ...new Set(propsRef.current.players.map((player) => player.gkType)),
      ]
        .filter((type) => type !== propsRef.current.gkType)
        .map((type) => createGoalkeeper(type).group);
      warmKeepers.forEach((group) => elements.scene.add(group));
      void elements.renderer
        .compileAsync(elements.scene, elements.camera)
        .then(() => {
          if (stopped) return;
          warmKeepers.forEach((group) => {
            group.removeFromParent();
            disposeScene(group);
          });
          elements.onReady?.();
          animId = requestAnimationFrame(animate);
        })
        .catch((error) => {
          if (!stopped) elements.onError?.(error);
        });

      return () => {
        stopped = true;
        cancelAnimationFrame(animId);
        document.removeEventListener("visibilitychange", resetFrameClock);
        profiler?.dispose();
      };
    },
    [propsRef],
  );

  return { startAnimation };
}
