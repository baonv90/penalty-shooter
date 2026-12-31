import { Trophy } from "lucide-react";
import { useCareerStore } from "../store/careerStore";
import { TOTAL_RANKS } from "../constants/careerConfig";

export default function Leaderboard() {
  const leaderboard = useCareerStore((s) => s.leaderboard);

  if (leaderboard.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-400">
        <Trophy size={48} aria-hidden="true" />
        <p className="font-bold text-2xl">No scores yet</p>
        <p className="text-lg">Complete a Solo League run to appear here.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 py-2">
      {leaderboard.map((entry, i) => {
        const isLegend = entry.maxRank >= TOTAL_RANKS;
        return (
          <div
            key={i}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl ${
              i === 0
                ? "bg-yellow-400/10 border border-yellow-400/30"
                : "bg-slate-800/60 border border-slate-700/40"
            }`}
          >
            <span className="text-xl font-black w-7 text-center" style={{ color: i === 0 ? "#fbbf24" : i === 1 ? "#94a3b8" : i === 2 ? "#cd7c3a" : "#64748b" }}>
              {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}.`}
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-white truncate">
                {entry.name}
                {isLegend && <span className="ml-2 text-yellow-400 text-base font-black">Legend</span>}
              </p>
              <p className="text-base text-slate-300">
                Rank {entry.maxRank}/{TOTAL_RANKS} · {entry.rankLabel} · {entry.date}
              </p>
            </div>
            <span className="text-base font-black text-yellow-300 tabular-nums">
              {entry.score.toLocaleString()}
            </span>
          </div>
        );
      })}
    </div>
  );
}
