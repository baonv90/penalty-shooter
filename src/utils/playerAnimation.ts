import * as THREE from "three";
import type { HumanPlayer } from "./humanPlayer";
import type { Celebration, Kit } from "../constants/rewards";

const CELEBRATIONS: Record<Celebration, string> = {
  jump: "celebrate",
  pump: "celebratePump",
  flip: "celebrateFlip",
};

export const KICK_CONTACT_TIME = 0.72;
// The kick animation fires its 'strike' event at t=0.42 of a 1.1s clip,
// so start the kick clip this many seconds before KICK_CONTACT_TIME.
const KICK_START = KICK_CONTACT_TIME - 0.42;

const smooth = (value: number) => THREE.MathUtils.smoothstep(value, 0, 1);

export interface KickerCharacter {
  player: HumanPlayer;
  object: THREE.Group;
  state: { current: string | null };
  setKit: (kit: Kit, name: string) => void;
  update: (dt: number) => void;
}

export function createKickerCharacter(player: HumanPlayer): KickerCharacter {
  const state = { current: null as string | null };
  return {
    player,
    object: player.object as unknown as THREE.Group,
    state,
    setKit(kit: Kit, name: string) {
      player.setConfig({ ...kit, name: name.toUpperCase().slice(0, 12) });
    },
    update(dt: number) {
      player.update(dt);
    },
  };
}

function play(kicker: KickerCharacter, name: string, opts?: Record<string, unknown>) {
  if (kicker.state.current === name) return;
  kicker.state.current = name;
  kicker.player.play(name, opts);
}

/** Drive the kicker's position, facing, and animation state from the shot clock. */
export function animateKicker(kicker: KickerCharacter, root: THREE.Group, elapsed: number, targetX: number, dt: number, celebration: Celebration | null = null) {
  const afterKick = celebration ? CELEBRATIONS[celebration] : "idle";
  kicker.update(dt);

  if (elapsed < 0) {
    root.position.set(0.8, 0, 4.6);
    kicker.object.rotation.set(0, Math.PI - 0.15, 0);
    play(kicker, "idle");
    return;
  }

  const approach = smooth(elapsed / 0.54);
  root.position.set(
    THREE.MathUtils.lerp(0.8, -0.12, approach),
    0,
    THREE.MathUtils.lerp(4.6, 2.35, approach),
  );
  const facing = THREE.MathUtils.lerp(-0.15, Math.atan2(-targetX, 6.04) * 0.18, approach);
  kicker.object.rotation.y = Math.PI + facing;

  if (elapsed < KICK_START) {
    play(kicker, "run");
  } else if (elapsed < KICK_START + 1.1) {
    play(kicker, "kick", { then: afterKick });
  } else {
    play(kicker, afterKick);
  }
}
