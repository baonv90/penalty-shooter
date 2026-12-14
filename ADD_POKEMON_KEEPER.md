# Adding a New Pokémon Goalkeeper

## 1. Get the model

Find the Pokémon's national dex number in `models-manifest.json` from https://github.com/huanghdm88/pokemon-3d-models/

```bash
# Download the GLB
curl -L "https://raw.githubusercontent.com/huanghdm88/pokemon-3d-models/main/assets/garden/models/<ID>.glb" \
  -o public/assets/<name>/<name>.glb
```

Inspect bone names before writing any code:
```bash
node -e "
const d = require('fs').readFileSync('public/assets/<name>/<name>.glb');
let o = 12;
while(o < d.length) { const l=d.readUInt32LE(o),t=d.readUInt32LE(o+4); if(t===0x4E4F534A){console.log(JSON.parse(d.slice(o+8,o+8+l)).nodes?.map(n=>n.name).filter(Boolean));break;} o+=8+l; }
"
```

---

## 2. Register the asset (5 files)

### `src/utils/charizardAssets.ts`
```ts
type AssetKind = ... | "<name>";

if (type === "<name>") kinds.add("<name>");
// path resolves automatically via `${kind}/${kind}`
```

### `src/store/gameStore.ts`
```ts
export type GKType = ... | "<name>";
```

### `src/hooks/usePenaltyPhysics.ts`
If the keeper uses fire/electric/psychic attack (ball destroyed):
```ts
const fire = players.some(p => ["charizard","pikachu","mewtwo","gengar","<name>"].includes(p.gkType))
```
If the keeper uses wind/water attack (ball deflected):
```ts
const pushEffects = players.some(p => p.gkType === "pidgey" || p.gkType === "gyarados" || p.gkType === "<name>")
```

### `src/utils/goalkeepers.ts`
```ts
import { ..., create<Name>Keeper } from "./pokemonKeepers";
// inside createGoalkeeper():
if (type === "<name>") return create<Name>Keeper();
```

### `src/components/Penalty3D.tsx`
```ts
const needsPokemon = players.some(p => [..., "<name>"].includes(p.gkType)) || [..., "<name>"].includes(gkType);
```

### `src/components/Settings.tsx`
Add to the keeper array and the `handleGkChange` 3D-mode list:
```ts
{ type: "<name>", icon: "🔮", label: "<Name>", trait: "..." }
// handleGkChange:
if ([..., "<name>"].includes(type)) setGraphicsMode("3d");
```

---

## 3. Create the keeper (`src/utils/pokemonKeepers.ts`)

```ts
export function create<Name>Keeper(): GKData {
  const group = new THREE.Group();
  group.name = "<name>-keeper";
  const model = cloneCharizardAsset("<name>");

  // standPokemon(model, height, topBone, bottomBone, frontBone, backBone)
  // height = visual size in world units. Goal crossbar ≈ 2.44.
  // top/bottom = spine axis. front/back = facing direction.
  standPokemon(model, 2.0, "Head", "Hips", "Jaw", "Tail");

  group.add(model);

  // Attack origin point (where beam/effect emits from)
  const mouth = new THREE.Object3D();
  model.getObjectByName("Jaw")!.add(mouth);

  return {
    group,
    scale: 1,               // affects dive lateral offset, keep at 1
    speedMultiplier: 1.5,   // how fast keeper tracks the ball (1 = human)
    diveHeight: 0.55,       // arc height on dive (0.4 low, 1.3 high)
    pokemon: {
      mouth,
      // Only add attack/destroyChance if explicitly requested:
      // attack: "psychic" | "electric" | "wind" | "water"
      // destroyChance: 0–1  (psychic/electric = ball vanishes, wind/water = ball deflected)
      animate(time, elapsed, duration, targetY, targetX, action) {
        const flying = action === "fly" && elapsed >= 0;
        const push = flying ? THREE.MathUtils.smoothstep(elapsed / duration, 0, 1) : 0;
        const settle = 1 - THREE.MathUtils.smoothstep((elapsed - 0.65) / 0.7, 0, 1);
        group.position.y = Math.sin(time * 2) * 0.03
          + (flying ? push * Math.max(0, targetY - 1) * settle : 0);
        group.rotation.z = flying ? -Math.sign(targetX) * push * 0.3 * settle : 0;
      },
    },
  };
}
```

---

## Physics & attack reference

| `attack` value | Outcome | `destroyChance` roll |
|---|---|---|
| `"psychic"` / `"electric"` | Ball **vanishes** mid-air → `"burn"` / "Cursed!" etc. | `< destroyChance` → `"fire"` action |
| `"wind"` / `"water"` | Ball **deflected** sideways → `"save"` | same roll |
| `undefined` | No attack, keeper dives only | — |

**Result label** for the vanish outcome lives in `GameBoard3D.tsx`:
```ts
burn: gkType === "mewtwo" ? "Destroyed!" : gkType === "pikachu" ? "Zapped!" : gkType === "gengar" ? "Cursed!" : "Burned!",
```
Add a case for the new Pokémon if it has an attack.

**Hitbox** is automatic — derived from the GLB mesh geometry via swept-sphere BVH. No manual box needed. Bigger `height` in `standPokemon` = bigger hitbox.

**Attack visual colors** in `charizardFire.ts` are already conditional:
- `psychic = true` → purple beam, purple smoke, violet debris
- `electric = true` → yellow bolts, yellow sparks
- neither → orange fire (Charizard default)
