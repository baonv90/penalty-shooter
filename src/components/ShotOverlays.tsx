import { useEffect, useState } from "react";
import { isOnFire } from "../utils/streak";
import type { ShotPhase } from "../hooks/useShotCycle";
import type { ShotOutcome } from "../utils/penaltyPhysics";

/** Colours the result by what it means for the player who took the shot. */
export type ResultTone = "goal" | "save" | "miss";

export function resultTone(outcome?: ShotOutcome): ResultTone {
  if (outcome === "goal") return "goal";
  return outcome === "save" || outcome === "burn" ? "save" : "miss";
}

export function ShotResultText({ message, tone, points }: { message: string; tone: ResultTone; points?: { value: number; note: string } }) {
  if (!message) return null;
  return (
    <div className="shot-result">
      <h2 key={message} className="shot-result-text" data-tone={tone} role="status" aria-live="polite" aria-atomic="true">
        <span className="sr-only">{message}</span>
        <span aria-hidden="true">
          {message.split("").map((letter, i) => (
            <span key={i} className="shot-result-letter" style={{ animationDelay: `${0.05 + i * 0.03}s` }}>{letter}</span>
          ))}
        </span>
      </h2>
      {points && (
        <p className="shot-points">+{points.value.toLocaleString()}{points.note && <span>{points.note}</span>}</p>
      )}
    </div>
  );
}

const STEPS = [
  { phase: "aiming", label: "Side" },
  { phase: "height", label: "Height" },
  { phase: "timing", label: "Strike on green" },
] as const;

/** Which of the three presses comes next. */
export function ShotSteps({ phase }: { phase: ShotPhase }) {
  const current = STEPS.findIndex((step) => step.phase === phase);
  if (current < 0) return null;
  return (
    <div className="shot-steps">
      <div role="status" aria-label={`Step ${current + 1} of 3: ${STEPS[current].label}`}>
        {STEPS.map(({ label }, i) => (
          <span key={label} className={`shot-step ${i === current ? "is-current" : i < current ? "is-done" : ""}`}>
            <b>{i + 1}</b>{label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Covers the cut to the next picture and says what it is; a new `id` plays it again. */
export function ShotWipe({ id, label, color }: { id: number; label: string; color?: string }) {
  return id ? <Wipe key={id} label={label} color={color} /> : null;
}

function Wipe(props: { label: string; color?: string }) {
  // The turn changes while the wipe is on screen; its text must not.
  const [{ label, color }] = useState(props);
  return (
    <div className="shot-wipe" aria-hidden="true">
      <span className="shot-wipe-band" />
      <strong>{color && <i className={color} />}{label}</strong>
    </div>
  );
}

export function ReplayBadge() {
  return (
    <div className="shot-replay-frame" role="status">
      <span className="shot-replay-badge"><span aria-hidden="true" />Replay</span>
      <span className="shot-replay-skip">Tap or press OK to skip</span>
    </div>
  );
}

export function StreakBadge({ streak }: { streak: number }) {
  if (!isOnFire(streak)) return null;
  return (
    <div role="status" className="shot-streak-badge">
      {streak} in a row
    </div>
  );
}

const DROPS = Array.from({ length: 14 }, (_, i) => ({
  left: (i * 37 + 9) % 100,
  top: (i * 53 + 6) % 78,
  size: 5 + ((i * 7) % 9),
  delay: (i % 5) * 0.06,
}));

/** Water thrown at the screen by Gyarados; remount it with a new key to play it again. */
export function WaterSplash() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 2100);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <div className="water-splash" aria-hidden="true">
      {DROPS.map((drop, i) => (
        <span
          key={i}
          style={{
            left: `${drop.left}%`,
            top: `${drop.top}%`,
            width: `${drop.size}vh`,
            height: `${drop.size * 1.15}vh`,
            animationDelay: `${drop.delay}s`,
          }}
        />
      ))}
    </div>
  );
}
