import { useEffect, useMemo, useRef, useState } from "react";
import Penalty3D from "./Penalty3D";
import { resultTone, ShotResultText, ShotSteps, StreakBadge } from "./ShotOverlays";
import { useGameStore } from "../store/gameStore";
import { useTrainingStore } from "../store/trainingStore";
import { useShotCycle } from "../hooks/useShotCycle";
import { resultLabel } from "../utils/shotResult";
import { isOnFire, withStreakBonus } from "../utils/streak";
import { nextTargets, TRAINING_SECONDS, type TrainingTarget } from "../utils/trainingTargets";

const newSession = () => ({
  score: 0,
  hits: 0,
  shots: 0,
  streak: 0,
  targets: nextTargets([]) as TrainingTarget[],
});

/** Target practice against the clock, with nobody in goal. */
export default function TrainingBoard3D() {
  const player = useGameStore((state) => state.players[0]);
  const { best, exit, saveScore } = useTrainingStore();
  const [session, setSession] = useState(newSession);
  const [timeLeft, setTimeLeft] = useState(TRAINING_SECONDS);
  const [ready, setReady] = useState(false);
  const [resultMsg, setResultMsg] = useState("");
  const [newBest, setNewBest] = useState(false);
  const againRef = useRef<HTMLButtonElement>(null);
  const players = useMemo(() => [{ ...player, gkType: "human" as const }], [player]);

  const pointsFor = (targetId?: number) => {
    const target = session.targets.find(({ id }) => id === targetId);
    return target ? withStreakBonus(target.points, session.streak) : 0;
  };

  const { phase, introActive, press, reset, outcome, scored, sceneProps } = useShotCycle({
    playing: ready && timeLeft > 0,
    difficulty: "easy",
    resultTime: 900,
    onResolved: (outcome, detail) => {
      const points = pointsFor(detail.targetId);
      setResultMsg(points ? `+${points}` : outcome === "goal" ? "No target" : resultLabel(outcome));
    },
    onComplete: (_outcome, detail) => {
      setResultMsg("");
      const points = pointsFor(detail.targetId);
      setSession({
        score: session.score + points,
        hits: session.hits + (points ? 1 : 0),
        shots: session.shots + 1,
        streak: points ? session.streak + 1 : 0,
        targets: nextTargets(session.targets, detail.targetId),
      });
    },
  });

  // A shot taken before the whistle still counts.
  const finished = timeLeft <= 0 && phase !== "shooting" && phase !== "result";
  const running = ready && !introActive && timeLeft > 0;

  useEffect(() => {
    if (!running) return;
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(1, (now - previous) / 1000);
      previous = now;
      // Time spent in a hidden tab does not count.
      if (!document.hidden) setTimeLeft((left) => Math.max(0, left - elapsed));
    }, 200);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (!finished) return;
    setNewBest(session.score > best);
    saveScore(session.score);
    againRef.current?.focus();
    // Runs once per session, when the clock and the last shot are both done.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const playAgain = () => {
    reset();
    setSession(newSession());
    setTimeLeft(TRAINING_SECONDS);
  };

  return (
    <div className="broadcast" onClick={press}>
        <Penalty3D
          {...sceneProps}
          jerseyColor={player.jerseyColor}
          players={players}
          gkType="human"
          keeperless
          finale={finished ? (session.hits > 0 ? "win" : "lose") : undefined}
          targets={session.targets}
          stadiumId="home-ground"
          onFire={isOnFire(session.streak)}
          onSceneReady={() => setReady(true)}
        />
        <div className="broadcast-shade" />
        {introActive ? (
          <button type="button" onClick={(event) => { event.stopPropagation(); press(); }} className="skip-intro">Skip entrance</button>
        ) : (
          <div className={`hud-bar is-centered ${finished ? "is-result" : ""}`}>
            <div className="hud-panel"><div className="hud-figure"><span className="hud-label">Time</span><strong className={`hud-value ${timeLeft <= 10 ? "is-low" : ""}`}>{Math.ceil(timeLeft)}</strong></div></div>
            <div className="hud-panel is-key"><div className="hud-figure"><span className="hud-label">Score</span><strong className="hud-value">{session.score + (scored && resultMsg.startsWith("+") ? Number(resultMsg.slice(1)) : 0)}</strong></div></div>
            <div className="hud-panel"><div className="hud-figure"><span className="hud-label">Best</span><strong className="hud-value">{best}</strong></div></div>
          </div>
        )}
        {running && <ShotSteps phase={phase} />}
        <StreakBadge streak={session.streak} />
        <ShotResultText message={finished ? "" : resultMsg} tone={resultMsg.startsWith("+") ? "goal" : outcome === "goal" ? "save" : resultTone(outcome)} />

      {finished && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Training finished"
          className="match-dialog is-finale"
          onClick={(event) => event.stopPropagation()}
        >
          <h2 className="match-dialog-title">Time's up!</h2>
          <p className="match-dialog-score">{session.score}</p>
          <p className="match-dialog-note">
            {session.hits} {session.hits === 1 ? "target" : "targets"} hit from {session.shots} {session.shots === 1 ? "shot" : "shots"}
          </p>
          <p className="match-dialog-note">{newBest ? "New best score!" : `Best: ${best}`}</p>
          <div className="match-dialog-actions">
            <button ref={againRef} type="button" onClick={playAgain} className="match-button is-primary">Play again</button>
            <button type="button" onClick={exit} className="match-button">Home</button>
          </div>
        </div>
      )}
    </div>
  );
}
