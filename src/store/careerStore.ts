import { create } from "zustand";
import type { ShotResult } from "./gameStore";
import { withStreakBonus } from "../utils/streak";
import { useRewardStore } from "./rewardStore";
import type { Reward } from "../constants/rewards";
import {
  CAREER_INITIAL_LIVES,
  TOTAL_RANKS,
  getRankConfig,
  calcGoalScore,
  calcRoundBonus,
} from "../constants/careerConfig";

export interface LeaderboardEntry {
  name: string;
  score: number;
  maxRank: number;
  rankLabel: string;
  date: string;
}

export type RoundPhase = "playing" | "roundResult" | "victory" | "gameover";

interface CareerState {
  active: boolean;
  playerName: string;
  rank: number;
  lives: number;
  /** Goals in a row, carried from round to round. */
  streak: number;
  score: number;
  roundScore: number; // escrow — only committed to score if round passes
  roundShots: ShotResult[];
  roundPhase: RoundPhase;
  /** Unlocked by the round that just ended. */
  newReward?: Reward;
  roundKey: number;
  leaderboard: LeaderboardEntry[];

  startCareer: (name: string) => void;
  recordCareerShot: (result: ShotResult, quality: number) => void;
  continueAfterRound: () => void;
  exitCareer: () => void;
}

const LS_KEY = "penalty_career_lb";

function loadLB(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistLB(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score).slice(0, 10);
  try { localStorage.setItem(LS_KEY, JSON.stringify(sorted)); } catch {}
  return sorted;
}

export const useCareerStore = create<CareerState>((set, get) => ({
  active: false,
  playerName: "Player",
  rank: 1,
  lives: CAREER_INITIAL_LIVES,
  streak: 0,
  score: 0,
  roundScore: 0,
  roundShots: [],
  roundPhase: "playing",
  roundKey: 0,
  leaderboard: loadLB(),

  startCareer: (name) =>
    set({
      active: true,
      playerName: name,
      rank: 1,
      lives: CAREER_INITIAL_LIVES,
      streak: 0,
      score: 0,
      roundScore: 0,
      roundShots: [],
      roundPhase: "playing",
      roundKey: 0,
    }),

  recordCareerShot: (result, quality) =>
    set((state) => {
      const cfg = getRankConfig(state.rank);
      const newShots = [...state.roundShots, result];
      const newRoundScore = state.roundScore + (result === "goal" ? withStreakBonus(calcGoalScore(state.rank, quality), state.streak) : 0);
      const streak = result === "goal" ? state.streak + 1 : 0;

      const goals = newShots.filter((s) => s === "goal").length;
      const shotsLeft = cfg.shotsPerRound - newShots.length;
      const unreachable = goals + shotsLeft < cfg.requiredGoals;
      const roundComplete = newShots.length >= cfg.shotsPerRound;

      // Still playable — not yet complete and target still reachable
      if (!roundComplete && !unreachable) {
        return { roundShots: newShots, roundScore: newRoundScore, streak };
      }

      // Round over — evaluate
      const passed = goals >= cfg.requiredGoals;

      // Only commit escrowed points on pass; failed rounds award nothing.
      let newScore = state.score;
      if (passed) {
        newScore += newRoundScore + calcRoundBonus(state.rank, goals, cfg.shotsPerRound);
      }

      const isLast = state.rank >= TOTAL_RANKS;
      const newLives = passed ? state.lives : state.lives - 1;

      let roundPhase: RoundPhase;
      if (passed && isLast) {
        roundPhase = "victory";
      } else if (!passed && newLives <= 0) {
        roundPhase = "gameover";
      } else {
        roundPhase = "roundResult";
      }

      let newLB = state.leaderboard;
      if (roundPhase === "victory" || roundPhase === "gameover") {
        newLB = persistLB([
          ...state.leaderboard,
          {
            name: state.playerName,
            score: newScore,
            maxRank: state.rank,
            rankLabel: cfg.label,
            date: new Date().toLocaleDateString(),
          },
        ]);
      }

      return {
        newReward: passed ? useRewardStore.getState().beatRank(state.rank) : undefined,
        roundShots: newShots,
        streak,
        roundScore: passed ? 0 : 0, // reset either way; committed on pass, discarded on fail
        score: newScore,
        lives: newLives,
        roundPhase,
        leaderboard: newLB,
      };
    }),

  continueAfterRound: () =>
    set((state) => {
      if (state.roundPhase !== "roundResult") return state;
      const cfg = getRankConfig(state.rank);
      const goals = state.roundShots.filter((s) => s === "goal").length;
      const passed = goals >= cfg.requiredGoals;
      return {
        rank: passed ? state.rank + 1 : state.rank,
        roundShots: [],
        roundScore: 0,
        roundPhase: "playing",
        roundKey: state.roundKey + 1,
      };
    }),

  exitCareer: () => {
    const { score, rank, playerName, leaderboard, roundPhase } = get();
    // Save progress if exiting mid-game (not from a terminal screen that already saved)
    if (roundPhase !== "victory" && roundPhase !== "gameover") {
      const cfg = getRankConfig(rank);
      const newLB = persistLB([
        ...leaderboard,
        { name: playerName, score, maxRank: rank, rankLabel: cfg.label, date: new Date().toLocaleDateString() },
      ]);
      set({ active: false, leaderboard: newLB });
    } else {
      set({ active: false });
    }
  },
}));
