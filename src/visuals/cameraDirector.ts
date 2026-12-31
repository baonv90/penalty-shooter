import * as THREE from "three";
import type { ShotPhase } from "../hooks/useShotCycle";
import type { ShotOutcome } from "../utils/penaltyPhysics";

export interface CameraCue {
  phase: ShotPhase;
  /** The match is over and the player poses near the camera. */
  finale?: boolean;
  /** Where the player is aiming, or where the ball is heading. */
  aimX: number;
  ball: THREE.Vector3;
  struck: boolean;
  outcome?: ShotOutcome;
  /** Seconds since the outcome. */
  sinceOutcome: number;
}

const SHAKE: Partial<Record<ShotOutcome, number>> = { post: 0.75, crossbar: 0.75, save: 0.5, burn: 0.6, goal: 0.4 };

/** Critically damped spring: reaches its target without overshooting at any frame rate. */
export function springTowards(current: number, velocity: number, target: number, smoothTime: number, delta: number) {
  const omega = 2 / smoothTime;
  const x = omega * delta;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const push = (velocity + omega * change) * delta;
  return { value: target + (change + push) * decay, velocity: (velocity - omega * push) * decay };
}

/**
 * Frames the match like a broadcast operator: a slow drift while aiming, a push-in as tension builds,
 * a follow on the strike and a reaction shot afterwards. Every move is a target for one set of springs,
 * so cues can change at any moment without a jump.
 */
export function createCameraDirector(
  camera: THREE.PerspectiveCamera,
  home: [number, number, number],
  options: { reducedMotion: boolean; baseFov: () => number },
) {
  // position xyz, focus xyz, zoom
  const rest = [...home, 0, 0.98, -4, 1];
  const values = rest.slice();
  const velocities = values.map(() => 0);
  const target = rest.slice();
  const focus = new THREE.Vector3();
  let clock = 0;
  let trauma = 0;
  let lastOutcome: ShotOutcome | undefined;
  let wasStruck = false;

  const write = () => {
    camera.position.set(values[0], values[1], values[2]);
    camera.up.set(0, 1, 0);
    focus.set(values[3], values[4], values[5]);
    camera.lookAt(focus);
    const fov = options.baseFov() * values[6];
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  };

  return {
    /** The lens this screen shape needs, before any zoom. */
    baseFov: options.baseFov,
    /** Cut straight to the opening position, with no movement left over. */
    cut() {
      rest.forEach((value, i) => {
        values[i] = value;
        velocities[i] = 0;
      });
      trauma = 0;
      write();
    },
    update(delta: number, cue: CameraCue) {
      clock += delta;
      rest.forEach((value, i) => (target[i] = value));
      let smoothTime = 0.55;
      /** The side of the kicker from which the shot is in clear view. */
      const side = cue.aimX < 0 ? -1 : 1;
      if (!options.reducedMotion) {
        // A tall screen is narrow: a wide swing would push the kicker out of it.
        const swing = Math.min(1, Math.max(0.4, camera.aspect));
        if (cue.finale) {
          // Low and close, with the player on the right and room for the result on the left.
          target[0] = 0.1 + Math.sin(clock * 0.3) * 0.18;
          target[1] = 1.35;
          target[2] = 7.9;
          target[3] = 0;
          target[4] = 1.25;
          target[5] = 3;
          target[6] = 0.92;
          smoothTime = 1.1;
        } else if (cue.phase === "aiming" || cue.phase === "height") {
          target[0] += Math.sin(clock * 0.45) * 0.14 + cue.aimX * 0.05;
          target[1] += Math.sin(clock * 0.31) * 0.05;
          target[3] += cue.aimX * 0.12;
          if (cue.phase === "height") {
            target[2] -= 0.1;
            target[6] = 0.98;
          }
        } else if (cue.phase === "timing") {
          target[0] += cue.aimX * 0.06;
          target[1] -= 0.16;
          target[2] -= 0.2;
          target[4] -= 0.12;
          target[3] += cue.aimX * 0.16;
          target[6] = 0.95;
          smoothTime = 0.8;
        } else if (cue.outcome === undefined) {
          // Hold low behind the kicker, then chase the ball.
          target[1] -= cue.struck ? 0.5 : 0.3;
          target[2] -= cue.struck ? 1.4 : 0.35;
          target[3] += cue.struck ? cue.ball.x * 0.35 : cue.aimX * 0.16;
          target[4] += cue.struck ? (cue.ball.y - 1.2) * 0.2 : 0;
          target[6] = cue.struck ? 0.95 : 0.94;
          smoothTime = cue.struck ? 0.34 : 0.6;
        } else if (cue.outcome === "goal") {
          // Swing wide of the kicker so that the celebration and the goal share the frame.
          const arc = Math.min(1, cue.sinceOutcome / 2.4);
          target[0] = side * swing * (2.5 + arc * 0.7);
          target[1] = 2.3;
          target[2] = 7.3 - arc * 0.4;
          target[3] = side * (1.55 * swing - 1);
          target[4] = 1.5;
          target[6] = 0.92;
          smoothTime = 0.75;
        } else {
          const saved = cue.outcome === "save" || cue.outcome === "burn";
          target[0] = side * swing * (saved ? 2.7 : 1.2);
          target[1] = saved ? 2.3 : 3.1;
          target[2] = saved ? 6.4 : 8;
          target[3] = cue.aimX * (saved ? 0.4 : 0.15);
          target[4] = saved ? 1.55 : 1.2;
          target[6] = saved ? 0.86 : 0.95;
          smoothTime = 0.7;
        }
        if (cue.struck && !wasStruck) trauma = Math.max(trauma, 0.22);
        if (cue.outcome && cue.outcome !== lastOutcome) trauma = Math.max(trauma, SHAKE[cue.outcome] ?? 0);
      }
      wasStruck = cue.struck;
      lastOutcome = cue.outcome;
      for (let i = 0; i < values.length; i++) {
        const next = springTowards(values[i], velocities[i], target[i], smoothTime, delta);
        values[i] = next.value;
        velocities[i] = next.velocity;
      }
      write();
      if (trauma > 0) {
        // Squared, so that small knocks stay subtle. Layered sines are smooth, unlike random jitter.
        const strength = trauma * trauma;
        camera.position.x += Math.sin(clock * 61) * 0.055 * strength;
        camera.position.y += Math.sin(clock * 73 + 1.7) * 0.05 * strength;
        camera.rotateZ(Math.sin(clock * 47 + 0.6) * 0.012 * strength);
        trauma = Math.max(0, trauma - delta * 1.7);
      }
    },
  };
}
