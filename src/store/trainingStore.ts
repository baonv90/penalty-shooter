import { create } from "zustand";

const LS_KEY = "penalty_training_best";

function loadBest() {
  try {
    return Number(localStorage.getItem(LS_KEY)) || 0;
  } catch {
    return 0;
  }
}

interface TrainingState {
  active: boolean;
  best: number;
  start: () => void;
  exit: () => void;
  saveScore: (score: number) => void;
}

export const useTrainingStore = create<TrainingState>((set, get) => ({
  active: false,
  best: loadBest(),
  start: () => set({ active: true }),
  exit: () => set({ active: false }),
  saveScore: (score) => {
    if (score <= get().best) return;
    try { localStorage.setItem(LS_KEY, String(score)); } catch { /* Keep the best score for this session only. */ }
    set({ best: score });
  },
}));
