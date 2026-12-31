import * as THREE from "three";
import { isTVMode } from "../utils/tvPreset";

export interface TurfOptions {
  light: number;
  dark: number;
  /** Mowing band depth in metres; 0 leaves the lawn unmown. */
  band: number;
  /** z where the first band starts. */
  origin: number;
  /** Half the mown width; grass outside it is plain. */
  halfWidth: number;
  farZ: number;
  /** Pitch lit by lamps: brightest around the goal, falling off towards the stands. */
  floodlit?: boolean;
}

/** Greyscale blades, averaging mid-grey, so that one tile can be tinted to any grass colour. */
function createBladeTexture() {
  const size = 256;
  const field = new Float32Array(size * size).fill(0.5);
  let seed = 19483;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < field.length; i++) field[i] += (random() - 0.5) * 0.16;
  for (let blade = 0; blade < 5200; blade++) {
    const x = random() * size, y = random() * size;
    const length = 5 + random() * 10, lean = (random() - 0.5) * 6;
    const shade = (random() - 0.5) * 0.5;
    for (let step = 0; step < length; step++) {
      const column = (Math.round(x + (lean * step) / length) + size) % size;
      const index = (Math.floor(y + step) % size) * size + column;
      field[index] += (0.5 + shade - field[index]) * (0.35 + (step / length) * 0.4);
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < field.length; i++) {
    const value = Math.min(255, Math.max(0, field[i] * 255));
    data.set([value, value, value, 255], i * 4);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  // Half the screen is grass: extra samples here are the most expensive thing a TV could draw.
  texture.anisotropy = isTVMode() ? 1 : 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Mown, slightly worn turf computed from world position: bands, growth patches, a trodden penalty
 * spot and goal mouth. It replaces separate stripe meshes, so there is nothing coplanar to flicker.
 */
export function createTurfMaterial({ light, dark, band, origin, halfWidth, farZ, floodlit = false }: TurfOptions) {
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = {
    turfBlades: { value: createBladeTexture() },
    turfLight: { value: new THREE.Color(light) },
    turfDark: { value: new THREE.Color(dark) },
    turfPool: { value: floodlit ? 1 : 0 },
    turfBand: { value: new THREE.Vector4(band, origin, halfWidth, farZ) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = "varying vec2 vTurf;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n vTurf = (modelMatrix * vec4(position, 1.0)).xz;",
    );
    shader.fragmentShader =
      `varying vec2 vTurf; uniform sampler2D turfBlades; uniform vec3 turfLight; uniform vec3 turfDark; uniform vec4 turfBand; uniform float turfPool;
      // Close to exp(-d), without the cost of exp on a TV.
      float turfFade(vec2 p) { float d = dot(p, p); return 1.0 / (1.0 + d + 0.5 * d * d); }\n` +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float blades = texture2D(turfBlades, vTurf * 0.42).r;
        // The same tile at a much larger scale breaks up the repetition.
        float growth = texture2D(turfBlades, vTurf.yx * 0.021 + 0.37).r;
        float mown = 0.35;
        if (turfBand.x > 0.0) {
          float across = (vTurf.y - turfBand.y) / turfBand.x;
          float edge = clamp(fwidth(across) * 1.5, 0.03, 0.5);
          float wave = abs(fract(across * 0.5) - 0.5) * 2.0;
          float inside = step(abs(vTurf.x), turfBand.z) * step(turfBand.y, vTurf.y) * step(vTurf.y, turfBand.w);
          mown = mix(0.25, smoothstep(0.5 - edge, 0.5 + edge, wave), inside);
        }
        vec3 turf = mix(turfDark, turfLight, mown);
        turf *= 0.62 + blades * 0.78;
        turf *= 0.86 + growth * 0.28;
        vec2 pool = (vTurf - vec2(0.0, 0.5)) / vec2(17.0, 12.0);
        turf *= mix(1.0, 0.42 + 0.7 * turfFade(pool), turfPool);
        // Studs wear the grass around the spot, along the run-up and in the goal mouth.
        vec2 spot = (vTurf - vec2(0.1, 2.35)) / vec2(0.75, 0.95);
        vec2 mouth = (vTurf - vec2(0.0, -3.55)) / vec2(2.3, 0.62);
        float wear = turfFade(spot) * 0.55 + turfFade(mouth) * 0.6;
        wear *= smoothstep(0.32, 0.68, blades * 0.6 + growth * 0.4 + 0.1);
        turf = mix(turf, vec3(0.30, 0.235, 0.12) * (0.7 + blades * 0.6), clamp(wear, 0.0, 0.7));
        diffuseColor.rgb *= turf;`,
      );
  };
  material.customProgramCacheKey = () => "penalty-turf-v3";
  // The shared disposer frees `material.map`; hand this texture over the same way.
  material.addEventListener("dispose", () => uniforms.turfBlades.value.dispose());
  material.name = "mown-turf";
  return material;
}
