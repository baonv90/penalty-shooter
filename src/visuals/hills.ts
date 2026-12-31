import * as THREE from "three";

/** As the lit garden ground looks by day. */
const MEADOW = 0x93a874;

/** A ring of low hills that closes the horizon where open ground would fade into nothing. */
export function createHills(near: number, far: number) {
  const positions: number[] = [], colors: number[] = [];
  const low = new THREE.Color(near), high = new THREE.Color(far), meadow = new THREE.Color(MEADOW);
  const segments = 72;
  for (const [radius, base, seed, mix] of [[300, 16, 1.7, 0.7], [250, 9, 4.1, 0]]) {
    const color = low.clone().lerp(high, mix);
    const top = (i: number) => {
      const a = ((i % segments) / segments) * Math.PI * 2;
      return base * (1 + 0.45 * Math.sin(a * 5 + seed) + 0.3 * Math.sin(a * 11 + seed * 2) + 0.12 * Math.sin(a * 23));
    };
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2, b = ((i + 1) / segments) * Math.PI * 2;
      const ax = Math.cos(a) * radius, az = Math.sin(a) * radius, bx = Math.cos(b) * radius, bz = Math.sin(b) * radius;
      positions.push(ax, -2, az, bx, -2, bz, bx, top(i + 1), bz, ax, -2, az, bx, top(i + 1), bz, ax, top(i), az);
      const shade = 0.94 + 0.06 * Math.sin(i * 1.9);
      for (let v = 0; v < 6; v++) colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
  }
  // Meadow between the gardens and the hills. On a TV the detailed ground stops after 74 m.
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2, b = ((i + 1) / segments) * Math.PI * 2;
    const point = (angle: number, radius: number) => [Math.cos(angle) * radius, -0.3, Math.sin(angle) * radius + (radius < 100 ? 18 : 0)];
    const [p, q, r, s] = [point(a, 60), point(b, 60), point(b, 255), point(a, 255)];
    positions.push(...p, ...r, ...q, ...p, ...s, ...r);
    for (const color of [meadow, low, meadow, meadow, low, low]) colors.push(color.r, color.g, color.b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.name = "horizon-hills";
  return mesh;
}
