import { create } from "zustand";
import type { ShotResult } from "./gameStore";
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
  score: number;
  roundShots: ShotResult[];
  roundPhase: RoundPhase;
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
  score: 0,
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
      score: 0,
      roundShots: [],
      roundPhase: "playing",
      roundKey: 0,
    }),

  recordCareerShot: (result, quality) =>
    set((state) => {
      const cfg = getRankConfig(state.rank);
      const newShots = [...state.roundShots, result];
      let newScore = state.score;

      if (result === "goal") {
        newScore += calcGoalScore(state.rank, quality);
      }

      if (newShots.length < cfg.shotsPerRound) {
        return { roundShots: newShots, score: newScore };
      }

      // Round complete
      const goals = newShots.filter((s) => s === "goal").length;
      const passed = goals >= cfg.requiredGoals;

      if (passed) {
        newScore += calcRoundBonus(state.rank, goals, cfg.shotsPerRound);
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

      return { roundShots: newShots, score: newScore, lives: newLives, roundPhase, leaderboard: newLB };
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
