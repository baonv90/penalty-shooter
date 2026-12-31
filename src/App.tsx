import { useState } from "react";
import { Volume2, VolumeX, LogOut } from "lucide-react";
import { useGameStore } from "./store/gameStore";
import { useCareerStore } from "./store/careerStore";
import { useTrainingStore } from "./store/trainingStore";
import HomeScreen from "./components/HomeScreen";
import PenaltySpot from "./components/PenaltySpot";
import GameBoard3D from "./components/GameBoard3D";
import CareerBoard3D from "./components/CareerBoard3D";
import TrainingBoard3D from "./components/TrainingBoard3D";
import ScoreBoard from "./components/ScoreBoard";
import PitchBackground from "./components/PitchBackground";
import { getIsMuted, toggleMute } from "./utils/audio";

export default function App() {
  const { gamePhase, winner, players, startGame, resetGame, graphicsMode, matchId } =
    useGameStore();
  const { active: careerActive, rank, exitCareer } = useCareerStore();
  const { active: trainingActive, exit: exitTraining } = useTrainingStore();
  const inGame = gamePhase !== "menu" || careerActive || trainingActive;
  const [muted, setMuted] = useState(getIsMuted());

  const score = (index: number) => players[index].shots.filter((shot) => shot === "goal").length;

  const handleToggleMute = () => {
    const status = toggleMute();
    setMuted(status);
  };

  return (
    <main className={`app-shell relative w-full bg-slate-950 flex flex-col items-center font-sans select-none overflow-hidden`}>
      {/* Score board (2-player mode only) */}
      {gamePhase !== "menu" && !careerActive && (graphicsMode === "2d" || !winner) && (
        <div className={`match-scoreboard ${graphicsMode === "2d" ? "" : "is-overlay"}`}>
          <ScoreBoard />
        </div>
      )}

      {/* Main pitch */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden flex flex-col items-center">
        {careerActive ? (
          // A retry keeps the loaded scene; only a new rank needs a different keeper.
          <CareerBoard3D key={rank} />
        ) : trainingActive ? (
          <TrainingBoard3D />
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
          <div role="dialog" aria-modal="true" aria-label="Match finished" className={`match-dialog ${graphicsMode === "2d" ? "" : "is-finale"}`}>
            <p className="match-dialog-kicker">Winner</p>
            <h2 className="match-dialog-title">{players[winner - 1].name}</h2>
            <p className="match-dialog-score">{score(0)} – {score(1)}</p>
            <div className="match-dialog-actions">
              <button type="button" autoFocus onClick={() => startGame()} className="match-button is-primary">Play again</button>
              <button type="button" onClick={() => resetGame()} className="match-button">Home</button>
            </div>
          </div>
        )}
      </div>

      {inGame && <div className="absolute bottom-3 right-3 sm:bottom-6 sm:right-6 z-[60] flex items-center gap-3">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            aria-pressed={muted}
            title={muted ? "Unmute" : "Mute"}
            className="home-icon-button"
          >
            {muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
          </button>
          <button
            type="button"
            onClick={() => careerActive ? exitCareer() : trainingActive ? exitTraining() : resetGame()}
            aria-label="Exit to home"
            title="Exit"
            className="home-icon-button"
          >
            <LogOut size={21} />
          </button>
      </div>}
    </main>
  );
}
