export type RewardBall = "duck" | "ghost" | "thunder";
export type Celebration = "jump" | "pump" | "flip";

interface RewardBase {
  /** The Solo League rank that has to be beaten. */
  rank: number;
  name: string;
}
export type Reward = RewardBase &
  (
    | { kind: "ball"; id: RewardBall }
    | { kind: "kit"; id: string }
    | { kind: "celebration"; id: Celebration; icon: string }
  );

/** One reward for each Solo League rank. Kit ids are the Tailwind colour used for the shirt. */
export const REWARDS: Reward[] = [
  { rank: 1, kind: "ball", id: "duck", name: "Duck ball" },
  { rank: 2, kind: "celebration", id: "pump", name: "Fist pump", icon: "✊" },
  { rank: 3, kind: "kit", id: "bg-teal-500", name: "Wave kit" },
  { rank: 4, kind: "ball", id: "ghost", name: "Ghost ball" },
  { rank: 5, kind: "kit", id: "bg-orange-500", name: "Flame kit" },
  { rank: 6, kind: "celebration", id: "flip", name: "Backflip", icon: "🤸" },
  { rank: 7, kind: "ball", id: "thunder", name: "Thunder ball" },
  { rank: 8, kind: "kit", id: "bg-yellow-600", name: "Legend kit" },
];

export const REWARD_KIND_LABEL = { ball: "Ball", kit: "Kit", celebration: "Celebration" } as const;

export interface Kit {
  jersey: string;
  shorts: string;
  socks: string;
  trim: string;
}

const REWARD_KITS: Record<string, Kit> = {
  "bg-teal-500": { jersey: "#14b8a6", shorts: "#0f2f5c", socks: "#0f2f5c", trim: "#ffffff" },
  "bg-orange-500": { jersey: "#f97316", shorts: "#1c1210", socks: "#f97316", trim: "#ffe27a" },
  "bg-yellow-600": { jersey: "#ca8a04", shorts: "#17130a", socks: "#17130a", trim: "#fff7d6" },
};

/** Reward kits have their own shorts, socks and trim; plain colours keep white shorts. */
export function getKit(color: string, jerseyHex: number): Kit {
  const jersey = "#" + jerseyHex.toString(16).padStart(6, "0");
  return REWARD_KITS[color] ?? { jersey, shorts: "#ffffff", socks: jersey, trim: "#ffffff" };
}

export const REWARD_BALLS: Record<RewardBall, { color: string; glow?: { color: number; intensity: number } }> = {
  duck: { color: "#ffd23f" },
  ghost: { color: "#4c2889", glow: { color: 0x6d28d9, intensity: 0.45 } },
  thunder: { color: "#221d1a" },
};

export const isRewardBall = (ball: string): ball is RewardBall => ball in REWARD_BALLS;

/** Paints the ball's surface, twice as wide as it is high; the front of the ball is the middle. */
export function drawRewardBall(canvas: HTMLCanvasElement, ball: RewardBall) {
  const width = (canvas.width = 512);
  const height = (canvas.height = 256);
  const context = canvas.getContext("2d")!;
  context.fillStyle = REWARD_BALLS[ball].color;
  context.fillRect(0, 0, width, height);
  // The design repeats so that it can be seen from every side while the ball spins.
  const repeats = 4;
  const step = width / repeats;
  const dot = (x: number, y: number, radiusX: number, radiusY = radiusX) => {
    context.beginPath();
    context.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
    context.fill();
  };
  for (let i = 0; i < repeats; i++) {
    const x = i * step;
    if (ball === "duck") {
      context.fillStyle = "#1f2937";
      dot(x + 42, 98, 9, 13);
      dot(x + 86, 98, 9, 13);
      context.fillStyle = "#f97316";
      dot(x + 64, 140, 32, 14);
      context.fillStyle = "#c2410c";
      context.fillRect(x + 36, 138, 56, 4);
    } else if (ball === "ghost") {
      context.fillStyle = "#f87171";
      for (const side of [-1, 1]) {
        context.beginPath();
        context.moveTo(x + 64 + side * 8, 112);
        context.lineTo(x + 64 + side * 42, 82);
        context.lineTo(x + 64 + side * 36, 116);
        context.fill();
      }
      context.fillStyle = "#f5f3ff";
      context.beginPath();
      context.moveTo(x + 22, 132);
      context.quadraticCurveTo(x + 64, 152, x + 106, 132);
      context.quadraticCurveTo(x + 64, 194, x + 22, 132);
      context.fill();
    } else {
      context.fillStyle = "#facc15";
      context.beginPath();
      [[74, 40], [34, 134], [62, 134], [48, 216], [98, 108], [68, 108], [92, 40]].forEach(([px, py], j) =>
        j ? context.lineTo(x + px, py) : context.moveTo(x + px, py),
      );
      context.fill();
      context.fillStyle = "#ef4444";
      dot(x, 128, 13);
      dot(x + step, 128, 13);
    }
  }
}
