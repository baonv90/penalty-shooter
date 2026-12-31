import { create } from "zustand";
import { savedRenderPreset, saveRenderPreset, type RenderPreset } from "../utils/tvPreset";
import { StadiumId } from "../constants/stadiums";
import type { Celebration, RewardBall } from "../constants/rewards";

export type ShotResult = "goal" | "miss" | "post";
export type Player = {
  id: number;
  name: string;
  jerseyColor: string;
  gkType: GKType;
  /** Goal celebration; a jump unless a reward is in use. */
  celebration?: Celebration;
  shots: ShotResult[];
};
export type Difficulty = "easy" | "medium" | "hard";
export type BallType = "standard" | "classic" | "modern" | RewardBall;
export type ShootMethod = "button" | "voice";
export type GKType = "human" | "pidgey" | "gyarados" | "charizard" | "pikachu" | "mewtwo" | "psyduck" | "gengar";
export const AVAILABLE_COLORS = [
  "bg-red-600",
  "bg-blue-600",
  "bg-yellow-400",
  "bg-white",
  "bg-green-500",
];

interface GameState {
  players: Player[];
  turn: 0 | 1;
  difficulty: Difficulty;
  ballType: BallType;
  shootMethod: ShootMethod;
  isShooting: boolean;
  gamePhase: "menu" | "playing" | "gameover";
  winner: number | null;
  isNetBulging: boolean;
  matchId: number;

  setShooting: (status: boolean) => void;
  setNetBulge: (status: boolean) => void;
  recordShot: (result: ShotResult, matchId?: number) => void;
  updateSettings: (
    diff: Difficulty,
    ball: BallType,
    method: ShootMethod
  ) => void;
  startGame: () => void;
  setPlayerColor: (playerIndex: number, color: string) => void;
  setCelebration: (playerIndex: number, celebration: Celebration) => void;
  setBallType: (ballType: BallType) => void;
  setPlayerName: (playerIndex: number, name: string) => void;
  setGKType: (playerIndex: number, type: GKType) => void;
  resetGame: () => void;
  renderPreset: RenderPreset;
  setRenderPreset: (preset: RenderPreset) => void;
  tvDiagnostics: boolean;
  setTVDiagnostics: (enabled: boolean) => void;
  graphicsMode: "2d" | "3d";
  setGraphicsMode: (mode: "2d" | "3d") => void;
  /** The shot on screen, shown on the scoreboard before it is recorded. */
  liveShot: ShotResult | null;
  setLiveShot: (liveShot: ShotResult | null) => void;
  stadiumId: StadiumId;
  setStadium: (stadiumId: StadiumId) => void;
}

export const checkWinner = (
  p1Shots: ShotResult[],
  p2Shots: ShotResult[]
): number | null => {
  const p1Score = p1Shots.filter((s) => s === "goal").length;
  const p2Score = p2Shots.filter((s) => s === "goal").length;
  const p1Left = Math.max(0, 5 - p1Shots.length);
  const p2Left = Math.max(0, 5 - p2Shots.length);

  // A completed pair decides both the fifth round and sudden death.
  if (p1Shots.length === p2Shots.length && p1Shots.length >= 5) {
    if (p1Score > p2Score) return 1;
    if (p2Score > p1Score) return 2;
  }
  if (p1Shots.length <= 5 && p2Shots.length <= 5) {
    if (p1Score + p1Left < p2Score) return 2;
    if (p2Score + p2Left < p1Score) return 1;
  }
  return null;
};

export const useGameStore = create<GameState>((set) => ({
  players: [
    {
      id: 1,
      name: "Liam",
      jerseyColor: AVAILABLE_COLORS[0],
      shots: [],
      gkType: "human",
    },
    {
      id: 2,
      name: "Bao",
      jerseyColor: AVAILABLE_COLORS[1],
      shots: [],
      gkType: "human",
    },
  ],
  turn: 0,
  difficulty: "medium",
  ballType: "standard",
  shootMethod: "button",
  isShooting: false,
  gamePhase: "menu",
  winner: null,
  isNetBulging: false,
  matchId: 0,
  liveShot: null,
  setLiveShot: (liveShot) => set({ liveShot }),

  setShooting: (status) => set({ isShooting: status }),
  setNetBulge: (status) => set({ isNetBulging: status }),

  recordShot: (result, matchId) =>
    set((state) => {
      // A delayed result from a finished/unmounted match cannot leave the home screen.
      if (state.gamePhase !== "playing" || (matchId !== undefined && matchId !== state.matchId)) return state;
      const newPlayers = state.players.map((player, index) => index === state.turn
        ? { ...player, shots: [...player.shots, result] } : player);
      const win = checkWinner(newPlayers[0].shots, newPlayers[1].shots);
      return {
        players: newPlayers,
        turn: state.turn === 0 ? 1 : 0,
        isShooting: false,
        liveShot: null,
        winner: win,
        gamePhase: win ? "gameover" : "playing",
      };
    }),

  updateSettings: (difficulty, ballType, shootMethod) =>
    set((state) => ({
      difficulty,
      ballType,
      shootMethod,
      players: [...state.players],
    })),

  startGame: () =>
    set((state) => ({
      gamePhase: "playing",
      isShooting: false,
      isNetBulging: false,
      liveShot: null,
      matchId: state.matchId + 1,
      turn: 0,
      winner: null,
      players: state.players.map((p) => ({ ...p, shots: [] })),
    })),

  // Thêm logic này vào function setPlayerColor trong store của bạn
  setPlayerColor: (playerIndex: number, color: string) =>
    set((state) => {
      const newPlayers = state.players.map((player) => ({ ...player }));
      const opponentIndex = playerIndex === 0 ? 1 : 0;

      newPlayers[playerIndex].jerseyColor = color;

      // Xử lý đụng màu: Nếu màu chọn trùng với đối thủ, đổi màu đối thủ sang màu khả dụng khác
      if (color === newPlayers[opponentIndex].jerseyColor) {
        const fallbackColor =
          AVAILABLE_COLORS.find((c) => c !== color) || AVAILABLE_COLORS[0];
        newPlayers[opponentIndex].jerseyColor = fallbackColor;
      }

      return { players: newPlayers };
    }),

  setCelebration: (playerIndex, celebration) =>
    set((state) => ({
      players: state.players.map((player, i) => (i === playerIndex ? { ...player, celebration } : player)),
    })),
  setBallType: (ballType) => set({ ballType }),

  setPlayerName: (playerIndex: number, name: string) =>
    set((state) => {
      const newPlayers = [...state.players];
      newPlayers[playerIndex].name = name;
      return { players: newPlayers };
    }),

  setGKType: (playerIndex: number, type: GKType) =>
    set((state) => {
      const newPlayers = [...state.players];
      newPlayers[playerIndex].gkType = type;
      return { players: newPlayers };
    }),
  resetGame: () =>
    set((state) => ({
      gamePhase: "menu",
      isShooting: false,
      isNetBulging: false,
      liveShot: null,
      matchId: state.matchId + 1,
      turn: 0,
      winner: null,
      players: state.players.map((p) => ({ ...p, shots: [] })),
    })),
  renderPreset: savedRenderPreset(),
  setRenderPreset: (renderPreset) => {
    saveRenderPreset(renderPreset);
    set({ renderPreset });
  },
  tvDiagnostics: typeof location !== "undefined" && new URLSearchParams(location.search).get("profile") === "1",
  setTVDiagnostics: (tvDiagnostics) => set({ tvDiagnostics }),
  graphicsMode: "3d",
  setGraphicsMode: (mode) => set({ graphicsMode: mode }),
  stadiumId: "home-ground",
  setStadium: (stadiumId) => set({ stadiumId }),
}));
