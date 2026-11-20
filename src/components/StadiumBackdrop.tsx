import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { StadiumId, getStadium } from "../constants/stadiums";
import { createStadiumSurroundings } from "./stadium/createStadiumSurroundings";
import { createStadiumActivity } from "./stadium/createStadiumActivity";
import { createStadiumDrive } from "./stadium/createStadiumDrive";
import { createOptimizedPitch, createOptimizedStadium, createPitchLines } from "../utils/models";
import { disposeScene } from "../utils/penaltyPhysics";
import { createStadiumAmbience } from "../utils/stadiumAmbience";
import { useGameStore } from "../store/gameStore";
import { isTVMode, sizeRenderer } from "../utils/tvPreset";
import { optimizeStaticScene } from "../utils/optimizeStaticScene";
import { createHomeGroundGoal } from "./stadium/createHomeGround";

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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(stadium.sky);
    scene.fog = new THREE.Fog(stadium.sky, tvMode ? 150 : 230, tvMode ? 350 : 580);
    scene.add(new THREE.HemisphereLight(0xe4f3ff, 0x718366, 2));
    const sun = new THREE.DirectionalLight(0xffe4bf, 2.5);
    sun.position.set(-70, 100, 40);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(56, 1, tvMode ? 1 : 0.5, tvMode ? 380 : 850);
    const crowd = createOptimizedStadium(stadium.seatColor, stadium.awaySeatColor, stadium.seatColor, stadiumId);
    const activity = createStadiumActivity(stadium.seatColor, stadium.awaySeatColor, stadiumId);
    const surroundings = createStadiumSurroundings(stadium.seatColor, stadium.awaySeatColor, stadiumId);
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
      crowd.updateCrowd?.(motion.matches ? 0 : elapsed, false);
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
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [stadiumId, tvMode]);

  return <div ref={containerRef} className="stadium-backdrop" aria-hidden="true">
    {unavailable && <div className="stadium-backdrop-fallback" />}
  </div>;
}
