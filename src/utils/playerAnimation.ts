import * as THREE from "three";
import type { HumanPlayer } from "./humanPlayer";
import type { Celebration, Kit } from "../constants/rewards";

const CELEBRATIONS: Record<Celebration, string> = {
  jump: "celebrate",
  pump: "celebratePump",
  flip: "celebrateFlip",
};

export const KICK_CONTACT_TIME = 0.72;
/** Far enough back for a run-up, close enough to stay in the picture from head to foot. */
export const KICKER_START = { x: 1, z: 4 };
// The kick animation fires its 'strike' event at t=0.42 of a 1.1s clip,
// so start the kick clip this many seconds before KICK_CONTACT_TIME.
const KICK_START = KICK_CONTACT_TIME - 0.42;

const CELEBRATION_START = KICK_START + 0.85;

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

/** Over: stand near the camera, facing it, and enjoy the win or take in the defeat. */
export function animateFinale(kicker: KickerCharacter, root: THREE.Group, celebration: Celebration | null, dt: number) {
  kicker.update(dt);
  root.position.set(KICKER_START.x, 0, KICKER_START.z);
  kicker.object.rotation.set(0, -0.2, 0);
  play(kicker, celebration ? CELEBRATIONS[celebration] : "dejected");
}

interface KickerMood {
  celebration: Celebration | null;
  dejected: boolean;
}

/** Drive the kicker's position, facing, and animation state from the shot clock. */
export function animateKicker(kicker: KickerCharacter, root: THREE.Group, elapsed: number, targetX: number, dt: number, mood: KickerMood = { celebration: null, dejected: false }) {
  const afterKick = mood.celebration ? CELEBRATIONS[mood.celebration] : mood.dejected ? "dejected" : "idle";
  kicker.update(dt);

  if (elapsed < 0) {
    root.position.set(KICKER_START.x, 0, KICKER_START.z);
    kicker.object.rotation.set(0, Math.PI - 0.15, 0);
    play(kicker, "idle");
    return;
  }

  const approach = smooth(elapsed / 0.54);
  root.position.set(
    THREE.MathUtils.lerp(KICKER_START.x, -0.12, approach),
    0,
    THREE.MathUtils.lerp(KICKER_START.z, 2.35, approach),
  );
  const facing = THREE.MathUtils.lerp(-0.15, Math.atan2(-targetX, 6.04) * 0.18, approach);
  kicker.object.rotation.y = Math.PI + facing;

  if (mood.celebration) {
    // Back off towards the camera and turn to it: a scorer celebrates with the people watching.
    const side = targetX < 0 ? -1 : 1;
    const turn = smooth((elapsed - CELEBRATION_START) / 0.7);
    root.position.x = THREE.MathUtils.lerp(root.position.x, -side, turn);
    root.position.z = THREE.MathUtils.lerp(root.position.z, 3.1, turn);
    kicker.object.rotation.y = THREE.MathUtils.lerp(Math.PI + facing, side > 0 ? 0.45 : Math.PI * 2 - 0.45, turn);
  }

  if (elapsed < KICK_START) {
    play(kicker, "run");
  } else if (elapsed < KICK_START + 1.1) {
    play(kicker, "kick", { then: afterKick });
  } else {
    play(kicker, afterKick);
  }
}
