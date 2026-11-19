import * as THREE from "three";

/** Fixed geometry and particle pools for wind and water saves. */
export function createKeeperPushEffects() {
  const group = new THREE.Group();
  group.name = "keeper-wind-water";
  const uniforms = { time: { value: 0 }, opacity: { value: 0 }, water: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `varying vec2 vUv; uniform float time; uniform float water;
      void main() { vUv = uv; vec3 p = position;
        float ripple = sin(uv.y * 35.0 - time * 28.0 + uv.x * 12.0) * .04;
        p.x += ripple; p.z += ripple;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float time; uniform float opacity; uniform float water;
      void main() {
        float swirl = pow(.5 + .5 * sin(vUv.x * 25.13 + vUv.y * 45.0 - time * 32.0), 4.0);
        vec3 color = mix(vec3(.68,.82,.88), vec3(.12,.65,1.0), water);
        color = mix(color, vec3(.9,.98,1.0), swirl * .7);
        gl_FragColor = vec4(color, opacity * (.22 + swirl * .75)); }`,
  });
  const tornado = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.08, 1, 28, 12, true), material);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.12, 1, 16, 8, true), material);
  const positions = new THREE.Float32BufferAttribute(new Float32Array(60 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  const particles = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xc9efff, size: 0.095, transparent: true, opacity: 0.7, depthWrite: false,
  }));
  particles.frustumCulled = false;
  group.add(tornado, beam, particles);
  const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 32),
    new THREE.MeshBasicMaterial({ color: 0xd4f4ff, transparent: true, opacity: 0,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  group.add(shockwave);
  const origin = new THREE.Vector3();
  const impact = new THREE.Vector3();
  const end = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  let age = -1;
  let attackElapsed = 0;
  return {
    group,
    reset() { age = -1; attackElapsed = 0; group.visible = false; },
    deflect(position: THREE.Vector3) { impact.copy(position); age = 0; },
    update(delta: number, time: number, source: THREE.Object3D | undefined, ball: THREE.Vector3, active: boolean, water: boolean) {
      if (age >= 0) age += delta;
      const fade = age < 0 ? 1 : Math.max(0, 1 - age / 1.05);
      group.visible = active && fade > 0;
      if (!group.visible || !source) return;
      attackElapsed += delta;
      source.getWorldPosition(origin);
      end.copy(age < 0 ? ball : impact);
      uniforms.time.value = time;
      uniforms.opacity.value = fade;
      uniforms.water.value = water ? 1 : 0;
      tornado.visible = !water;
      beam.visible = water;
      if (water) {
        axis.subVectors(end, origin);
        beam.position.lerpVectors(origin, end, 0.5);
        const pulse = 1.9 + Math.sin(time * 40) * 0.15;
        beam.scale.set(pulse, axis.length(), pulse);
        beam.quaternion.setFromUnitVectors(up, axis.normalize());
      } else {
        const progress = THREE.MathUtils.smoothstep(attackElapsed / 0.12, 0, 1);
        tornado.position.lerpVectors(origin, end, progress);
        tornado.position.y = Math.max(1.3, end.y);
        tornado.scale.set(2.1, 2.6, 2.1);
        tornado.rotation.y = time * 12;
      }
      shockwave.visible = age >= 0;
      if (shockwave.visible) {
        shockwave.position.copy(impact);
        axis.subVectors(end, origin).normalize();
        shockwave.quaternion.setFromUnitVectors(forward, water ? axis : up);
        shockwave.scale.setScalar(0.25 + age * 3.5);
        shockwave.material.opacity = fade * 0.8;
        shockwave.material.color.setHex(water ? 0xa6eaff : 0xd4ddd5);
      }
      particles.material.color.setHex(water ? 0x96ddff : 0xb6b5a2);
      particles.material.opacity = fade * 0.7;
      for (let i = 0; i < positions.count; i++) {
        const t = (time * (water ? 4 : 1.5) + i / positions.count) % 1;
        const angle = time * 15 + i * 2.4;
        const radius = water ? 0.08 + t * 0.45 : 0.18 + t * 1.45;
        positions.setXYZ(i,
          (water ? origin.x + (end.x - origin.x) * t : tornado.position.x) + Math.cos(angle) * radius,
          water ? origin.y + (end.y - origin.y) * t + Math.sin(angle) * radius : tornado.position.y - 1.3 + t * 2.6,
          (water ? origin.z + (end.z - origin.z) * t : tornado.position.z) + Math.sin(angle) * radius);
        if (age >= 0 && i % 2 === 0) {
          const spread = age * (1.8 + i % 5 * 0.3);
          positions.setXYZ(i, impact.x + Math.cos(angle) * spread,
            Math.max(0.04, impact.y + age * (2 + i % 3) - 4.905 * age * age),
            impact.z + Math.sin(angle) * spread);
        }
      }
      positions.needsUpdate = true;
    },
  };
}
