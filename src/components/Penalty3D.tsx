import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { getHexColor } from "../utils/textures";
import {
  createOptimizedPitch,
  createOptimizedStadium,
  createPitchLines,
} from "../utils/models";
import { createGoalkeeper } from "../utils/goalkeepers"; // <-- Import mới
import {
  createKickerPlayer,
  createFemalePlayer,
  type HumanPlayer,
} from "../utils/humanPlayer";
import { createKickerCharacter, KICKER_START } from "../utils/playerAnimation";
import { createGoalNet } from "../visuals/goalNet";
import { createAtmosphere } from "../visuals/atmosphere";
import { createAimGuide } from "../visuals/aimGuide";
import { createBallTrail } from "../visuals/ballTrail";
import { createCameraDirector } from "../visuals/cameraDirector";
import { createConfetti, createPetals, createTurfBurst } from "../visuals/particles";
import { createFloodlightGlow, createLedBoards } from "../visuals/venueLights";
import { createHills } from "../visuals/hills";
import { getLook } from "../constants/looks";
import { getStadiumLayout } from "./stadium/stadiumLayout";
import { createContactShadows } from "../utils/contactShadows";
import { useCareerStore } from "../store/careerStore";
import { useTrainingStore } from "../store/trainingStore";
import { createStadiumAmbience } from "../utils/stadiumAmbience";
import { useStadiumEntrance } from "../hooks/useStadiumEntrance";
import { getGameCameraFov, getGameCameraPosition } from "../utils/gameViewport";
import { createStadiumActivity } from "./stadium/createStadiumActivity";
import { createStadiumSurroundings, dimScenery } from "./stadium/createStadiumSurroundings";
import { usePenaltyPhysics } from "../hooks/usePenaltyPhysics";
import {
  BALL_RADIUS,
  disposeScene,
  ShotOutcome,
} from "../utils/penaltyPhysics";
import { BallType, Difficulty, GKType, Player, useGameStore } from "../store/gameStore";
import { preloadCharizardAssets } from "../utils/charizardAssets";
import { isTVMode, sizeRenderer } from "../utils/tvPreset";
import { optimizeStaticScene } from "../utils/optimizeStaticScene";
import type { createTVProfiler } from "../utils/tvProfiler";
import { drawRewardBall, getKit, isRewardBall, REWARD_BALLS, type RewardBall } from "../constants/rewards";
import { getStadium, type StadiumId } from "../constants/stadiums";
import type { ShotControls, ShotPhase } from "../hooks/useShotCycle";
import type { ShotDetail } from "../utils/shotResult";
import { createBallFire } from "../utils/ballFire";
import { createTrainingTargetMeshes, type TrainingTarget } from "../utils/trainingTargets";

export interface Penalty3DProps {
  shotSpeed?: number;
  difficulty?: Difficulty;
  introActive?: boolean;
  onIntroComplete?: () => void;
  controlsRef?: React.MutableRefObject<ShotControls>;
  onShotResolved?: (outcome: ShotOutcome, detail?: ShotDetail) => void;
  onReplayEnd?: () => void;
  /** The scene is loaded and its first frame is on the way. */
  onSceneReady?: () => void;
  phase: ShotPhase;
  aimValue?: number;
  scaleValue?: number;
  ballTarget: [number, number, number];
  jerseyColor?: string;
  players: Player[];
  gkTargetX?: number;
  gkType?: GKType;
  destroyChanceOverride?: number;
  turn?: 0 | 1;
  /** The current player is on a goal streak: the ball burns and the crowd is louder. */
  onFire?: boolean;
  /** The match is over: the player on screen celebrates to the camera, or takes it hard. */
  finale?: "win" | "lose";
  /** Training: nobody in goal, and targets to hit instead. */
  keeperless?: boolean;
  targets?: TrainingTarget[];
  /** Play somewhere other than the selected stadium. */
  stadiumId?: StadiumId;
}

const BALL_STYLES: Record<Exclude<BallType, RewardBall>, THREE.MeshStandardMaterialParameters> = {
  standard: { color: 0xffffff },
  classic: { color: 0x9a5a2b },
  modern: { color: 0x39ff14, emissive: 0x39ff14, emissiveIntensity: 0.25 },
};

function createRewardBallMaterial(ball: RewardBall) {
  const canvas = document.createElement("canvas");
  drawRewardBall(canvas, ball);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const { glow } = REWARD_BALLS[ball];
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.4,
    metalness: 0.1,
    ...(glow && { emissive: glow.color, emissiveIntensity: glow.intensity }),
  });
}

export default function Penalty3D(props: Penalty3DProps) {
  const { players, gkType, stadiumId: venue } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedStadium = useGameStore((state) => state.stadiumId);
  const stadiumId = venue ?? selectedStadium;
  const ballType = useGameStore((state) => state.ballType);
  const preset = useGameStore((state) => state.renderPreset);
  const tvDiagnostics = useGameStore((state) => state.tvDiagnostics);
  const tvMode = isTVMode(preset);
  const statsRef = useRef<HTMLPreElement>(null);
  const profilerRef = useRef<ReturnType<typeof createTVProfiler>>();
  const freezeScenery = useRef(false);
  const [flickerMarks, setFlickerMarks] = useState(0);
  const needsPokemon =
    players.some((player) =>
      [
        "charizard",
        "pikachu",
        "mewtwo",
        "psyduck",
        "pidgey",
        "gyarados",
        "gengar",
      ].includes(player.gkType),
    ) ||
    [
      "charizard",
      "pikachu",
      "mewtwo",
      "psyduck",
      "pidgey",
      "gyarados",
      "gengar",
    ].includes(gkType);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Sync Props xuống Hook
  const live: Penalty3DProps = {
    shotSpeed: 19,
    difficulty: "medium",
    jerseyColor: "bg-red-600",
    gkTargetX: 0,
    turn: 0,
    ...props,
  };
  const propsRef = useRef(live);
  useEffect(() => {
    propsRef.current = live;
  });

  const { startAnimation } = usePenaltyPhysics(propsRef);
  const createEntrance = useStadiumEntrance();

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    let cancelled = false;
    let cleanup: (() => void) | undefined;
    setLoadError(false);
    const initialize = () => {
      // Get dynamic container dimensions
      const width = container.clientWidth;
      const height = Math.max(container.clientHeight, 1);

      // 1. Perspective Camera aspect ratio calculation
      const camera = new THREE.PerspectiveCamera(
        getGameCameraFov(width / height, stadiumId),
        width / height,
        tvMode ? 1 : 0.5,
        tvMode ? 380 : 800,
      );
      camera.position.set(...getGameCameraPosition(stadiumId));
      camera.lookAt(0, 1.2, -4);

      // 2. Renderer sizing
      const renderer = new THREE.WebGLRenderer({
        antialias: !tvMode,
        alpha: !tvMode,
        powerPreference: "high-performance",
      });
      sizeRenderer(renderer, width, height, tvMode);
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const stadium = getStadium(stadiumId);
      const look = getLook(stadiumId);
      const atmosphere = createAtmosphere(renderer, scene, look, tvMode);
      // TVs use cheap contact shadows instead of a shadow map.
      if (!tvMode) atmosphere.enableShadows();

      // 1. SÂN CỎ & KHÁN ĐÀI (Đã Tối Ưu Tối Đa Bằng InstancedMesh)
      scene.add(createOptimizedPitch(stadiumId));
      scene.add(createPitchLines(stadiumId));

      // 3. UI 3D: hướng sút, độ cao và canh nhịp
      const aimGuide = createAimGuide();
      scene.add(aimGuide.group);

      // 4. KHUNG THÀNH
      const goalGroup = new THREE.Group();
      goalGroup.position.set(0, 0, -4.04);
      const postMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.32,
      });
      const postL = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 2.44, 16),
        postMat,
      );
      postL.position.set(-3.66, 1.22, 0);
      postL.castShadow = true;
      const postR = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 2.44, 16),
        postMat,
      );
      postR.position.set(3.66, 1.22, 0);
      postR.castShadow = true;
      const crossbar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 7.48, 16),
        postMat,
      );
      crossbar.rotation.z = Math.PI / 2;
      crossbar.position.set(0, 2.44, 0);
      crossbar.castShadow = true;

      const goalNet = createGoalNet();
      const goalFrame = new THREE.Group();
      goalFrame.add(postL, postR, crossbar);
      goalGroup.add(goalFrame, goalNet.group);
      scene.add(goalGroup);

      // 5. QUẢ BÓNG
      const createBallMaterial = () => {
        if (isRewardBall(ballType)) return createRewardBallMaterial(ballType);
        const material = new THREE.MeshStandardMaterial({
          ...BALL_STYLES[ballType],
          roughness: 0.4, // Bóng hơi nhám nhẹ giống da thật
          metalness: 0.1,
        });
        material.map = new THREE.TextureLoader().load("/assets/ball2.jpg", undefined, undefined, () => {
          // An unloaded texture renders black; fall back to the plain ball colour.
          material.map = null;
          material.needsUpdate = true;
        });
        return material;
      };
      const ballMat = createBallMaterial();

      const ballCore = new THREE.Mesh(
        new THREE.SphereGeometry(BALL_RADIUS, 32, 32),
        ballMat,
      );
      ballCore.castShadow = true;

      const ballGroup = new THREE.Group();
      ballGroup.position.set(0, 0.15, 2);
      ballGroup.add(ballCore); // Bỏ ballWire đi

      scene.add(ballGroup);
      const ballFire = createBallFire(ballMat);
      scene.add(ballFire.points);
      const trainingTargets = propsRef.current.targets
        ? createTrainingTargetMeshes()
        : undefined;
      if (trainingTargets) scene.add(trainingTargets.group);

      // 6. CẦU THỦ VÀ THỦ MÔN
      const shooterPlayer = createKickerPlayer(
        getKit(propsRef.current.jerseyColor ?? "", getHexColor(propsRef.current.jerseyColor)),
        propsRef.current.players[propsRef.current.turn ?? 0]?.name ?? "PLAYER",
        10,
      );
      const kicker = createKickerCharacter(shooterPlayer);

      const pGroup = new THREE.Group();
      pGroup.position.set(KICKER_START.x, 0, KICKER_START.z);
      pGroup.add(kicker.object);
      scene.add(pGroup);

      // --- 6. KHỞI TẠO THỦ MÔN MỚI ---
      const gkData = createGoalkeeper(propsRef.current.gkType);
      // Career-mode override for special-attack chance (scales with rank)
      if (
        propsRef.current.destroyChanceOverride !== undefined &&
        gkData.pokemon
      ) {
        gkData.pokemon.destroyChance = propsRef.current.destroyChanceOverride;
      }

      // Áp dụng scale đặc trưng của GK (Gấu to, Chồn nhỏ)
      gkData.group.scale.set(gkData.scale, gkData.scale, gkData.scale);

      // Giơ tay nếu là Human (procedural rigs; new player handles its own ready pose)
      if (gkData.armL && gkData.armR) {
        gkData.armL.rotation.z = -0.7;
        gkData.armR.rotation.z = 0.7;
      }

      const gkGroup = new THREE.Group();
      gkGroup.position.set(0, 0, -3.9);
      gkGroup.add(gkData.group);
      gkGroup.visible = !propsRef.current.keeperless;
      scene.add(gkGroup);

      // Home-ground only: a female supporter standing on the left sideline, cheering on goals by player 1.
      let fan: HumanPlayer | undefined;
      if (stadiumId === "home-ground") {
        fan = createFemalePlayer({ name: "AMÉLIE", number: 10 });
        const fanGroup = new THREE.Group();
        fanGroup.position.set(-8, 0, -5);
        fanGroup.lookAt(0, 1, 2);
        fanGroup.add(fan.object as unknown as THREE.Object3D);
        fan.play("idle");
        scene.add(fanGroup);
      }

      const stadiumData = createOptimizedStadium(
        getHexColor(propsRef.current.players[0]?.jerseyColor ?? "bg-red-600"),
        getHexColor(propsRef.current.players[1]?.jerseyColor ?? "bg-blue-600"),
        stadium.seatColor,
        stadiumId,
      );
      scene.add(stadiumData.stadiumGroup);
      const surroundings = createStadiumSurroundings(stadiumId);
      dimScenery(surroundings, look.scenery);
      // Scenery sits outside the shadow frustum, so keep it out of the shadow pass.
      surroundings.traverse((object) => {
        object.castShadow = false;
      });
      scene.add(tvMode ? optimizeStaticScene(surroundings) : surroundings);
      // With a shadow map these only ground the feet; on TVs they are the whole shadow.
      const contactShadows = createContactShadows(ballGroup, pGroup, gkGroup, tvMode ? 1 : 0.5);
      scene.add(contactShadows.group);

      // 7. HIỆU ỨNG HÌNH ẢNH
      const confetti = createConfetti(tvMode);
      const turfBurst = createTurfBurst(look.grass.dark);
      const ballTrail = createBallTrail(BALL_RADIUS);
      scene.add(confetti.object, turfBurst.object, ballTrail.object);
      const petals = stadiumId === "home-ground" ? createPetals(tvMode) : undefined;
      if (petals) scene.add(petals.object);
      if (stadiumId === "home-ground") scene.add(createHills(0x7fa06a, 0xb9d0cf));
      const ledBoards = stadiumId === "home-ground" ? undefined : createLedBoards(stadiumId);
      if (ledBoards) scene.add(ledBoards.group);
      const floodlights = look.floodlit
        ? createFloodlightGlow(getStadiumLayout(stadiumId).roofHeight, tvMode)
        : undefined;
      if (floodlights) scene.add(floodlights.group);
      const director = createCameraDirector(camera, getGameCameraPosition(stadiumId), {
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        baseFov: () => getGameCameraFov(camera.aspect, stadiumId),
      });
      const activity = createStadiumActivity(
        getHexColor(propsRef.current.players[0]?.jerseyColor),
        getHexColor(propsRef.current.players[1]?.jerseyColor ?? "bg-blue-600"),
        stadiumId,
      );
      scene.add(activity.group);
      const ambience = createStadiumAmbience(stadiumId !== "home-ground");
      const handleVisibility = () => ambience.setSuspended(document.hidden);
      document.addEventListener("visibilitychange", handleVisibility);
      handleVisibility();
      const updateEntrance = propsRef.current.introActive
        ? createEntrance(camera, {
            stadiumId,
            roofHeight:
              stadiumId === "home-ground"
                ? 0
                : stadiumId === "san-siro"
                  ? 34
                  : 26,
            shouldSkip: () => !propsRef.current.introActive,
            onProgress: (progress) => ambience.update(progress),
            onComplete: () => propsRef.current.onIntroComplete?.(),
          })
        : undefined;

      // START HOOK VẬT LÝ
      const cleanupAnimation = startAnimation({
        tvMode,
        diagnostics:
          tvDiagnostics && statsRef.current
            ? {
                output: statsRef.current,
                freezeScenery: () => freezeScenery.current,
                onReady: (profiler) => {
                  profilerRef.current = profiler;
                },
              }
            : undefined,
        onReady: () => {
          if (cancelled) return;
          setLoading(false);
          propsRef.current.onSceneReady?.();
        },
        onError: (error) => {
          console.error("Could not prepare stadium shaders", error);
          if (!cancelled) {
            setLoading(false);
            setLoadError(true);
          }
        },
        updateEntrance,
        updateSurroundings: (delta, entering) =>
          activity.update(delta, stadiumId === "home-ground" || entering),
        updateAmbience: (time, entering, celebrating, excited) => {
          if (!entering) ambience.updateMatch(time, celebrating, excited);
        },
        scene,
        camera,
        renderer,
        ballGroup,
        pGroup,
        aimGuide,
        updateBallFire: (delta, active) => ballFire.update(delta, ballGroup, active),
        updateTargets: trainingTargets?.update,
        goalNet,
        confetti,
        turfBurst,
        ballTrail,
        director,
        updateVenue: (delta, excitement, celebrating) => {
          petals?.update(delta);
          ledBoards?.update(delta, celebrating);
          floodlights?.update(delta, excitement);
        },
        updateContactShadows: contactShadows.update,
        kicker,
        gkData,
        gkGroup,
        goalFrame,
        fan,
        stadiumData,
      });

      const handleResize = () => {
        if (!containerRef.current) return;
        const newWidth = container.clientWidth;
        const newHeight = Math.max(container.clientHeight, 1);

        // Update Camera aspect ratio & projection matrix
        camera.aspect = newWidth / newHeight;
        camera.fov = getGameCameraFov(camera.aspect, stadiumId);
        camera.updateProjectionMatrix();

        // Update Renderer resolution
        sizeRenderer(renderer, newWidth, newHeight, tvMode);
      };

      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      // Cleanup
      return () => {
        resizeObserver.disconnect();
        cleanupAnimation();
        document.removeEventListener("visibilitychange", handleVisibility);
        ambience.stop();
        disposeScene(scene);
        atmosphere.dispose();
        renderer.dispose();
        if (container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
      };
    };
    const start = () => {
      if (cancelled) return;
      try {
        cleanup = initialize();
      } catch (error) {
        console.error("Could not initialize the game", error);
        setLoading(false);
        setLoadError(true);
      }
    };
    setLoading(true);
    if (needsPokemon) {
      void preloadCharizardAssets([
        ...players.map((player) => player.gkType),
        ...(gkType ? [gkType] : []),
      ])
        .then(start)
        .catch((error) => {
          if (cancelled) return;
          console.error("Could not load Pokémon", error);
          setLoading(false);
          setLoadError(true);
        });
    } else start();
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [
    startAnimation,
    createEntrance,
    stadiumId,
    needsPokemon,
    ballType,
    tvMode,
    tvDiagnostics,
  ]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-0 relative overflow-hidden shadow-2xl"
    >
      {loading && (
        <div
          role="status"
          className="absolute inset-0 z-40 grid place-items-center bg-slate-950 text-white"
        >
          Preparing stadium…
        </div>
      )}
      {tvDiagnostics && (
        <div
          onClick={(event) => event.stopPropagation()}
          className="absolute bottom-3 left-3 z-30 max-w-[95%] rounded-lg bg-black/85 p-3 text-xs text-white"
        >
          <pre ref={statsRef} className="whitespace-pre-wrap">
            Waiting for first frame…
          </pre>
          <label className="flex min-h-[36px] items-center gap-2">
            <input
              type="checkbox"
              onChange={(event) => {
                freezeScenery.current = event.target.checked;
              }}
            />
            Freeze camera and scenery
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded border border-slate-500 px-3 py-2"
              onClick={() => profilerRef.current?.download()}
            >
              Save profile
            </button>
            <button
              type="button"
              className="rounded border border-slate-500 px-3 py-2"
              onClick={() => {
                profilerRef.current?.markFlicker();
                setFlickerMarks((count) => count + 1);
              }}
            >
              Mark flicker ({flickerMarks})
            </button>
          </div>
        </div>
      )}
      {loadError && (
        <div
          role="alert"
          className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-slate-950 p-6 text-center text-white"
        >
          <p>Could not load the goalkeeper. Please try again.</p>
          <button
            type="button"
            className="rounded-lg bg-green-600 px-5 py-3"
            onClick={(event) => {
              event.stopPropagation();
              const career = useCareerStore.getState();
              const training = useTrainingStore.getState();
              if (career.active) career.exitCareer();
              else if (training.active) training.exit();
              else useGameStore.getState().resetGame();
            }}
          >
            Back to home
          </button>
        </div>
      )}
    </div>
  );
}
