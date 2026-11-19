import * as THREE from "three";
import type { GKData } from "./goalkeepers";
import { cloneCharizardAsset } from "./charizardAssets";

import { standPokemon } from "./pokemonModel";

export function createPikachuKeeper(): GKData {
  const group = new THREE.Group();
  group.name = "pikachu-keeper";
  const model = cloneCharizardAsset("pikachu");
  const scale = standPokemon(model, 1.5, "Spine1_19", "Waist_33", "Head_9", "Tail1_30");
  group.add(model);
  const cheeks = new THREE.Object3D();
  cheeks.position.set(0, 0.95, 0.22);
  group.add(cheeks);
  return {
    group, scale: 1, speedMultiplier: 2, diveHeight: 1.2,
    pokemon: { mouth: cheeks, attack: "electric",
      animate(time, elapsed, duration, targetY, targetX, action) {
        const jumping = action === "fly" && elapsed >= 0;
        const progress = jumping ? THREE.MathUtils.clamp(elapsed / duration, 0, 1) : 0;
        const push = THREE.MathUtils.smoothstep(progress, 0, 1);
        const settle = 1 - THREE.MathUtils.smoothstep((elapsed - 0.5) / 0.55, 0, 1);
        const charging = action === "fire" && elapsed >= 0;
        group.position.y = jumping
          ? (Math.sin(Math.min(elapsed / 0.85, 1) * Math.PI) * 0.5 + push * Math.max(0, targetY - 0.8)) * settle
          : 0.015 + Math.sin(time * (charging ? 55 : 4)) * (charging ? 0.045 : 0.015);
        group.rotation.z = jumping ? -Math.sign(targetX) * push * 0.5 * settle : 0;
        group.rotation.x = jumping ? -push * 0.25 * settle : charging ? -0.2 : 0;
        const squash = jumping ? 1 : charging ? 0.96 + Math.sin(time * 45) * 0.02 : 1;
        model.scale.set(scale / Math.sqrt(squash), scale * squash, scale / Math.sqrt(squash));
      },
    },
  };
}
