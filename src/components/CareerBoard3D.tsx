import { useState, useEffect } from "react";
import Penalty3D from "./Penalty3D";
import { NewReward } from "./Rewards";
import KeeperIcon from "./KeeperIcon";
import { ReplayBadge, resultTone, ShotResultText, ShotSteps, ShotWipe, StreakBadge, WaterSplash } from "./ShotOverlays";
import { useShotCycle } from "../hooks/useShotCycle";
import { isBigSave, resultLabel, toShotResult } from "../utils/shotResult";
import { isOnFire, withStreakBonus } from "../utils/streak";
import { useCareerStore } from "../store/careerStore";
import {
  getRankConfig,
  TOTAL_RANKS,
  calcGoalScore,
  getSpecialChance,
  calcRoundBonus,
} from "../constants/careerConfig";
import type { Player } from "../store/gameStore";
import { AVAILABLE_COLORS, useGameStore } from "../store/gameStore";

export default function CareerBoard3D() {
  const {
    rank,
    lives,
    streak,
    newReward,
    score,
    roundScore,
    roundShots,
    roundPhase,
    playerName,
    recordCareerShot,
    continueAfterRound,
    exitCareer,
  } = useCareerStore();

  const cfg = getRankConfig(rank);
  // Play in Player 1's look, so rewards can be worn here too.
  const { jerseyColor, celebration } = useGameStore((state) => state.players[0]);

  const mockPlayers: Player[] = [
    {
      id: 1,
      name: playerName,
      jerseyColor,
      celebration,
      shots: [],
      gkType: "human",
    },
    {
      id: 2,
      name: cfg.label,
      jerseyColor: AVAILABLE_COLORS.find((color) => color !== jerseyColor)!,
      shots: [],
      gkType: cfg.gkType,
    },
  ];

  const [resultMsg, setResultMsg] = useState("");
  const [splash, setSplash] = useState(0);
  const [pointsPop, setPointsPop] = useState<{
    pts: number;
    tier: string;
    key: number;
  } | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [showFlavour, setShowFlavour] = useState(true);

  useEffect(() => {
    setShowFlavour(true);
    const t = setTimeout(() => setShowFlavour(false), 10000);
    return () => clearTimeout(t);
  }, [rank]);

  const { phase, introActive, press, wipe, outcome, scored, sceneProps } = useShotCycle({
    playing: roundPhase === "playing",
    difficulty: cfg.difficulty,
    keeper: cfg.gkType,
    wipes: true,
    onResolved: (outcome, detail, shot) => {
      setResultMsg(resultLabel(outcome, cfg.gkType));
      if (detail.attack === "water") setSplash((count) => count + 1);
      if (outcome === "goal")
        setPointsPop({
          pts: withStreakBonus(calcGoalScore(rank, shot.quality), streak),
          tier: isOnFire(streak) ? "Streak bonus" : "",
          key: Date.now(),
        });
    },
    // Show corner saves again, and a last-kick goal that wins the round.
    wantsReplay: (outcome, detail, shot) => {
      if (isBigSave(outcome, detail, shot.target[0])) return true;
      const scored = roundShots.filter((result) => result === "goal").length;
      return (
        outcome === "goal" &&
        scored + 1 === cfg.requiredGoals &&
        roundShots.length + 1 === cfg.shotsPerRound
      );
    },
    onComplete: (outcome, _detail, shot) => {
      setResultMsg("");
      setPointsPop(null);
      recordCareerShot(toShotResult(outcome), shot.quality);
    },
  });

  // Auto-continue countdown after roundResult (both pass and fail/retry)
  useEffect(() => {
    if (roundPhase !== "roundResult") {
      setCountdown(null);
      return;
    }
    // Leave time to look at a new reward and put it on.
    let n = newReward ? 8 : 3;
    setCountdown(n);
    const tick = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(tick);
        continueAfterRound();
        setCountdown(null);
        return;
      }
      setCountdown(n);
    }, 800);
    return () => clearInterval(tick);
  }, [roundPhase, continueAfterRound, newReward]);

  const shownShots = scored ? [...roundShots, toShotResult(scored)] : roundShots;
  const goals = shownShots.filter((s) => s === "goal").length;
  const passed = goals >= cfg.requiredGoals;
  const taken = outcome ? [...roundShots, toShotResult(outcome)] : roundShots;
  const left = cfg.shotsPerRound - taken.length;
  const roundOver = left <= 0 || taken.filter((shot) => shot === "goal").length + left < cfg.requiredGoals;
  const nextCfg = rank < TOTAL_RANKS ? getRankConfig(rank + 1) : null;

  return (
    <div className={`broadcast ${phase === "replay" ? "is-replaying" : ""}`} onClick={press}>
      <div className={`hud-bar ${roundPhase === "playing" ? "" : "is-result"}`}>
        <div className="hud-panel">
          <span className="hud-badge"><KeeperIcon type={cfg.gkType} size={30} /></span>
          <div className="hud-figure">
            <span className="hud-label">Rank {rank}/{TOTAL_RANKS}</span>
            <span className="hud-value">{cfg.label}</span>
          </div>
        </div>
        <div className="hud-panel">
          <div className="hud-figure">
            <div className="hud-pips" role="group" aria-label="Shots this round">
              {Array.from({ length: cfg.shotsPerRound }, (_, i) => {
                const shot = shownShots[i];
                const state = shot === "goal" ? "goal" : shot ? "miss" : "pending";
                return (
                  <span key={i} role="img" aria-label={`Shot ${i + 1}: ${shot ? state : "not taken"}`}
                    className={`scoreboard-shot is-${state} ${i === roundShots.length && !scored ? "is-current" : ""}`}>
                    {state === "goal" ? "✓" : state === "miss" ? "×" : ""}
                  </span>
                );
              })}
            </div>
            <span className="hud-label">{goals}/{cfg.requiredGoals} goals<span className="hud-long"> to advance</span></span>
          </div>
        </div>
        <div className="hud-panel">
          <div className="hud-figure">
            <span className="hud-label">Score</span>
            <span className="hud-value">{(score + (roundPhase === "playing" ? roundScore + (scored === "goal" ? pointsPop?.pts ?? 0 : 0) : 0)).toLocaleString()}</span>
          </div>
          <div className="hud-figure" role="img" aria-label={`${lives} ${lives === 1 ? "life" : "lives"} left`}>
            <span className="hud-label">Lives</span>
            <span className="hud-value hud-lives">
              {Array.from({ length: 3 }, (_, i) => <span key={i} className={i < lives ? "is-left" : ""}>♥</span>)}
            </span>
          </div>
        </div>
      </div>

        <Penalty3D
          {...sceneProps}
          jerseyColor={jerseyColor}
          players={mockPlayers}
          gkType={cfg.gkType}
          onFire={isOnFire(streak) && roundPhase === "playing"}
          finale={roundPhase === "playing" ? undefined : roundPhase === "victory" || (roundPhase === "roundResult" && passed) ? "win" : "lose"}
          destroyChanceOverride={getSpecialChance(rank)}
        />
        <div className="broadcast-shade" />
        {showFlavour && cfg.gkType !== "human" && phase !== "replay" && (
          <div className="absolute bottom-[124px] sm:bottom-[84px] left-4 right-4 sm:right-auto sm:max-w-sm z-30 pointer-events-none">
            <div className="career-flavour-banner">
              <div className="flex items-center gap-3">
                <span className="text-yellow-300"><KeeperIcon type={cfg.gkType} size={32} /></span>
                <div className="min-w-0">
                  <div className="text-lg font-bold text-yellow-300">
                    Rank {rank} · {cfg.label}
                  </div>
                  <div className="hud-value">
                    {cfg.gkType.charAt(0).toUpperCase() + cfg.gkType.slice(1)}
                  </div>
                </div>
              </div>
              <p className="text-xl text-slate-100 mt-2 leading-snug">
                {cfg.flavour}
              </p>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-lg font-bold text-slate-300">
                  Special chance
                </span>
                <span className="text-xl font-bold text-red-300 tabular-nums">
                  {Math.round(getSpecialChance(rank) * 100)}%
                </span>
              </div>
            </div>
          </div>
        )}
        {roundPhase === "playing" && !introActive && <ShotSteps phase={phase} />}
        {introActive && <button type="button" onClick={(event) => { event.stopPropagation(); press(); }} className="skip-intro">Skip entrance</button>}
        {splash > 0 && <WaterSplash key={splash} />}
        {phase !== "replay" && <StreakBadge streak={streak} />}
        {phase === "replay" ? <ReplayBadge /> : <ShotResultText message={roundPhase === "playing" ? resultMsg : ""} tone={resultTone(outcome)} points={pointsPop ? { value: pointsPop.pts, note: pointsPop.tier } : undefined} />}
        <ShotWipe id={wipe.id} label={wipe.to === "replay" ? "Replay" : roundOver ? "Full time" : `Shot ${roundShots.length + 2} of ${cfg.shotsPerRound}`} />

      {/* Round result / Victory / Gameover overlay */}
      {roundPhase !== "playing" && (
        <div
          className="match-dialog is-finale"
          onClick={(e) => e.stopPropagation()}
        >
          {roundPhase === "victory" && (
            <>
              <h2 className="match-dialog-title is-close">
                LEGEND!
              </h2>
              <p className="match-dialog-note">
                You defeated all {TOTAL_RANKS} keepers — including Mewtwo!
              </p>
              <p className="match-dialog-score">
                {score.toLocaleString()} pts
              </p>
              {newReward && <NewReward reward={newReward} />}
              <button
                type="button"
                onClick={exitCareer}
                className="match-button is-primary"
              >
                Back to home
              </button>
            </>
          )}

          {roundPhase === "gameover" && (
            <>
              <h2 className="match-dialog-title is-poor">
                GAME OVER
              </h2>
              <p className="match-dialog-note">
                You reached{" "}
                <span className="text-white font-bold">
                  Rank {rank} — {cfg.label}
                </span>
              </p>
              <p className="match-dialog-score">
                {score.toLocaleString()} pts
              </p>
              <button
                type="button"
                onClick={exitCareer}
                className="match-button is-primary"
              >
                Back to home
              </button>
            </>
          )}

          {roundPhase === "roundResult" && (
            <>
              {passed ? (
                <>
                  <h2 className="match-dialog-title is-good">
                    Rank up
                  </h2>
                  <p className="match-dialog-next">
                    {nextCfg && <KeeperIcon type={nextCfg.gkType} size={34} />}
                    <span>{nextCfg ? `Next: ${nextCfg.label}` : "Legend"}</span>
                  </p>
                  <p className="match-dialog-score">
                    {score.toLocaleString()}
                    <small>+{calcRoundBonus(rank, goals, cfg.shotsPerRound).toLocaleString()} {goals === cfg.shotsPerRound ? "perfect bonus" : "bonus"}</small>
                  </p>
                  {newReward && <NewReward reward={newReward} />}
                </>
              ) : (
                <>
                  <h2 className="match-dialog-title is-poor">
                    FAILED
                  </h2>
                  <p className="text-xl text-slate-300 tabular-nums">
                    <span className="text-red-400 font-black">{goals}</span>
                    <span className="text-slate-500">/</span>
                    <span className="text-white font-black">
                      {cfg.requiredGoals}
                    </span>
                    <span className="text-sm text-slate-400 ml-2">
                      goals needed
                    </span>
                  </p>
                  <div className="text-2xl tracking-widest">
                    {Array.from({ length: 3 }, (_, i) => (
                      <span
                        key={i}
                        style={{ color: i < lives ? "#ef4444" : "#334155" }}
                      >
                        ♥
                      </span>
                    ))}
                  </div>
                  <p className="match-dialog-score">
                    {score.toLocaleString()}
                  </p>
                </>
              )}
              {countdown !== null && newReward && (
                <p className="text-lg font-black text-slate-300 tabular-nums">
                  Next round in {countdown}
                </p>
              )}
              {countdown !== null && !newReward && (
                <div className="flex flex-col items-center gap-1 mt-3">
                  <span className="text-lg font-bold text-slate-200">
                    {passed ? "Next round in" : "Retry in"}
                  </span>
                  <span
                    key={countdown}
                    className="career-countdown-digit tabular-nums"
                  >
                    {countdown}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
