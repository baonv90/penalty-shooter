import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { StadiumId, getStadium } from "../constants/stadiums";
import { createStadiumSurroundings, dimScenery } from "./stadium/createStadiumSurroundings";
import { createStadiumActivity } from "./stadium/createStadiumActivity";
import { createStadiumDrive } from "./stadium/createStadiumDrive";
import { createOptimizedPitch, createOptimizedStadium, createPitchLines } from "../utils/models";
import { disposeScene } from "../utils/penaltyPhysics";
import { createStadiumAmbience } from "../utils/stadiumAmbience";
import { useGameStore } from "../store/gameStore";
import { isTVMode, sizeRenderer } from "../utils/tvPreset";
import { optimizeStaticScene } from "../utils/optimizeStaticScene";
import { createHomeGroundGoal } from "./stadium/createHomeGround";
import { createHills } from "../visuals/hills";
import { getLook } from "../constants/looks";
import { getStadiumLayout } from "./stadium/stadiumLayout";
import { createAtmosphere } from "../visuals/atmosphere";
import { createPetals } from "../visuals/particles";
import { createFloodlightGlow, createLedBoards } from "../visuals/venueLights";

export default function StadiumBackdrop({ stadiumId, muted }: { stadiumId: StadiumId; muted: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const preset = useGameStore(state => state.renderPreset);
  const tvMode = isTVMode(preset);
  const ambienceRef = useRef<ReturnType<typeof createStadiumAmbience>>();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => { ambienceRef.current?.update(0.3); }, [muted]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const stadium = getStadium(stadiumId);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !tvMode, powerPreference: "high-performance" });
    } catch {
      setUnavailable(true);
      return;
    }
    setUnavailable(false);
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    // The same art direction as the match, so choosing a venue shows what will be played.
    const look = getLook(stadiumId);
    const atmosphere = createAtmosphere(renderer, scene, look, tvMode);
    const ledBoards = stadiumId === "home-ground" ? undefined : createLedBoards(stadiumId);
    if (ledBoards) scene.add(ledBoards.group);
    const floodlights = look.floodlit ? createFloodlightGlow(getStadiumLayout(stadiumId).roofHeight, tvMode) : undefined;
    if (floodlights) scene.add(floodlights.group);
    const petals = stadiumId === "home-ground" ? createPetals(tvMode) : undefined;
    if (petals) scene.add(petals.object);
    if (stadiumId === "home-ground") scene.add(createHills(0x7fa06a, 0xb9d0cf));
    const camera = new THREE.PerspectiveCamera(56, 1, tvMode ? 1 : 0.5, tvMode ? 700 : 850);
    const crowd = createOptimizedStadium(stadium.seatColor, stadium.awaySeatColor, stadium.seatColor, stadiumId);
    const activity = createStadiumActivity(stadium.seatColor, stadium.awaySeatColor, stadiumId);
    const surroundings = createStadiumSurroundings(stadiumId);
    dimScenery(surroundings, look.scenery);
    if (tvMode) optimizeStaticScene(surroundings);
    scene.add(createOptimizedPitch(stadiumId), createPitchLines(stadiumId), crowd.stadiumGroup,
      surroundings, activity.group);
    if (stadiumId === "home-ground") scene.add(createHomeGroundGoal());
    const drive = createStadiumDrive(camera, stadiumId);
    const ambience = createStadiumAmbience(stadiumId !== "home-ground");
    ambienceRef.current = ambience;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let elapsed = 4;
    let previous: number | undefined;
    let frameTime: number | undefined;
    let stopped = false;
    let prepared = false;
    const resize = () => {
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      camera.aspect = width / height;
      // Frame Home ground more closely so its architecture stays readable.
      camera.fov = stadiumId === "home-ground" ? (width < height ? 65 : 48) : width < height ? 72 : 56;
      camera.updateProjectionMatrix();
      sizeRenderer(renderer, width, height, tvMode);
      if (prepared && motion.matches) renderer.render(scene, camera);
    };
    const render = (time: number) => {
      if (!motion.matches && !document.hidden) frame = requestAnimationFrame(render);
      if (document.hidden) return;
      const interval = tvMode ? 1000 / 30 : 0;
      if (frameTime !== undefined && time - frameTime < interval - 0.5) return;
      frameTime = frameTime === undefined || !interval ? time : frameTime + Math.max(1, Math.floor((time - frameTime + 0.5) / interval)) * interval;
      const delta = previous === undefined ? 0 : (time - previous) / 1000;
      previous = time;
      if (!motion.matches) elapsed += delta;
      drive(elapsed);
      activity.update(motion.matches ? 0 : delta, true);
      crowd.updateCrowd?.(motion.matches ? 0 : elapsed);
      if (!motion.matches) {
        ledBoards?.update(delta, false);
        floodlights?.update(delta, 0);
        petals?.update(delta);
      }
      ambience.update(0.3);
      renderer.render(scene, camera);
    };
    const resume = () => {
      cancelAnimationFrame(frame);
      previous = frameTime = undefined;
      ambience.setSuspended(document.hidden);
      if (!document.hidden && prepared && !stopped) frame = requestAnimationFrame(render);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    void renderer.compileAsync(scene, camera).then(() => {
      if (stopped) return;
      prepared = true;
      resume();
    }).catch(() => { if (!stopped) setUnavailable(true); });
    document.addEventListener("visibilitychange", resume);
    motion.addEventListener("change", resume);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", resume);
      motion.removeEventListener("change", resume);
      ambience.stop();
      ambienceRef.current = undefined;
      disposeScene(scene);
      atmosphere.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [stadiumId, tvMode]);

  return <div ref={containerRef} className="stadium-backdrop" aria-hidden="true">
    {unavailable && <div className="stadium-backdrop-fallback" />}
  </div>;
}
