import { useEffect, useRef } from "react";
import { Lock } from "lucide-react";
import { CAREER_RANKS } from "../constants/careerConfig";
import { drawRewardBall, getKit, REWARD_KIND_LABEL, REWARDS, type Reward, type RewardBall } from "../constants/rewards";
import { useGameStore } from "../store/gameStore";
import { isInUse, isUnlocked, toggleReward, useRewardStore } from "../store/rewardStore";

function BallPreview({ ball }: { ball: RewardBall }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawRewardBall(ref.current, ball);
  }, [ball]);
  return <span className="reward-ball"><canvas ref={ref} /></span>;
}

function KitPreview({ color }: { color: string }) {
  const kit = getKit(color, 0);
  return (
    <svg viewBox="0 0 64 72" className="reward-kit" aria-hidden="true">
      <path d="M22 4 6 11l4 17 7-3v23h30V25l7 3 4-17L42 4c-4 6-16 6-20 0Z" fill={kit.jersey} stroke={kit.trim} strokeWidth="2" strokeLinejoin="round" />
      <path d="M18 50h28l2 18H35l-3-9-3 9H16Z" fill={kit.shorts} stroke={kit.trim} strokeWidth="1" />
    </svg>
  );
}

export function RewardPreview({ reward }: { reward: Reward }) {
  return (
    <span className="reward-preview" aria-hidden="true">
      {reward.kind === "ball" ? <BallPreview ball={reward.id} />
        : reward.kind === "kit" ? <KitPreview color={reward.id} />
        : <span className="reward-icon">{reward.icon}</span>}
    </span>
  );
}

const keeperName = (rank: number) => {
  const type = CAREER_RANKS[rank - 1].gkType;
  if (type === "human") return "the human";
  return type.charAt(0).toUpperCase() + type.slice(1);
};

/** The collection: what is unlocked, what is still to win, and who is using what. */
export default function Rewards() {
  const beaten = useRewardStore((state) => state.beaten);
  const ballType = useGameStore((state) => state.ballType);
  const players = useGameStore((state) => state.players);

  return (
    <ul className="reward-grid">
      {REWARDS.map((reward) => {
        const unlocked = isUnlocked(reward, beaten);
        const toggle = (player: number, label: string, name: string) => {
          const inUse = isInUse(reward, { ballType, players }, player);
          return (
            <button key={player} type="button" className="reward-use" aria-pressed={inUse} aria-label={`${reward.name}: ${name}`} onClick={() => toggleReward(reward, player)}>
              {label}
            </button>
          );
        };
        return (
          <li key={reward.rank} className={`reward-card ${unlocked ? "" : "is-locked"}`}>
            <RewardPreview reward={reward} />
            <span className="reward-kind">{REWARD_KIND_LABEL[reward.kind]}</span>
            <span className="reward-name">{reward.name}</span>
            {!unlocked ? (
              <span className="reward-locked"><Lock size={14} aria-hidden="true" /> Beat {keeperName(reward.rank)}</span>
            ) : reward.kind === "ball" ? (
              <span className="reward-actions">{toggle(0, ballType === reward.id ? "In use" : "Use", "both players")}</span>
            ) : (
              <span className="reward-actions">
                {players.map((player, i) => {
                  const name = player.name.trim() || `Player ${i + 1}`;
                  return toggle(i, name, name);
                })}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Shown when a Solo League rank is beaten for the first time. */
export function NewReward({ reward }: { reward: Reward }) {
  const ballType = useGameStore((state) => state.ballType);
  const players = useGameStore((state) => state.players);
  const inUse = isInUse(reward, { ballType, players }, 0);
  return (
    <div className="new-reward" role="status">
      <RewardPreview reward={reward} />
      <span className="new-reward-text">
        <span className="reward-kind">New {REWARD_KIND_LABEL[reward.kind].toLowerCase()} unlocked</span>
        <span className="reward-name">{reward.name}</span>
      </span>
      <button type="button" autoFocus className="reward-use" aria-pressed={inUse} onClick={() => toggleReward(reward, 0)}>
        {inUse ? "In use" : "Use it"}
      </button>
    </div>
  );
}
