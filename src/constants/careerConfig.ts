import type { GKType, Difficulty } from "../store/gameStore";

export interface CareerRank {
  rank: number;
  label: string;
  badge: string;
  gkType: GKType;
  difficulty: Difficulty;
  shotsPerRound: number;
  requiredGoals: number;
  flavour: string;
}

export const CAREER_RANKS: CareerRank[] = [
  {
    rank: 1,
    label: "Trainee",
    badge: "🥚",
    gkType: "psyduck",
    difficulty: "easy",
    shotsPerRound: 5,
    requiredGoals: 1,
    flavour: "Psyduck freezes, or panics and dives the wrong way.",
  },
  {
    rank: 2,
    label: "Amateur",
    badge: "🧤",
    gkType: "human",
    difficulty: "easy",
    shotsPerRound: 5,
    requiredGoals: 2,
    flavour: "A human goalkeeper. Decent reflexes, nothing special.",
  },
  {
    rank: 3,
    label: "Rookie",
    gkType: "gyarados",
    badge: "🌊",
    difficulty: "easy",
    shotsPerRound: 5,
    requiredGoals: 2,
    flavour: "Gyarados blocks with its tail and soaks the screen.",
  },
  {
    rank: 4,
    label: "Semi-Pro",
    badge: "👻",
    gkType: "gengar",
    difficulty: "medium",
    shotsPerRound: 5,
    requiredGoals: 3,
    flavour: "Gengar fades from sight and reappears where it dives.",
  },
  {
    rank: 5,
    label: "Pro",
    badge: "🔥",
    gkType: "charizard",
    difficulty: "medium",
    shotsPerRound: 5,
    requiredGoals: 3,
    flavour: "Charizard breathes fire at anything that comes close!",
  },
  {
    rank: 6,
    label: "Elite",
    badge: "🌪️",
    gkType: "pidgey",
    difficulty: "medium",
    shotsPerRound: 5,
    requiredGoals: 3,
    flavour: "Pidgey's tornado gusts can send your shot off course!",
  },
  {
    rank: 7,
    label: "Champion",
    badge: "⚡",
    gkType: "pikachu",
    difficulty: "hard",
    shotsPerRound: 5,
    requiredGoals: 4,
    flavour: "Pikachu zaps your shot right out of the air!",
  },
  {
    rank: 8,
    label: "Legend",
    badge: "🟣",
    gkType: "mewtwo",
    difficulty: "hard",
    shotsPerRound: 5,
    requiredGoals: 4,
    flavour: "Mewtwo destroys shots with raw psychic power.",
  },
];

export const CAREER_INITIAL_LIVES = 3;
export const TOTAL_RANKS = CAREER_RANKS.length;

// Solo-mode special-effect chance: starts at 0% for Rank 1, +5% per rank, with a jump for the last rank.
// Rank 1=0%, 2=5%, 3=10%, 4=15%, 5=20%, 6=25%, 7=30%, 8=55%.
export const BASE_SPECIAL_CHANCE = 0.0;
export const CHANCE_PER_RANK = 0.05;

export function getSpecialChance(rank: number): number {
  const v =
    BASE_SPECIAL_CHANCE + (rank === 8 ? 11 : rank - 1) * CHANCE_PER_RANK;
  return Math.max(0, Math.min(0.95, v));
}

export function getRankConfig(rank: number): CareerRank {
  return CAREER_RANKS[rank - 1];
}

export type ShotTier = "perfect" | "good" | "ok";

export function getShotTier(scaleValue: number): ShotTier {
  if (scaleValue <= 1.35) return "perfect";
  if (scaleValue <= 1.95) return "good";
  return "ok";
}

export const TIER_BONUS: Record<ShotTier, number> = {
  perfect: 100,
  good: 50,
  ok: 0,
};
export const TIER_LABEL: Record<ShotTier, string> = {
  perfect: "PERFECT!",
  good: "GOOD",
  ok: "",
};
export const GOAL_BASE = 100;

export function calcGoalScore(rank: number, scaleValue: number): number {
  // Continuous quality bonus: scaleValue 1 → +100, scaleValue 3 → +0.
  // Rounded to steps of 10 so points stay clean but vary per shot.
  const raw = (3 - Math.max(1, Math.min(3, scaleValue))) * 50;
  const bonus = Math.round(raw / 10) * 10;
  return (GOAL_BASE + bonus) * rank;
}

export function calcRoundBonus(
  rank: number,
  goals: number,
  shotsTotal: number,
): number {
  return 300 * rank + (goals === shotsTotal ? 500 : 0);
}
