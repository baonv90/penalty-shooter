import { useState } from "react";
import Penalty3D from "./Penalty3D";
import { ReplayBadge, ShotResultText, StreakBadge, WaterSplash } from "./ShotOverlays";
import { checkWinner, useGameStore } from "../store/gameStore";
import { useShotCycle } from "../hooks/useShotCycle";
import { useVoiceShoot } from "../hooks/useVoiceShoot";
import { isBigSave, resultLabel, toShotResult } from "../utils/shotResult";
import { goalStreak, isOnFire } from "../utils/streak";

const VOICE_PROMPTS = {
  aiming: "🎙️ Shout to pick a side!",
  height: "🎙️ Shout to pick the height!",
  timing: "🎙️ Shout to shoot!",
} as const;

export default function GameBoard3D() {
  const { difficulty, players, turn, gamePhase, setShooting, recordShot, matchId, shootMethod } =
    useGameStore();
  const currentPlayer = players[turn];
  const keeper = players[(turn + 1) % players.length]?.gkType ?? "human";
  const streak = goalStreak(currentPlayer.shots);
  const playing = gamePhase === "playing";
  const [resultMsg, setResultMsg] = useState("");
  const [splash, setSplash] = useState(0);

  const { phase, introActive, press, sceneProps } = useShotCycle({
    playing,
    difficulty,
    keeper,
    onResolved: (outcome, detail) => {
      setResultMsg(resultLabel(outcome, keeper));
      if (detail.attack === "water") setSplash((count) => count + 1);
    },
    // Show corner saves again, and the goal that wins the match.
    wantsReplay: (outcome, detail, shot) => {
      if (isBigSave(outcome, detail, shot.target[0])) return true;
      if (outcome !== "goal") return false;
      const shots = players.map((player, i) => (i === turn ? [...player.shots, "goal" as const] : player.shots));
      return checkWinner(shots[0], shots[1]) !== null;
    },
    onComplete: (outcome) => {
      setResultMsg("");
      recordShot(toShotResult(outcome), matchId);
    },
  });

  const handleInput = () => {
    if (phase === "timing") setShooting(true);
    press();
  };

  const voiceEnabled = shootMethod === "voice" && playing;
  const choosing = phase === "aiming" || phase === "height" || phase === "timing";
  const voiceStatus = useVoiceShoot(voiceEnabled, () => {
    // Shouting at a save must not skip its replay.
    if (!introActive && choosing) handleInput();
  });

  return (
    <div
      className="w-full h-full min-h-0 [container-type:size] flex flex-col items-center justify-center bg-slate-950 text-white select-none relative overflow-hidden"
      onClick={handleInput}
    >
      {/* Frame Game 3D */}
      <div className="w-full h-full min-h-0 relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center">
        <Penalty3D
          {...sceneProps}
          jerseyColor={currentPlayer?.jerseyColor || "bg-red-600"}
          players={players}
          turn={turn}
          gkType={keeper}
          onFire={isOnFire(streak)}
        />
        {introActive && <button type="button" onClick={event => { event.stopPropagation(); press(); }} className="absolute bottom-5 right-5 z-30 rounded-xl bg-slate-950/80 px-5 py-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-400">Skip entrance · OK / Enter</button>}

        {voiceEnabled && !introActive && choosing && (
          <div role="status" className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-slate-900/90 border border-green-500/50 text-green-400 font-bold rounded-full text-xs whitespace-nowrap pointer-events-none">
            {voiceStatus === "unavailable" ? "Microphone unavailable. Tap or press OK." : VOICE_PROMPTS[phase]}
          </div>
        )}

        {phase !== "replay" && <StreakBadge streak={streak} className="top-3" />}
        {splash > 0 && <WaterSplash key={splash} />}
        {phase === "replay" ? <ReplayBadge /> : <ShotResultText message={resultMsg} />}
      </div>
    </div>
  );
}
