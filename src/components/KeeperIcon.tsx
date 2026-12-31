import { Flame, Ghost, Hand, Snowflake, Sparkles, Waves, Wind, Zap } from "lucide-react";
import type { GKType } from "../store/gameStore";

const ICONS: Record<GKType, typeof Flame> = {
  human: Hand,
  pidgey: Wind,
  gyarados: Waves,
  charizard: Flame,
  pikachu: Zap,
  mewtwo: Sparkles,
  psyduck: Snowflake,
  gengar: Ghost,
};

/** One flat icon per keeper, in the same style as the menu, on every device. */
export default function KeeperIcon({ type, size = 26 }: { type: GKType; size?: number }) {
  const Icon = ICONS[type] ?? Hand;
  return <Icon size={size} strokeWidth={2.25} aria-hidden="true" />;
}
