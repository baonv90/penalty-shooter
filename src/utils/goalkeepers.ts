import * as THREE from "three";
import type { GKType } from "../store/gameStore";
import { createCharizardKeeper, type CharizardAction } from "./charizardKeeper";
import { createMewtwoKeeper, createPsyduckKeeper, createPidgeyKeeper, createGyaradosKeeper, createGengarKeeper } from "./pokemonKeepers";
import { createPikachuKeeper } from "./pikachuKeeper";
import { createKeeperPlayer, type HumanPlayer } from "./humanPlayer";

export interface GKData {
  group: THREE.Group;
  scale: number;
  speedMultiplier: number;
  diveHeight?: number;
  pokemon?: {
    attack?: "electric" | "psychic" | "wind" | "water";
    destroyChance?: number;
    /** Never attacks; it can still move to the side chosen for it. */
    passive?: boolean;
    mouth: THREE.Object3D;
    animate: (time: number, elapsed: number, duration: number, targetY: number, targetX: number, action: CharizardAction | null) => void;
  };
  /** Procedural humanoid keeper driven by its own animation state machine. */
  custom?: {
    player: HumanPlayer;
    update: (dt: number) => void;
    /** Starts one dive so the hands reach the target after `stretch` seconds; null returns to the ready stance. */
    setDive: (target: { x: number; y: number; stretch: number } | null) => void;
    /** Get up where the dive ended and jump for joy, until the next setDive(null). */
    celebrate: () => void;
  };
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  pose?: { head: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D };
}

export function createGoalkeeper(type: GKType = "human"): GKData {
  if (type === "charizard") return createCharizardKeeper();
  if (type === "pikachu") return createPikachuKeeper();
  if (type === "mewtwo") return createMewtwoKeeper();
  if (type === "psyduck") return createPsyduckKeeper();
  if (type === "pidgey") return createPidgeyKeeper();
  if (type === "gyarados") return createGyaradosKeeper();
  if (type === "gengar") return createGengarKeeper();
  return createHumanGK();
}

/** Legacy dive/idle animation kept for keepers that still expose armL/armR/pose (none at present). */
export function animateGoalkeeper(data: GKData, time: number, delta: number, diving: boolean, x: number,
  dive?: { elapsed: number; duration: number; targetY: number; targetX: number }) {
  if (data.custom) {
    data.custom.update(delta);
    return;
  }
  if (dive) {
    const progress = THREE.MathUtils.clamp(dive.elapsed / Math.max(dive.duration, 0.65), 0, 1);
    const push = THREE.MathUtils.smoothstep(dive.elapsed / dive.duration / 0.7, 0, 1);
    const landing = THREE.MathUtils.smoothstep((progress - 0.72) / 0.28, 0, 1);
    const lateral = Math.min(Math.abs(dive.targetX) / 0.8, 1);
    const direction = dive.targetX >= 0 ? -1 : 1;
    const reach = THREE.MathUtils.clamp(dive.targetY / 2.44, 0, 1);
    data.group.rotation.z = direction * lateral * push * (0.85 + landing * 0.15);
    data.group.rotation.x = (1 - lateral) * push * 0.16;
    const lift = Math.sin(progress * Math.PI) * (data.diveHeight ?? 0.55) * (0.3 + reach * 0.7);
    data.group.position.y = lift + lateral * push * data.scale * 0.25;
    const armAngle = 0.7 + push * (1.25 + reach * 0.55) - landing * 0.15;
    if (data.armL) { data.armL.rotation.z = -armAngle; data.armL.rotation.x = -push * 0.25; }
    if (data.armR) { data.armR.rotation.z = armAngle; data.armR.rotation.x = -push * 0.25; }
    const pose = data.pose;
    if (pose) {
      pose.head.rotation.z = -data.group.rotation.z * 0.2;
      pose.legL.rotation.x = -push * 0.45 + landing * 0.15;
      pose.legR.rotation.x = push * 0.3;
      pose.legL.rotation.z = -push * 0.2;
      pose.legR.rotation.z = push * 0.25;
    }
    return;
  }
  data.group.rotation.x = 0;
  if (data.armL) data.armL.rotation.x = 0;
  if (data.armR) data.armR.rotation.x = 0;
  const idlePose = data.pose;
  if (idlePose) {
    idlePose.legL.rotation.z = idlePose.legR.rotation.z = 0;
    idlePose.legL.rotation.x = idlePose.legR.rotation.x = 0;
    idlePose.head.rotation.z = 0;
  }
  const blend = 1 - Math.exp(-delta * 12 * Math.max(1, data.speedMultiplier));
  const amount = diving ? Math.min(Math.abs(x) / 1.8, 1) : 0;
  const idle = Math.sin(time * 3);
  const direction = x > 0 ? -1 : 1;
  data.group.rotation.z = THREE.MathUtils.lerp(data.group.rotation.z, direction * amount * 1.15, blend);
  data.group.position.y = THREE.MathUtils.lerp(data.group.position.y,
    diving ? Math.sin(amount * Math.PI * 0.7) * (data.diveHeight ?? 0.55) : (idle + 1) * 0.012, blend);
  const armAngle = 0.5 + amount * 1.8 + (diving ? 0 : idle * 0.07);
  const armDirection = -1;
  if (data.armL) data.armL.rotation.z = THREE.MathUtils.lerp(data.armL.rotation.z, armDirection * armAngle, blend);
  if (data.armR) data.armR.rotation.z = THREE.MathUtils.lerp(data.armR.rotation.z, -armDirection * armAngle, blend);
}

function createHumanGK(): GKData {
  const player = createKeeperPlayer();
  // Face the shooter (model faces +Z by default, shooter is at +Z).
  // Nothing to rotate — just wrap the object in a group so the physics loop can position it.
  const group = new THREE.Group();
  group.add(player.object as unknown as THREE.Object3D);
  player.play("keeperReady");
  let diving = false;
  const setDive = (target: { x: number; y: number; stretch: number } | null) => {
    if (diving === (target !== null)) return;
    diving = target !== null;
    if (target) player.dive(target);
    else player.play("keeperReady");
  };
  return {
    group,
    scale: 1,
    speedMultiplier: 1,
    custom: {
      player,
      update: (dt: number) => player.update(dt),
      setDive,
      celebrate: () => {
        if (player.animation !== "celebrate") player.play("celebrate", { stay: true, blendTime: 0.5 });
      },
    },
  };
}
