import { useEffect, useState } from "react";
import { isOnFire } from "../utils/streak";

export function ShotResultText({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="absolute inset-x-0 top-3 sm:top-6 flex justify-center px-4 z-30 pointer-events-none">
      <h2 className="shot-result-text" role="status" aria-live="polite" aria-atomic="true">
        {message}
      </h2>
    </div>
  );
}

export function ReplayBadge() {
  return (
    <div className="shot-replay-frame" role="status">
      <span className="shot-replay-badge"><span aria-hidden="true" />REPLAY</span>
      <span className="shot-replay-skip">Tap or press OK to skip</span>
    </div>
  );
}

export function StreakBadge({ streak, className = "" }: { streak: number; className?: string }) {
  if (!isOnFire(streak)) return null;
  return (
    <div role="status" className={`shot-streak-badge ${className}`}>
      <span aria-hidden="true">🔥</span> {streak} in a row!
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
