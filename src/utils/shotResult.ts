import type { GKType, ShotResult } from "../store/gameStore";
import type { ShotOutcome } from "./penaltyPhysics";

/** Extra facts about a finished shot that the outcome alone does not carry. */
export interface ShotDetail {
  /** The keeper's special attack, when one stopped the ball. */
  attack?: "fire" | "electric" | "psychic" | "wind" | "water";
  /** The training target the ball went through. */
  targetId?: number;
}

export function toShotResult(outcome: ShotOutcome): ShotResult {
  if (outcome === "save" || outcome === "burn") return "miss";
  return outcome === "crossbar" ? "post" : outcome;
}

export function resultLabel(outcome: ShotOutcome, keeper?: GKType) {
  if (outcome === "burn") {
    if (keeper === "mewtwo") return "Destroyed!";
    if (keeper === "pikachu") return "Zapped!";
    return keeper === "gengar" ? "Cursed!" : "Burned!";
  }
  return {
    save: "Saved!",
    goal: "Goal!",
    post: "Post!",
    crossbar: "Crossbar!",
    miss: "Miss!",
  }[outcome];
}

/** A dive that kept out a shot well away from the middle; attacks have their own spectacle. */
export function isBigSave(outcome: ShotOutcome, detail: ShotDetail, targetX: number) {
  return outcome === "save" && !detail.attack && Math.abs(targetX) >= 1.6;
}
