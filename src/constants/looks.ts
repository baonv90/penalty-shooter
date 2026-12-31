import type { StadiumId } from "./stadiums";

/**
 * Art direction for one venue: a single time of day that drives the sky, lights, fog and grass.
 * Colours are sRGB hex. Everything that sets a mood belongs here, not inside a component.
 */
export interface StadiumLook {
  sky: { top: number; middle: number; horizon: number; /** Cloud cover, 0 to 1. */ clouds: number; cloud: number; stars: boolean };
  /** The main light. At night this is the floodlight bank behind the camera. */
  key: { color: number; intensity: number; position: [number, number, number] };
  /** Sky and bounce light, which keep shadows coloured instead of black. */
  fill: { sky: number; ground: number; intensity: number };
  /** Back light that separates the players from the crowd. Skipped on TVs. */
  rim: { color: number; intensity: number; position: [number, number, number] };
  fog: { color: number; near: number; far: number };
  exposure: number;
  grass: { light: number; dark: number };
  /** Multiplies the crowd so that it stays behind the goal, visually. */
  crowd: number;
  /** Multiplies everything around the pitch, for the same reason. */
  scenery: number;
  /** Floodlights are lit: lamp glow, light shafts and camera flashes. */
  floodlit: boolean;
}

export const LOOKS: Record<StadiumId, StadiumLook> = {
  // Golden hour: low warm sun, long shadows, cool sky.
  arena: {
    sky: { top: 0x3a72b4, middle: 0x9dbfd2, horizon: 0xffd3a1, clouds: 0.5, cloud: 0xffe6cf, stars: false },
    key: { color: 0xffd7a3, intensity: 3.1, position: [-11, 10, 9] },
    fill: { sky: 0xb5d2f0, ground: 0x5f7a45, intensity: 1.35 },
    rim: { color: 0xffb679, intensity: 1.3, position: [9, 7, -12] },
    fog: { color: 0xe9cdb0, near: 90, far: 520 },
    exposure: 1,
    grass: { light: 0x6aa84a, dark: 0x4f8f3e },
    crowd: 0.66,
    scenery: 0.8,
    floodlit: false,
  },
  // A European night under floodlights.
  "san-siro": {
    sky: { top: 0x050a1c, middle: 0x0d1a3d, horizon: 0x2b3c6e, clouds: 0.25, cloud: 0x2a3560, stars: true },
    key: { color: 0xf3f7ff, intensity: 3.2, position: [6, 15, 9] },
    fill: { sky: 0x6f8fd6, ground: 0x27462f, intensity: 0.95 },
    rim: { color: 0x9fc0ff, intensity: 1.9, position: [-8, 9, -12] },
    fog: { color: 0x18244a, near: 40, far: 420 },
    exposure: 1.02,
    grass: { light: 0x58a552, dark: 0x3f8a46 },
    crowd: 0.4,
    scenery: 0.6,
    floodlit: true,
  },
  // Blue hour: the sky is still glowing while the lamps come on.
  "stamford-bridge": {
    sky: { top: 0x1c3568, middle: 0x5c6fa8, horizon: 0xf2a98f, clouds: 0.62, cloud: 0xd993a0, stars: false },
    key: { color: 0xfff0dc, intensity: 2.8, position: [5, 14, 10] },
    fill: { sky: 0x8fa6e4, ground: 0x3a5a3c, intensity: 1.15 },
    rim: { color: 0xffa98a, intensity: 1.6, position: [10, 7, -11] },
    fog: { color: 0x7d7fae, near: 60, far: 460 },
    exposure: 1,
    grass: { light: 0x5ca651, dark: 0x438b45 },
    crowd: 0.5,
    scenery: 0.68,
    floodlit: true,
  },
  // A bright spring afternoon in the garden.
  "home-ground": {
    sky: { top: 0x4a97dc, middle: 0x9fcdec, horizon: 0xe9f4f4, clouds: 0.55, cloud: 0xffffff, stars: false },
    key: { color: 0xfff0d2, intensity: 3, position: [8, 14, 8] },
    fill: { sky: 0xc4e0f5, ground: 0x86a062, intensity: 1.45 },
    rim: { color: 0xfff3dd, intensity: 0.7, position: [-8, 8, -10] },
    fog: { color: 0xdcebf0, near: 110, far: 560 },
    exposure: 0.98,
    grass: { light: 0x7fb858, dark: 0x6ca64c },
    crowd: 1,
    scenery: 1,
    floodlit: false,
  },
};

export const getLook = (id: StadiumId) => LOOKS[id] ?? LOOKS.arena;
