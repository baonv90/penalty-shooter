import { useCallback, useEffect, useRef, useState } from "react";
import type { Difficulty, GKType } from "../store/gameStore";
import type { ShotOutcome } from "../utils/penaltyPhysics";
import type { ShotDetail } from "../utils/shotResult";
import {
  chooseKeeperDive,
  createShot,
  getAimTargetX,
  getAimTargetY,
} from "../utils/shotSimulation";
import { randomizeShotQuality } from "../utils/shotQuality";

export type ShotPhase = "aiming" | "height" | "timing" | "shooting" | "result" | "replay";

export interface ShotControls {
  aimValue: number;
  heightValue: number;
  scaleValue: number;
}

export interface TakenShot {
  target: [number, number, number];
  speed: number;
  keeperX: number;
  quality: number;
}

interface ShotCycleOptions {
  /** False while a menu, round result or finished match is on screen. */
  playing: boolean;
  difficulty: Difficulty;
  /** Leave out when nobody is in goal. */
  keeper?: GKType;
  onResolved: (outcome: ShotOutcome, detail: ShotDetail, shot: TakenShot) => void;
  /** The result (and any replay) has been shown: score it and get ready for the next shot. */
  onComplete: (outcome: ShotOutcome, detail: ShotDetail, shot: TakenShot) => void;
  wantsReplay?: (outcome: ShotOutcome, detail: ShotDetail, shot: TakenShot) => boolean;
  /** How long the result stays up, in milliseconds. */
  resultTime?: number;
}

const RING_SPEED: Record<Difficulty, number> = { easy: 0.035, medium: 0.05, hard: 0.075 };
const SWEEP_SPEED = 0.018;
/** Long enough to see the ball settle before the replay starts. */
const BEFORE_REPLAY = 1300;

/** The controls and timing of one shot after another: side, height, strike, result, optional replay. */
export function useShotCycle(options: ShotCycleOptions) {
  const latest = useRef(options);
  latest.current = options;
  const { playing, difficulty, keeper } = options;

  const [phase, setPhase] = useState<ShotPhase>("aiming");
  const [introActive, setIntroActive] = useState(true);
  const finishIntro = useCallback(() => setIntroActive(false), []);
  const [shot, setShot] = useState<TakenShot>({ target: [0, 0, 0], speed: 19, keeperX: 0, quality: 3 });

  // Frame-by-frame controls are read directly by the 3D loop, without React renders.
  const controlsRef = useRef<ShotControls>({ aimValue: 0.5, heightValue: 0.5, scaleValue: 3 });
  const directionRef = useRef(1);
  const shotRef = useRef(shot);
  const resolvedRef = useRef<{ outcome: ShotOutcome; detail: ShotDetail } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const ringSpeed = RING_SPEED[difficulty];

  useEffect(() => {
    if (introActive || !playing || (phase !== "aiming" && phase !== "height" && phase !== "timing")) return;
    let animId: number;
    let previousTime: number | undefined;
    const sweep = (value: number, step: number, low: number, high: number) => {
      const next = value + step * directionRef.current;
      if (next >= high) directionRef.current = -1;
      if (next <= low) directionRef.current = 1;
      return Math.min(high, Math.max(low, next));
    };
    const loop = (time: number) => {
      const frameScale =
        previousTime === undefined ? 1 : Math.min((time - previousTime) / (1000 / 60), 3);
      previousTime = time;
      const controls = controlsRef.current;
      if (phase === "aiming") controls.aimValue = sweep(controls.aimValue, SWEEP_SPEED * frameScale, 0, 1);
      else if (phase === "height") controls.heightValue = sweep(controls.heightValue, SWEEP_SPEED * frameScale, 0, 1);
      else controls.scaleValue = sweep(controls.scaleValue, ringSpeed * frameScale, 1, 3);
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [phase, playing, ringSpeed, introActive]);

  /** Back to aiming, ready for a new shot. */
  const reset = useCallback(() => {
    clearTimeout(timer.current);
    resolvedRef.current = null;
    controlsRef.current.aimValue = 0.5;
    setPhase("aiming");
  }, []);

  const complete = useCallback(() => {
    const resolved = resolvedRef.current;
    if (!resolved) return;
    reset();
    latest.current.onComplete(resolved.outcome, resolved.detail, shotRef.current);
  }, [reset]);

  const press = () => {
    if (introActive) {
      finishIntro();
      return;
    }
    if (!playing) return;
    if (phase === "replay") {
      complete();
      return;
    }
    if (resolvedRef.current) return;
    const controls = controlsRef.current;
    if (phase === "aiming") {
      // Start low so a quick press gives a safe shot along the ground.
      controls.heightValue = 0;
      directionRef.current = 1;
      setPhase("height");
    } else if (phase === "height") {
      const quality = randomizeShotQuality();
      controls.scaleValue = quality.scaleValue;
      directionRef.current = quality.direction;
      setPhase("timing");
    } else if (phase === "timing") {
      const quality = controls.scaleValue;
      const { target, speed } = createShot(
        getAimTargetX(controls.aimValue),
        quality,
        getAimTargetY(controls.heightValue),
      );
      const taken: TakenShot = {
        target,
        speed,
        quality,
        keeperX: keeper ? chooseKeeperDive(target[0], difficulty, keeper, quality) : 0,
      };
      shotRef.current = taken;
      setShot(taken);
      setPhase("shooting");
    }
  };

  const onShotResolved = useCallback(
    (outcome: ShotOutcome, detail: ShotDetail = {}) => {
      if (resolvedRef.current) return;
      resolvedRef.current = { outcome, detail };
      setPhase("result");
      const { onResolved, wantsReplay, resultTime } = latest.current;
      onResolved(outcome, detail, shotRef.current);
      const replay = wantsReplay?.(outcome, detail, shotRef.current) ?? false;
      timer.current = setTimeout(
        () => (replay ? setPhase("replay") : complete()),
        replay ? BEFORE_REPLAY : (resultTime ?? (outcome === "burn" ? 2800 : outcome === "save" ? 2200 : 1700)),
      );
    },
    [complete],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!playing || (event.target instanceof HTMLElement && event.target.closest("button, input, select, textarea, [contenteditable]"))) return;
      if (event.code === "Space" || event.code === "Enter") {
        event.preventDefault();
        if (!event.repeat) press();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  return {
    phase,
    introActive,
    press,
    reset,
    /** Everything the 3D scene needs about the current shot. */
    sceneProps: {
      phase,
      introActive,
      onIntroComplete: finishIntro,
      controlsRef,
      difficulty,
      shotSpeed: shot.speed,
      ballTarget: shot.target,
      gkTargetX: shot.keeperX,
      onShotResolved,
      onReplayEnd: complete,
    },
  };
}
