import { useState, useEffect } from "react";
import Penalty3D from "./Penalty3D";
import { NewReward } from "./Rewards";
import { ReplayBadge, ShotResultText, StreakBadge, WaterSplash } from "./ShotOverlays";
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

  const { phase, press, sceneProps } = useShotCycle({
    playing: roundPhase === "playing",
    difficulty: cfg.difficulty,
    keeper: cfg.gkType,
    onResolved: (outcome, detail, shot) => {
      setResultMsg(resultLabel(outcome, cfg.gkType));
      if (detail.attack === "water") setSplash((count) => count + 1);
      if (outcome === "goal")
        setPointsPop({
          pts: withStreakBonus(calcGoalScore(rank, shot.quality), streak),
          tier: isOnFire(streak) ? "STREAK BONUS" : "",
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

  const goals = roundShots.filter((s) => s === "goal").length;
  const passed = goals >= cfg.requiredGoals;
  const nextCfg = rank < TOTAL_RANKS ? getRankConfig(rank + 1) : null;

  return (
    <div
      className="w-full h-full min-h-0 flex flex-col items-center justify-center bg-slate-950 text-white select-none relative overflow-hidden"
      onClick={press}
    >
      {/* Career HUD */}
      <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none">
        {/* Top row: rank badge | score | lives */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-gradient-to-b from-slate-950/95 to-slate-950/70 backdrop-blur-sm border-b border-slate-800/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-2xl sm:text-3xl drop-shadow-[0_0_8px_rgba(0,0,0,0.6)]">
              {cfg.badge}
            </span>
            <div className="min-w-0">
              <div className="text-[9px] font-black tracking-widest text-yellow-400/80 leading-none">
                RANK {rank}/{TOTAL_RANKS}
              </div>
              <div className="text-sm sm:text-base font-black text-white leading-tight truncate">
                {cfg.label}
              </div>
            </div>
          </div>

          <div className="text-center shrink-0">
            <div className="text-[9px] font-black tracking-widest text-slate-400 leading-none">
              SCORE
              {roundScore > 0 && roundPhase === "playing" ? (
                <span className="text-green-400">
                  {" "}
                  +{roundScore.toLocaleString()}
                </span>
              ) : null}
            </div>
            <div className="text-base sm:text-lg font-black text-yellow-300 leading-tight tabular-nums drop-shadow-[0_0_8px_rgba(250,204,21,0.4)]">
              {(
                score + (roundPhase === "playing" ? roundScore : 0)
              ).toLocaleString()}
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[9px] font-black tracking-widest text-slate-400 leading-none">
              LIVES
            </div>
            <div className="text-base sm:text-lg leading-tight tracking-wider">
              {Array.from({ length: 3 }, (_, i) => (
                <span
                  key={i}
                  style={{
                    color: i < lives ? "#ef4444" : "#334155",
                    filter:
                      i < lives
                        ? "drop-shadow(0 0 4px rgba(239,68,68,0.5))"
                        : "none",
                  }}
                >
                  ♥
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Second row: shot dots + goals needed */}
        <div className="flex items-center justify-center gap-3 sm:gap-4 px-4 py-1.5 bg-slate-950/60 backdrop-blur-sm">
          {/* Shot dots */}
          <div className="flex items-center gap-1.5">
            {Array.from({ length: cfg.shotsPerRound }, (_, i) => {
              const shot = roundShots[i];
              const isGoal = shot === "goal";
              const isMiss = shot && shot !== "goal";
              return (
                <span
                  key={i}
                  className="inline-block rounded-full border-2 transition-all"
                  style={{
                    width: 12,
                    height: 12,
                    borderColor: isGoal
                      ? "#22c55e"
                      : isMiss
                        ? "#ef4444"
                        : "#64748b",
                    background: isGoal
                      ? "#22c55e"
                      : isMiss
                        ? "#ef4444"
                        : "transparent",
                    boxShadow: isGoal ? "0 0 6px rgba(34,197,94,0.6)" : "none",
                  }}
                />
              );
            })}
          </div>

          <span className="text-[10px] sm:text-xs font-black tracking-widest text-slate-300">
            <span className="text-green-400 tabular-nums">{goals}</span>
            <span className="text-slate-500">/</span>
            <span className="text-white tabular-nums">{cfg.requiredGoals}</span>
            <span className="ml-1 text-slate-400">GOALS TO ADVANCE</span>
          </span>
        </div>
      </div>

      {/* 3D Scene */}
      <div className="w-full h-full min-h-0 relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center">
        <Penalty3D
          {...sceneProps}
          jerseyColor={jerseyColor}
          players={mockPlayers}
          gkType={cfg.gkType}
          onFire={isOnFire(streak)}
          destroyChanceOverride={getSpecialChance(rank)}
        />
        {showFlavour && cfg.gkType !== "human" && (
          <div className="absolute bottom-5 left-5 right-5 sm:right-auto sm:max-w-sm z-30 pointer-events-none">
            <div className="career-flavour-banner">
              <div className="flex items-center gap-3">
                <span className="text-3xl drop-shadow-[0_0_8px_rgba(0,0,0,0.6)]">
                  {cfg.badge}
                </span>
                <div className="min-w-0">
                  <div className="text-[9px] font-black tracking-widest text-yellow-400">
                    RANK {rank} · {cfg.label.toUpperCase()}
                  </div>
                  <div className="text-sm font-black text-white leading-tight">
                    {cfg.gkType.charAt(0).toUpperCase() + cfg.gkType.slice(1)}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-200 mt-2 leading-snug">
                {cfg.flavour}
              </p>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[9px] font-black tracking-widest text-slate-400">
                  SPECIAL CHANCE
                </span>
                <span className="text-xs font-black text-red-300 tabular-nums">
                  {Math.round(getSpecialChance(rank) * 100)}%
                </span>
              </div>
            </div>
          </div>
        )}
        {splash > 0 && <WaterSplash key={splash} />}
        {phase !== "replay" && <StreakBadge streak={streak} className="top-24" />}
        {phase === "replay" ? <ReplayBadge /> : <ShotResultText message={resultMsg} />}
        {pointsPop && phase !== "replay" && (
          <div className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none">
            <div key={pointsPop.key} className="career-points-pop">
              +{pointsPop.pts.toLocaleString()}
              {pointsPop.tier && (
                <span className="career-points-tier">{pointsPop.tier}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Round result / Victory / Gameover overlay */}
      {roundPhase !== "playing" && (
        <div
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-sm p-6 gap-5"
          onClick={(e) => e.stopPropagation()}
        >
          {roundPhase === "victory" && (
            <>
              <div
                className="text-6xl"
                style={{ animation: "bounce 1s infinite" }}
              >
                🏆
              </div>
              <h2 className="text-4xl font-black text-yellow-400 text-center uppercase tracking-wide drop-shadow-[0_0_20px_rgba(250,204,21,0.6)]">
                LEGEND!
              </h2>
              <p className="text-slate-300 text-center max-w-xs">
                You defeated all {TOTAL_RANKS} keepers — including Mewtwo!
              </p>
              <p className="text-3xl font-black text-yellow-300 tabular-nums">
                {score.toLocaleString()} pts
              </p>
              {newReward && <NewReward reward={newReward} />}
              <button
                type="button"
                onClick={exitCareer}
                className="py-4 px-10 bg-gradient-to-b from-yellow-400 to-yellow-600 text-slate-900 font-black rounded-full text-xl shadow-[0_6px_0_#92400e] hover:brightness-110 active:translate-y-1 active:shadow-[0_0_0_#92400e] transition-all"
              >
                🏠 Back to Home
              </button>
            </>
          )}

          {roundPhase === "gameover" && (
            <>
              <div className="text-6xl">💀</div>
              <h2 className="text-4xl font-black text-red-400 text-center uppercase tracking-wide">
                GAME OVER
              </h2>
              <p className="text-slate-300 text-center">
                You reached{" "}
                <span className="text-white font-bold">
                  {cfg.badge} Rank {rank} — {cfg.label}
                </span>
              </p>
              <p className="text-3xl font-black text-white tabular-nums">
                {score.toLocaleString()} pts
              </p>
              <button
                type="button"
                onClick={exitCareer}
                className="py-4 px-10 bg-gradient-to-b from-green-500 to-green-700 text-white font-black rounded-full text-xl shadow-[0_6px_0_#166534] hover:brightness-110 active:translate-y-1 active:shadow-[0_0_0_#166534] transition-all"
              >
                🏠 Back to Home
              </button>
            </>
          )}

          {roundPhase === "roundResult" && (
            <>
              {passed ? (
                <>
                  <h2 className="text-4xl sm:text-5xl font-black text-green-400 text-center uppercase tracking-wider drop-shadow-[0_0_20px_rgba(34,197,94,0.5)]">
                    RANK UP
                  </h2>
                  <div className={`flex items-center gap-4 sm:gap-6 ${newReward ? "rank-up-with-reward" : ""}`}>
                    <span className="career-rank-badge opacity-50">
                      {cfg.badge}
                    </span>
                    <div className="flex flex-col items-center gap-1">
                      <span className="career-rank-arrow">→</span>
                      <span className="text-base sm:text-xl font-black text-yellow-300 tabular-nums drop-shadow-[0_0_10px_rgba(250,204,21,0.6)]">
                        +
                        {calcRoundBonus(
                          rank,
                          goals,
                          cfg.shotsPerRound,
                        ).toLocaleString()}
                      </span>
                      <span className="text-[9px] font-black tracking-widest text-green-400">
                        {goals === cfg.shotsPerRound
                          ? "PERFECT BONUS"
                          : "BONUS"}
                      </span>
                    </div>
                    <span className="career-rank-badge">
                      {nextCfg ? nextCfg.badge : "🏆"}
                    </span>
                  </div>
                  <p className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide">
                    {nextCfg ? nextCfg.label : "Legend"}
                  </p>
                  <p className="text-3xl sm:text-4xl font-black text-yellow-300 tabular-nums">
                    {score.toLocaleString()}
                  </p>
                  {newReward && <NewReward reward={newReward} />}
                </>
              ) : (
                <>
                  <h2 className="text-4xl sm:text-5xl font-black text-red-400 text-center uppercase tracking-wider">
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
                  <p className="text-2xl font-black text-yellow-300 tabular-nums">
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
                  <span className="text-[11px] font-black tracking-[0.3em] text-slate-400 uppercase">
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
