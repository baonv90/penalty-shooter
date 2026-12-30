import type { ShotResult } from "../store/gameStore";

/** Goals in a row needed to set the ball on fire. */
export const STREAK_LENGTH = 3;
/** Points multiplier for goals scored while the ball is on fire. */
export const STREAK_MULTIPLIER = 1.5;

/** Goals scored in a row up to and including the latest shot. */
export function goalStreak(shots: ShotResult[]) {
  let count = 0;
  while (count < shots.length && shots[shots.length - 1 - count] === "goal") count++;
  return count;
}

export const isOnFire = (streak: number) => streak >= STREAK_LENGTH;

export const withStreakBonus = (points: number, streak: number) =>
  isOnFire(streak) ? Math.round(points * STREAK_MULTIPLIER) : points;
