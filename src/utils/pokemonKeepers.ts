import * as THREE from "three";
import type { GKData } from "./goalkeepers";
import { cloneCharizardAsset } from "./charizardAssets";
import { standPokemon } from "./pokemonModel";

function pointJoint(
  joint: THREE.Object3D,
  end: THREE.Object3D,
  target: THREE.Vector3,
) {
  const origin = joint.getWorldPosition(new THREE.Vector3());
  const from = end
    .getWorldPosition(new THREE.Vector3())
    .sub(origin)
    .normalize();
  const to = target.clone().sub(origin).normalize();
  const parent = joint.parent!.getWorldQuaternion(new THREE.Quaternion());
  const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
  joint.quaternion.premultiply(
    parent.clone().invert().multiply(turn).multiply(parent),
  );
  joint.updateWorldMatrix(false, true);
}

export function createMewtwoKeeper(): GKData {
  const group = new THREE.Group();
  group.name = "mewtwo-keeper";
  const model = cloneCharizardAsset("mewtwo");
  standPokemon(model, 2.1, "spine_02_47", "spine_01_48", "jaw_2", "head_19");
  group.add(model);
  const shoulder = model.getObjectByName("right_shoulder_46")!;
  const hand = model.getObjectByName("right_hand_43")!;
  const rest = shoulder.quaternion.clone();
  const palm = new THREE.Object3D();
  palm.position.set(0.08, 0, 0);
  hand.add(palm);
  const target = new THREE.Vector3();
  return {
    group,
    scale: 1,
    speedMultiplier: 2,
    diveHeight: 1.25,
    pokemon: {
      mouth: palm,
      attack: "psychic",
      destroyChance: 0.75,
      animate(time, elapsed, duration, targetY, targetX, action) {
        const flying = action === "fly" && elapsed >= 0;
        const push = flying
          ? THREE.MathUtils.smoothstep(elapsed / duration, 0, 1)
          : 0;
        const settle =
          1 - THREE.MathUtils.smoothstep((elapsed - 0.65) / 0.65, 0, 1);
        group.position.y =
          0.06 +
          Math.sin(time * 3) * 0.035 +
          (flying
            ? (push * Math.max(0.2, targetY - 1) +
                Math.sin(Math.min(elapsed / 0.9, 1) * Math.PI) * 0.45) *
              settle
            : 0);
        group.rotation.z = flying
          ? -Math.sign(targetX) * push * 0.35 * settle
          : 0;
        group.rotation.x = flying ? -push * 0.15 * settle : 0;
        shoulder.quaternion.copy(rest);
        if (action === "fire" && elapsed >= 0) {
          group.updateMatrixWorld(true);
          target.set(targetX * 0.3, targetY, group.position.z + 6);
          pointJoint(shoulder, hand, target);
        }
      },
    },
  };
}

export function createPsyduckKeeper(): GKData {
  const group = new THREE.Group();
  group.name = "psyduck-keeper";
  const model = cloneCharizardAsset("psyduck");
  standPokemon(
    model,
    1.45,
    "028_Head",
    "027_Spine",
    "035_UpperJaw",
    "028_Head",
  );
  group.add(model);
  group.updateMatrixWorld(true);
  const head = model.getObjectByName("028_Head")!;
  const arms = [
    ["037_LShoulder", "038_LArm", "040_LHand"],
    ["048_RShoulder", "049_RArm", "051_RHand"],
  ].map((names, index) => {
    const [shoulder, elbow, hand] = names.map(
      (name) => model.getObjectByName(name)!,
    );
    const rest = [shoulder.quaternion.clone(), elbow.quaternion.clone()];
    const origin = shoulder.getWorldPosition(new THREE.Vector3());
    const elbowPosition = elbow.getWorldPosition(new THREE.Vector3());
    const handPosition = hand.getWorldPosition(new THREE.Vector3());
    const upperLength = origin.distanceTo(elbowPosition);
    const lowerLength = elbowPosition.distanceTo(handPosition);
    const target = head
      .getWorldPosition(new THREE.Vector3())
      .add(new THREE.Vector3(index === 0 ? 0.21 : -0.21, 0.18, 0.05));
    const direction = target.clone().sub(origin);
    const distance = THREE.MathUtils.clamp(
      direction.length(),
      Math.abs(upperLength - lowerLength) + 0.001,
      upperLength + lowerLength - 0.001,
    );
    direction.normalize();
    const along =
      (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * distance);
    const pole = new THREE.Vector3(index === 0 ? 1 : -1, 0, 0);
    pole.addScaledVector(direction, -pole.dot(direction)).normalize();
    const bend = origin
      .clone()
      .addScaledVector(direction, along)
      .addScaledVector(
        pole,
        Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)),
      );
    pointJoint(shoulder, elbow, bend);
    pointJoint(elbow, hand, target);
    const touch = [shoulder.quaternion.clone(), elbow.quaternion.clone()];
    shoulder.quaternion.copy(rest[0]);
    elbow.quaternion.copy(rest[1]);
    group.updateMatrixWorld(true);
    return { shoulder, elbow, rest, touch };
  });
  return {
    group,
    scale: 1,
    speedMultiplier: 1,
    pokemon: {
      mouth: head,
      stationary: true,
      destroyChance: 0,
      animate(time) {
        const cycle = time % 7;
        const touch =
          THREE.MathUtils.smoothstep(cycle, 2, 2.7) *
          (1 - THREE.MathUtils.smoothstep(cycle, 4.2, 5));
        group.position.y = 0;
        group.rotation.set(0, 0, 0);
        for (const arm of arms) {
          arm.shoulder.quaternion.slerpQuaternions(
            arm.rest[0],
            arm.touch[0],
            touch,
          );
          arm.elbow.quaternion.slerpQuaternions(
            arm.rest[1],
            arm.touch[1],
            touch,
          );
        }
      },
    },
  };
}

export function createPidgeyKeeper(): GKData {
  const group = new THREE.Group();
  group.name = "pidgey-keeper";
  const model = cloneCharizardAsset("pidgey");
  standPokemon(
    model,
    1.2,
    "040_Head",
    "035_Spine1",
    "044_LowerBeak",
    "040_Head",
  );
  group.add(model);
  const wings = [
    model.getObjectByName("049_LShoulder")!,
    model.getObjectByName("057_RShoulder")!,
  ];
  const rest = wings.map((wing) => wing.quaternion.clone());
  const rotation = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 0, 1);
  const windOrigin = new THREE.Object3D();
  windOrigin.position.set(0, 0.65, 0.15);
  group.add(windOrigin);
  return {
    group,
    scale: 1,
    speedMultiplier: 1.8,
    diveHeight: 1.15,
    pokemon: {
      mouth: windOrigin,
      attack: "wind",
      destroyChance: 0.33,
      animate(time, elapsed, duration, targetY, targetX, action) {
        const flying = action === "fly" && elapsed >= 0;
        const gust = action === "fire" && elapsed >= 0;
        const push = flying
          ? THREE.MathUtils.smoothstep(elapsed / duration, 0, 1)
          : 0;
        const settle =
          1 - THREE.MathUtils.smoothstep((elapsed - 0.65) / 0.7, 0, 1);
        const flap =
          Math.sin(time * (gust ? 38 : flying ? 26 : 8)) *
          (gust ? 1.35 : flying ? 0.65 : 0.22);
        wings.forEach((wing, i) =>
          wing.quaternion
            .copy(rest[i])
            .multiply(
              rotation.setFromAxisAngle(axis, flap * (i === 0 ? 1 : -1)),
            ),
        );
        group.position.y =
          0.12 +
          Math.sin(time * 8) * 0.04 +
          (flying
            ? push * Math.max(0, targetY - 0.6) * settle
            : gust
              ? 0.2
              : 0);
        group.rotation.z = flying
          ? -Math.sign(targetX) * push * 0.4 * settle
          : 0;
        group.rotation.x = gust ? 0.28 : flying ? -push * 0.2 * settle : 0;
      },
    },
  };
}

export function createGengarKeeper(): GKData {
  const group = new THREE.Group();
  group.name = "gengar-keeper";
  const model = cloneCharizardAsset("gengar");
  standPokemon(model, 3.6, "Head", "Hips", "Jaw", "Tail");
  group.add(model);
  const jaw = model.getObjectByName("Jaw")!;
  const mouth = new THREE.Object3D();
  jaw.add(mouth);
  return {
    group,
    scale: 1.1,
    speedMultiplier: 0.5,
    diveHeight: 0.5,
    pokemon: {
      mouth,
      attack: "psychic",
      destroyChance: 0.15,
      animate(time, elapsed, _duration, targetY, targetX, action) {
        const flying = action === "fly" && elapsed >= 0;
        const push = flying
          ? THREE.MathUtils.smoothstep(elapsed / 0.9, 0, 1)
          : 0;
        const settle =
          1 - THREE.MathUtils.smoothstep((elapsed - 0.65) / 0.7, 0, 1);
        group.position.y =
          0.08 +
          Math.sin(time * 1.4) * 0.05 +
          (flying ? push * Math.max(0.1, targetY - 1.2) * settle : 0);
        group.rotation.z = flying
          ? -Math.sign(targetX) * push * 0.2 * settle
          : 0;
      },
    },
  };
}

export function createGyaradosKeeper(): GKData {
  const group = new THREE.Group();
  group.name = "gyarados-keeper";
  const model = cloneCharizardAsset("gyarados");
  standPokemon(model, 2.15, "Head", "Hips", "UpperBeak", "Head");
  group.add(model);
  const tail = Array.from(
    { length: 9 },
    (_, i) => model.getObjectByName(`Tail${i + 1}`)!,
  );
  const rest = tail.map((part) => part.quaternion.clone());
  const jaw = model.getObjectByName("LowerBeak")!;
  const jawRest = jaw.quaternion.clone();
  const mouth = new THREE.Object3D();
  model.getObjectByName("Tongue2")!.add(mouth);
  const turn = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  const target = new THREE.Vector3();
  return {
    group,
    scale: 1.2,
    speedMultiplier: 1.7,
    pokemon: {
      mouth,
      attack: "water",
      destroyChance: 0.33,
      animate(time, elapsed, duration, targetY, targetX, action) {
        const catching = action === "fly" && elapsed >= 0;
        const push = catching
          ? THREE.MathUtils.smoothstep(elapsed / duration, 0, 1)
          : 0;
        const settle =
          1 - THREE.MathUtils.smoothstep((elapsed - 0.65) / 0.7, 0, 1);
        group.position.y = 0.03 + Math.sin(time * 2.5) * 0.025;
        group.rotation.set(0, 0, 0);
        tail.forEach((part, i) =>
          part.quaternion
            .copy(rest[i])
            .multiply(
              turn.setFromAxisAngle(
                axis,
                Math.sin(time * 3 - i * 0.55) * 0.055 + push * settle * 0.14,
              ),
            ),
        );
        jaw.quaternion.copy(jawRest);
        if (action === "fire" && elapsed >= 0) jaw.rotateY(0.35);
        if (catching) {
          group.updateMatrixWorld(true);
          group.getWorldPosition(target);
          target.x += Math.sign(targetX || 1) * 0.4;
          target.y += targetY;
          target.z += 0.25;
          const before = tail[2].quaternion.clone();
          pointJoint(tail[2], tail[8], target);
          tail[2].quaternion.slerpQuaternions(
            before,
            tail[2].quaternion.clone(),
            push * settle,
          );
        }
      },
    },
  };
}
