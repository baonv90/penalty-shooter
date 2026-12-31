import { useEffect, useState } from "react";
import Penalty3D from "./Penalty3D";
import { ReplayBadge, resultTone, ShotResultText, ShotSteps, ShotWipe, StreakBadge, WaterSplash } from "./ShotOverlays";
import { checkWinner, useGameStore, type ShotResult } from "../store/gameStore";
import { useShotCycle } from "../hooks/useShotCycle";
import { useVoiceShoot } from "../hooks/useVoiceShoot";
import { isBigSave, resultLabel, toShotResult } from "../utils/shotResult";
import { goalStreak, isOnFire } from "../utils/streak";

const VOICE_PROMPTS = {
  aiming: "Shout to pick a side!",
  height: "Shout to pick the height!",
  timing: "Shout to shoot!",
} as const;

export default function GameBoard3D() {
  const { difficulty, players, turn, gamePhase, setShooting, recordShot, setLiveShot, winner, matchId, shootMethod } =
    useGameStore();
  const currentPlayer = players[turn];
  const keeper = players[(turn + 1) % players.length]?.gkType ?? "human";
  const streak = goalStreak(currentPlayer.shots);
  const playing = gamePhase === "playing";
  const [resultMsg, setResultMsg] = useState("");
  const [splash, setSplash] = useState(0);

  const decides = (result: ShotResult) => {
    const shots = players.map((player, i) => (i === turn ? [...player.shots, result] : player.shots));
    return checkWinner(shots[0], shots[1]) !== null;
  };

  const { phase, introActive, press, wipe, outcome, scored, sceneProps } = useShotCycle({
    playing,
    difficulty,
    keeper,
    wipes: true,
    onResolved: (outcome, detail) => {
      setResultMsg(resultLabel(outcome, keeper));
      if (detail.attack === "water") setSplash((count) => count + 1);
    },
    // Show corner saves again, and the goal that wins the match.
    wantsReplay: (outcome, detail, shot) => {
      if (isBigSave(outcome, detail, shot.target[0])) return true;
      return outcome === "goal" && decides("goal");
    },
    onComplete: (outcome) => {
      setResultMsg("");
      recordShot(toShotResult(outcome), matchId);
    },
  });

  useEffect(() => {
    setLiveShot(scored ? toShotResult(scored) : null);
  }, [scored, setLiveShot]);

  const next = players[(turn + 1) % players.length];
  const over = outcome !== undefined && decides(toShotResult(outcome));
  // At the end the scene turns to the winner.
  const star = winner ? winner - 1 : turn;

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
    <div className={`broadcast ${phase === "replay" ? "is-replaying" : ""}`} onClick={handleInput}>
        <Penalty3D
          {...sceneProps}
          jerseyColor={players[star]?.jerseyColor || "bg-red-600"}
          players={players}
          turn={star as 0 | 1}
          finale={winner ? "win" : undefined}
          gkType={keeper}
          onFire={isOnFire(streak)}
        />
        <div className="broadcast-shade" />
        {introActive && <button type="button" onClick={(event) => { event.stopPropagation(); press(); }} className="skip-intro">Skip entrance</button>}
        {voiceEnabled && !introActive && choosing && (
          <div role="status" className="voice-prompt">
            {voiceStatus === "unavailable" ? "Microphone unavailable. Tap or press OK." : VOICE_PROMPTS[phase]}
          </div>
        )}
        {playing && !introActive && <ShotSteps phase={phase} />}
        {phase !== "replay" && <StreakBadge streak={streak} />}
        {splash > 0 && <WaterSplash key={splash} />}
        {phase === "replay" ? <ReplayBadge /> : <ShotResultText message={resultMsg} tone={resultTone(outcome)} />}
        <ShotWipe id={wipe.id} label={wipe.to === "replay" ? "Replay" : over ? "Full time" : `${next.name.trim() || "Next"} to shoot`}
          color={wipe.to === "replay" || over ? undefined : next.jerseyColor} />
    </div>
  );
}
