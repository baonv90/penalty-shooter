import * as THREE from "three";
import type { StadiumLook } from "../constants/looks";
import { createSkyTexture } from "./sky";

/**
 * The same panorama as `scene.background`, drawn after everything solid. The stands hide most of the sky,
 * and a TV then skips those pixels instead of painting each of them twice.
 */
function createSkyDome(sky: THREE.Texture) {
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const uv = geometry.attributes.uv;
  // A sphere seen from inside runs the other way round.
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    map: sky, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false,
  }));
  dome.name = "sky-dome";
  dome.renderOrder = -100;
  dome.frustumCulled = false;
  dome.matrixAutoUpdate = false;
  dome.onBeforeRender = (_renderer, _scene, camera) => {
    const radius = (camera as THREE.PerspectiveCamera).far * 0.9;
    dome.matrixWorld.makeScale(radius, radius, radius);
    dome.matrixWorld.setPosition(camera.matrixWorld.elements[12], camera.matrixWorld.elements[13], camera.matrixWorld.elements[14]);
  };
  return dome;
}

/** Sky, fog, lights and tone mapping shared by the match and the home screen. */
export function createAtmosphere(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  look: StadiumLook,
  tv: boolean,
) {
  // Neutral tone mapping keeps shirt and team colours true while highlights roll off softly.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = look.exposure;

  const sky = createSkyTexture(look, tv ? 512 : 1024);
  if (tv) scene.add(createSkyDome(sky));
  else scene.background = sky;
  scene.fog = new THREE.Fog(look.fog.color, look.fog.near, look.fog.far);

  let environment: THREE.WebGLRenderTarget | undefined;
  if (!tv) {
    // Soft sky reflections on the ball, posts and Pokémon. TVs skip this extra lookup per pixel.
    const generator = new THREE.PMREMGenerator(renderer);
    environment = generator.fromEquirectangular(sky);
    generator.dispose();
    scene.environment = environment.texture;
    scene.environmentIntensity = look.floodlit ? 0.5 : 0.3;
  }

  scene.add(new THREE.HemisphereLight(look.fill.sky, look.fill.ground, look.fill.intensity));
  const key = new THREE.DirectionalLight(look.key.color, look.key.intensity);
  key.position.set(...look.key.position);
  scene.add(key, key.target);
  if (!tv) {
    const rim = new THREE.DirectionalLight(look.rim.color, look.rim.intensity);
    rim.position.set(...look.rim.position);
    scene.add(rim);
  }

  return {
    key,
    /** One crisp shadow map that covers only the penalty area. */
    enableShadows(size = 2048) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      const target = new THREE.Vector3(0, 0, -1);
      key.position.copy(target).addScaledVector(new THREE.Vector3(...look.key.position).normalize(), 20);
      key.target.position.copy(target);
      key.castShadow = true;
      key.shadow.mapSize.set(size, size);
      Object.assign(key.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 3, far: 38 });
      key.shadow.normalBias = 0.03;
      key.shadow.radius = 2.5;
    },
    dispose() {
      sky.dispose();
      environment?.dispose();
      key.shadow.dispose();
    },
  };
}
