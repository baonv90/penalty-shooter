import { useEffect, useMemo, useRef, useState } from "react";
import Penalty3D from "./Penalty3D";
import { ShotResultText, StreakBadge } from "./ShotOverlays";
import { useGameStore } from "../store/gameStore";
import { useTrainingStore } from "../store/trainingStore";
import { useShotCycle } from "../hooks/useShotCycle";
import { resultLabel } from "../utils/shotResult";
import { isOnFire, withStreakBonus } from "../utils/streak";
import { nextTargets, TRAINING_SECONDS, type TrainingTarget } from "../utils/trainingTargets";

const HINTS = {
  aiming: "1. Pick a side",
  height: "2. Pick the height",
  timing: "3. Shoot when the ring is green",
} as const;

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

  const { phase, introActive, press, reset, sceneProps } = useShotCycle({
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

  const choosing = phase === "aiming" || phase === "height" || phase === "timing";

  return (
    <div
      className="w-full h-full min-h-0 flex flex-col items-center justify-center bg-slate-950 text-white select-none relative overflow-hidden"
      onClick={press}
    >
      <div className="w-full h-full min-h-0 relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center">
        <Penalty3D
          {...sceneProps}
          jerseyColor={player.jerseyColor}
          players={players}
          gkType="human"
          keeperless
          targets={session.targets}
          stadiumId="home-ground"
          onFire={isOnFire(session.streak)}
          onSceneReady={() => setReady(true)}
        />
        {introActive ? (
          <button type="button" onClick={(event) => { event.stopPropagation(); press(); }} className="absolute bottom-5 right-5 z-30 rounded-xl bg-slate-950/80 px-5 py-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-400">Skip entrance · OK / Enter</button>
        ) : (
          <div className="training-hud">
            <div><span>Time</span><strong className={timeLeft <= 10 ? "text-red-400" : ""}>{Math.ceil(timeLeft)}</strong></div>
            <div><span>Score</span><strong className="text-yellow-300">{session.score}</strong></div>
            <div><span>Best</span><strong>{best}</strong></div>
          </div>
        )}
        {running && choosing && <div className="training-hint"><span>{HINTS[phase]}</span></div>}
        <StreakBadge streak={session.streak} className="top-24" />
        {resultMsg && <div className="absolute inset-x-0 top-20 z-30"><ShotResultText message={resultMsg} /></div>}
      </div>

      {finished && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Training finished"
          className="absolute inset-0 z-[70] flex flex-col items-center justify-center bg-slate-950/85 p-6 text-center"
          onClick={(event) => event.stopPropagation()}
        >
          <h2 className="text-4xl font-black mb-2">Time's up!</h2>
          <p className="text-6xl font-black text-yellow-300 tabular-nums mb-2">{session.score}</p>
          <p className="text-lg text-slate-200 mb-8">
            {session.hits} {session.hits === 1 ? "target" : "targets"} hit from {session.shots} {session.shots === 1 ? "shot" : "shots"}
            {" · "}
            {newBest ? "New best score!" : `Best ${best}`}
          </p>
          <div className="flex flex-col sm:flex-row w-full max-w-md">
            <button ref={againRef} type="button" onClick={playAgain} className="flex-1 m-2 py-4 bg-green-600 hover:bg-green-500 text-white font-black rounded-full text-xl focus-visible:outline focus-visible:outline-4 focus-visible:outline-white">Play again</button>
            <button type="button" onClick={exit} className="flex-1 m-2 py-4 bg-slate-700 hover:bg-slate-600 text-white font-black rounded-full text-xl focus-visible:outline focus-visible:outline-4 focus-visible:outline-white">Home</button>
          </div>
        </div>
      )}
    </div>
  );
}
