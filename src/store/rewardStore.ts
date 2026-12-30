import { create } from "zustand";
import { isRewardBall, REWARDS, type Celebration, type Reward } from "../constants/rewards";
import { AVAILABLE_COLORS, useGameStore, type BallType } from "./gameStore";

const LS_KEY = "penalty_rewards";
const LEADERBOARD_KEY = "penalty_career_lb";

interface Saved {
  beaten?: number;
  ball?: BallType;
  players?: { color?: string; celebration?: Celebration }[];
}

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

const saved = read<Saved>(LS_KEY, {});
// Runs finished before rewards existed count too: reaching a rank means every rank below it was beaten.
const reached = read<{ maxRank?: number }[]>(LEADERBOARD_KEY, []).map((entry) => (entry.maxRank || 1) - 1);

interface RewardState {
  /** Highest Solo League rank ever beaten; every reward up to it is unlocked. */
  beaten: number;
  /** Returns the reward if this is the first time the rank is beaten. */
  beatRank: (rank: number) => Reward | undefined;
}

export const useRewardStore = create<RewardState>((set, get) => ({
  beaten: Math.min(REWARDS.length, Math.max(0, Number(saved.beaten) || 0, ...reached)),
  beatRank: (rank) => {
    if (rank <= get().beaten) return undefined;
    set({ beaten: rank });
    save();
    return REWARDS.find((reward) => reward.rank === rank);
  },
}));

export const isUnlocked = (reward: Reward, beaten: number) => reward.rank <= beaten;

type Look = Pick<ReturnType<typeof useGameStore.getState>, "ballType" | "players">;

export function isInUse(reward: Reward, { ballType, players }: Look, player: number) {
  if (reward.kind === "ball") return ballType === reward.id;
  return (reward.kind === "kit" ? players[player].jerseyColor : players[player].celebration) === reward.id;
}

/** Use a reward, or go back to the normal look if it is already in use. The ball is shared by both players. */
export function toggleReward(reward: Reward, player: number) {
  const game = useGameStore.getState();
  if (!isUnlocked(reward, useRewardStore.getState().beaten)) return;
  const inUse = isInUse(reward, game, player);
  if (reward.kind === "ball") game.setBallType(inUse ? "standard" : reward.id);
  else if (reward.kind === "celebration") game.setCelebration(player, inUse ? "jump" : reward.id);
  else if (!inUse) game.setPlayerColor(player, reward.id);
  else {
    const taken = game.players[1 - player].jerseyColor;
    const usual = AVAILABLE_COLORS[player];
    game.setPlayerColor(player, usual === taken ? AVAILABLE_COLORS.find((color) => color !== taken)! : usual);
  }
}

function save() {
  const { ballType, players } = useGameStore.getState();
  const value: Saved = {
    beaten: useRewardStore.getState().beaten,
    ball: ballType,
    players: players.map(({ jerseyColor, celebration }) => ({ color: jerseyColor, celebration })),
  };
  try { localStorage.setItem(LS_KEY, JSON.stringify(value)); } catch { /* Keep the rewards for this session only. */ }
}

/** Bring back the last chosen look, ignoring anything unknown or not unlocked. */
function restore() {
  const { beaten } = useRewardStore.getState();
  const unlocked = (kind: Reward["kind"], id?: string) =>
    REWARDS.some((reward) => reward.kind === kind && reward.id === id && isUnlocked(reward, beaten));
  const game = useGameStore.getState();
  const { ball } = saved;
  if (ball && (isRewardBall(ball) ? unlocked("ball", ball) : ["standard", "classic", "modern"].includes(ball)))
    game.setBallType(ball);
  [0, 1].forEach((player) => {
    const { color, celebration } = saved.players?.[player] ?? {};
    if (color && (AVAILABLE_COLORS.includes(color) || unlocked("kit", color))) game.setPlayerColor(player, color);
    if (unlocked("celebration", celebration)) game.setCelebration(player, celebration!);
  });
}

restore();
let last = "";
useGameStore.subscribe(({ ballType, players }) => {
  // The store changes with every shot; only write when somebody's look changes.
  const look = JSON.stringify([ballType, players.map(({ jerseyColor, celebration }) => [jerseyColor, celebration])]);
  if (look === last) return;
  last = look;
  save();
});
