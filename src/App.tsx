import { useState } from "react";
import { useGameStore } from "./store/gameStore";
import { useCareerStore } from "./store/careerStore";
import HomeScreen from "./components/HomeScreen";
import PenaltySpot from "./components/PenaltySpot";
import GameBoard3D from "./components/GameBoard3D";
import CareerBoard3D from "./components/CareerBoard3D";
import ScoreBoard from "./components/ScoreBoard";
import PitchBackground from "./components/PitchBackground";
import { getIsMuted, toggleMute } from "./utils/audio";

export default function App() {
  const { gamePhase, winner, players, startGame, resetGame, graphicsMode, matchId } =
    useGameStore();
  const { active: careerActive, roundKey, exitCareer } = useCareerStore();
  const [muted, setMuted] = useState(getIsMuted());

  const handleToggleMute = () => {
    const status = toggleMute();
    setMuted(status);
  };

  return (
    <main className={`app-shell relative w-full bg-slate-950 flex flex-col items-center font-sans select-none overflow-hidden ${gamePhase === "menu" && !careerActive ? "" : "px-1 pb-1"}`}>
      {/* Score board (2-player mode only) */}
      {gamePhase !== "menu" && !careerActive && (
        <div className="match-scoreboard">
          <ScoreBoard />
        </div>
      )}

      {/* Main pitch */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden flex flex-col items-center">
        {careerActive ? (
          <CareerBoard3D key={roundKey} />
        ) : gamePhase === "menu" ? (
          <HomeScreen muted={muted} onToggleMute={handleToggleMute} />
        ) : graphicsMode === "2d" ? (
          <>
            <PitchBackground />
            <PenaltySpot key={matchId} />
          </>
        ) : (
          <GameBoard3D key={matchId} />
        )}

        {/* Trạng thái Kết thúc Game */}
        {gamePhase === "gameover" && winner && !careerActive && (
          <div role="dialog" aria-modal="true" aria-label="Match finished" className="absolute inset-0 z-[70] flex flex-col items-center justify-center bg-slate-950/85 backdrop-blur-sm p-6">
            <h2 className="max-w-full break-words text-[clamp(1.5rem,7vw,3rem)] font-black text-yellow-400 drop-shadow-[0_0_20px_rgba(250,204,21,0.6)] animate-bounce mb-6 text-center uppercase tracking-wide">
              WINNER
              <br />
              {players[winner - 1].name}
            </h2>
            <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md">
              <button
                type="button"
                onClick={() => startGame()}
                className="flex-1 py-4 bg-gradient-to-b from-green-400 to-green-600 text-white font-black rounded-full text-xl shadow-[0_6px_0_#166534] active:translate-y-1 active:shadow-none transition-all"
              >
                ⚽ Play again
              </button>
              <button
                type="button"
                onClick={() => resetGame()}
                aria-label="Back to home"
                className="flex-1 py-4 bg-gradient-to-b from-slate-600 to-slate-800 text-white font-black rounded-full text-xl shadow-[0_6px_0_#1e293b] active:translate-y-1 active:shadow-none transition-all"
              >
                🏠 Home
              </button>
            </div>
          </div>
        )}
      </div>

      {(gamePhase !== "menu" || careerActive) && <div className="absolute bottom-3 right-3 sm:bottom-6 sm:right-6 z-[60] flex items-center gap-3">
          <button
            type="button"
            onClick={() => careerActive ? exitCareer() : resetGame()}
            aria-label="Back to home"
            className="px-4 py-2.5 bg-red-700/90 hover:bg-red-600 text-white text-sm font-bold rounded-full border border-red-500 shadow-2xl flex items-center gap-2 transition-all active:scale-95 backdrop-blur-md"
          >
            🚪 Exit game
          </button>
        <button
          onClick={handleToggleMute}
          className="px-4 py-2.5 bg-slate-800/90 hover:bg-slate-700 text-white text-sm font-bold rounded-full border border-slate-600 shadow-2xl flex items-center gap-2 transition-all active:scale-95 backdrop-blur-md"
        >
          {muted ? "🔇 Unmute" : "🔊 Mute"}
        </button>
      </div>}
    </main>
  );
}
