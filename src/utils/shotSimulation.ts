import * as THREE from "three";
import type { Difficulty, GKType } from "../store/gameStore";

export const SHOT_GRAVITY = 9.81;
export const KEEPER_DIVE_REACH = 1.6;
/** Where the human keeper's hands can aim; Pokémon keepers use KEEPER_DIVE_REACH for their whole body. */
export const HUMAN_HAND_REACH = 3.2;
/** Seconds the human keeper needs from ready stance to full stretch. */
export const HUMAN_DIVE_STRETCH = 0.36;
/** The human keeper commits this long before the kick, less the reaction delay, as real keepers do. */
const HUMAN_DIVE_LEAD = 0.24;
export const GOAL = { z: -4.04, halfWidth: 3.66, height: 2.44, depth: 1.5 };

/** Shared by the aim indicator and the shot so both point at the same goal position. */
export function getAimTargetX(aim: number) {
  const safeHalf = GOAL.halfWidth - 0.35;
  return -safeHalf + THREE.MathUtils.clamp(aim, 0, 1) * (safeHalf * 2);
}

const CHIP_SPEED = 10;
const AIM_LOW = 0.3;
const AIM_HIGH = 1.85;

/** Goal height for the second aiming step, from along the grass to just under the bar. */
export function getAimTargetY(aim: number) {
  return AIM_LOW + THREE.MathUtils.clamp(aim, 0, 1) * (AIM_HIGH - AIM_LOW);
}

/** A high shot down the middle is a slow chip over a keeper who has already dived. */
export function isChip(targetX: number, targetY: number) {
  return Math.abs(targetX) < 0.6 && targetY > 1.45;
}

/** Continuous timing error replaces preselected goal/post/miss outcomes. */
export function createShot(
  targetX: number,
  scale: number,
  targetY = 0.55 + Math.pow(Math.abs(targetX) / 3.3, 1.3) * 1.15,
) {
  const error = THREE.MathUtils.clamp((scale - 1) / 2, 0, 1);
  const spread = scale <= 1.05 ? 0.015 : 0.04 + error * error * 0.4;
  const mishit = THREE.MathUtils.clamp((scale - 1.5) / 1.7, 0, 1);
  const direction = Math.sign(targetX) || (Math.random() < 0.5 ? -1 : 1);
  // Mistimed edge shots drift outside the post rather than back toward the keeper.
  const x =
    targetX +
    (Math.random() + Math.random() - 1) * spread +
    direction * mishit * mishit * (1 + Math.random() * 4);
  const y = Math.max(
    0.18,
    targetY +
      Math.pow(error, 1.3) * 3.5 +
      (Math.random() * 2 - 1) * spread * 0.6,
  );
  return {
    target: [x, y, GOAL.z] as [number, number, number],
    speed: isChip(targetX, targetY) ? CHIP_SPEED : 26 - error * 12,
  };
}

export function launchShot(
  velocity: THREE.Vector3,
  target: [number, number, number],
  speed: number,
) {
  const flightTime = (2 - GOAL.z) / speed;
  velocity.set(
    target[0] / flightTime,
    (target[1] - 0.15 + 0.5 * SHOT_GRAVITY * flightTime * flightTime) /
      flightTime,
    -speed,
  );
}

/** Keepers read the shot imperfectly, commit once, then cannot chase a new target. */
export function chooseKeeperDive(
  targetX: number,
  difficulty: Difficulty,
  type: GKType,
  scale: number,
) {
  const readingError =
    difficulty === "easy" ? 2.2 : difficulty === "medium" ? 1.4 : 0.8;
  const readChance =
    difficulty === "easy" ? 0.4 : difficulty === "medium" ? 0.65 : 0.82;
  const error = THREE.MathUtils.clamp((scale - 1) / 2, 0, 1);
  // Clean strikes give less away; mistimed shots are easier for the keeper to read.
  const greenShotBonus = scale <= 1.5 ? 0.75 : 1;
  const readsShot =
    Math.random() < readChance * (0.45 + error * 0.75) * greenShotBonus;
  const guess = readsShot ? targetX : (Math.random() * 2 - 1) * 3.1;
  // Psyduck either freezes or panics and goes the wrong way.
  if (type === "psyduck") {
    const side = Math.sign(targetX) || (Math.random() < 0.5 ? -1 : 1);
    return Math.random() < 0.5 ? 0 : -side * (0.9 + Math.random() * 0.6);
  }
  const reach =
    type === "human" ? HUMAN_HAND_REACH : KEEPER_DIVE_REACH;
  return THREE.MathUtils.clamp(
    guess + (Math.random() * 2 - 1) * readingError,
    -reach,
    reach,
  );
}

export function keeperReaction(
  difficulty: Difficulty,
  speedMultiplier: number,
) {
  return (
    (difficulty === "easy" ? 0.16 : difficulty === "medium" ? 0.105 : 0.065) /
    Math.sqrt(speedMultiplier)
  );
}

/** Dive start relative to the kick: early for hard shots, later for slow ones so the stretch meets the ball. */
export function humanDiveStart(reaction: number, shotSpeed: number) {
  const arrival = (2 - GOAL.z) / shotSpeed;
  return Math.max(reaction - HUMAN_DIVE_LEAD, arrival - HUMAN_DIVE_STRETCH);
}

/** Hand height for a human dive: a keeper at full stretch cannot also reach the top corner. */
export function humanDiveY(keeperX: number, ballY: number) {
  const wide = THREE.MathUtils.smoothstep(Math.abs(keeperX), 0.8, 2.2);
  return THREE.MathUtils.clamp(ballY, 0.15, THREE.MathUtils.lerp(2.2, 1.35, wide));
}

export function isInsideGoal(x: number, y: number, radius: number) {
  return (
    Math.abs(x) + radius < GOAL.halfWidth &&
    y + radius < GOAL.height &&
    y - radius >= -0.001
  );
}

/** Constant-time collisions with the three closed net surfaces; the front stays open. */
export function constrainScoredBall(
  position: THREE.Vector3,
  velocity: THREE.Vector3,
  radius: number,
) {
  if (position.z > GOAL.z) return false;
  let touched = false;
  const side = GOAL.halfWidth - radius;
  if (Math.abs(position.x) > side) {
    position.x = Math.sign(position.x) * side;
    velocity.x = -Math.sign(position.x) * Math.abs(velocity.x) * 0.18;
    velocity.z *= 0.75;
    touched = true;
  }
  if (position.y > GOAL.height - radius) {
    position.y = GOAL.height - radius;
    velocity.y = -Math.abs(velocity.y) * 0.18;
    touched = true;
  }
  const back = GOAL.z - GOAL.depth + radius;
  if (position.z < back) {
    position.z = back;
    velocity.z = Math.abs(velocity.z) * 0.2;
    velocity.x *= 0.5;
    touched = true;
  }
  return touched;
}
