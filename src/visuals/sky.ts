import * as THREE from "three";
import type { StadiumLook } from "../constants/looks";

const rgb = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

/** Repeating value noise, so the sky has no seam where its two edges meet. */
function createNoise(period: number, seed: number) {
  const values = new Float32Array(period * period);
  let state = seed;
  for (let i = 0; i < values.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    values[i] = state / 4294967296;
  }
  return (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (ix: number, iy: number) =>
      values[(((iy % period) + period) % period) * period + (((ix % period) + period) % period)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
  };
}

/**
 * Paints gradient, clouds, sun glow and stars into one panorama when the scene loads.
 * Drawing it each frame then costs a single texture lookup, which a TV can afford.
 */
export function createSkyTexture(look: StadiumLook, width: number) {
  const height = width / 2;
  const data = new Uint8Array(width * height * 4);
  const top = rgb(look.sky.top), middle = rgb(look.sky.middle), horizon = rgb(look.sky.horizon);
  const cloudColor = rgb(look.sky.cloud), glow = rgb(look.key.color);
  const noise = createNoise(64, 7919);
  const sun = new THREE.Vector3(...look.key.position).normalize();
  let state = 4321;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let row = 0; row < height; row++) {
    // Data textures start at the bottom row.
    const elevation = ((row + 0.5) / height - 0.5) * Math.PI;
    const up = Math.sin(elevation), flat = Math.cos(elevation);
    const altitude = Math.max(0, up);
    const low = Math.min(1, altitude / 0.22), high = Math.min(1, Math.max(0, (altitude - 0.12) / 0.75));
    const lowMix = low * low * (3 - 2 * low), highMix = Math.sqrt(high);
    // Clouds thin out at the zenith and at the horizon, where they would look stretched.
    const band = Math.min(1, altitude / 0.08) * (1 - Math.min(1, Math.max(0, (altitude - 0.55) / 0.4)));
    for (let column = 0; column < width; column++) {
      const angle = ((column + 0.5) / width - 0.5) * Math.PI * 2;
      const u = ((column + 0.5) / width) * 64;
      const v = altitude * 34;
      let cover = 0;
      if (band > 0 && look.sky.clouds > 0) {
        const value =
          noise(u * 0.25, v * 0.4) * 0.5 + noise(u * 0.5, v) * 0.27 + noise(u, v * 2.1) * 0.15 + noise(u * 2, v * 4) * 0.08;
        const edge = 0.78 - look.sky.clouds * 0.42;
        const amount = Math.min(1, Math.max(0, (value - edge) / 0.24));
        cover = amount * amount * (3 - 2 * amount) * band * 0.85;
      }
      const facing = Math.max(0, Math.cos(angle) * flat * sun.x + up * sun.y + Math.sin(angle) * flat * sun.z);
      const halo = look.sky.stars ? 0 : Math.pow(facing, 7) * 0.4 + Math.pow(facing, 90) * 0.6;
      const star = look.sky.stars && altitude > 0.1 && random() > 0.9985 ? 90 + random() * 130 : 0;
      // A little noise hides colour banding on 8-bit panels.
      const dither = random() * 1.6 - 0.8;
      const offset = (row * width + column) * 4;
      for (let channel = 0; channel < 3; channel++) {
        let value = horizon[channel] + (middle[channel] - horizon[channel]) * lowMix;
        value += (top[channel] - value) * highMix;
        value += (cloudColor[channel] - value) * cover;
        value += (glow[channel] - value) * Math.min(1, halo);
        data[offset + channel] = Math.min(255, Math.max(0, value + star * (1 - cover) + dither));
      }
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
