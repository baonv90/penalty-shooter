import { useState, useEffect, useRef, useCallback } from "react";
import type { ShotOutcome } from "../utils/penaltyPhysics";
import { createShot, chooseKeeperDive, getAimTargetX } from "../utils/shotSimulation";
import { randomizeShotQuality } from "../utils/shotQuality";
import Penalty3D from "./Penalty3D";
import { useGameStore } from "../store/gameStore";
import { useVoiceShoot } from "../hooks/useVoiceShoot";

export default function GameBoard3D() {
  const { difficulty, players, turn, gamePhase, setShooting, recordShot, matchId, shootMethod } =
    useGameStore();

  const currentPlayer = players[turn];

  const opponentIndex = (turn + 1) % players.length;
  const currentGK = players[opponentIndex];

  // Các phase: aiming (chọn hướng) -> timing (chọn lực/độ chuẩn) -> shooting -> result
  const [phase, setPhase] = useState<
    "aiming" | "timing" | "shooting" | "result"
  >("aiming");

  // Frame-by-frame controls are read directly by the 3D loop, without React renders.
  const controlsRef = useRef({ aimValue: 0.5, scaleValue: 3 });
  const [introActive, setIntroActive] = useState(true);
  const finishIntro = useCallback(() => setIntroActive(false), []);

  const [resultMsg, setResultMsg] = useState("");
  const [ballTarget, setBallTarget] = useState<[number, number, number]>([
    0, 0, 0,
  ]);
  const [shotSpeed, setShotSpeed] = useState(19);
  const [gkTargetX, setGkTargetX] = useState<number>(0);

  const aimDirRef = useRef<number>(1);
  const scaleDirRef = useRef<number>(1);
  const chosenTargetX = useRef<number>(0); // Tọa độ X người chơi chọn sút

  // Tốc độ vòng canh nhịp chất lượng theo độ khó
  const ringSpeed =
    difficulty === "easy" ? 0.035 : difficulty === "medium" ? 0.05 : 0.075;

  // ---------------------------------------------------------
  // VÒNG LẶP ANIMATION HOẠT ĐỘNG DỰA THEO PHASE
  // ---------------------------------------------------------
  useEffect(() => {
    if (
      introActive ||
      gamePhase !== "playing" ||
      (phase !== "aiming" && phase !== "timing")
    )
      return;

    let animId: number;

    let previousTime: number | undefined;
    const loop = (time: number) => {
      const frameScale =
        previousTime === undefined
          ? 1
          : Math.min((time - previousTime) / (1000 / 60), 3);
      previousTime = time;
      // PHASE 1: Quét mũi tên chọn hướng sút (Góc sút)
      if (phase === "aiming") {
        const prev = controlsRef.current.aimValue;
        let next = prev + 0.018 * frameScale * aimDirRef.current;
        if (next >= 1) {
          next = 1;
          aimDirRef.current = -1;
        }
        if (next <= 0) {
          next = 0;
          aimDirRef.current = 1;
        }
        controlsRef.current.aimValue = next;
      }
      // PHASE 2: Phóng to/thu nhỏ Vòng Canh Nhịp Chất Lượng (Quality Ring)
      else if (phase === "timing") {
        const prev = controlsRef.current.scaleValue;
        let next = prev + ringSpeed * frameScale * scaleDirRef.current;
        if (next >= 3) {
          next = 3;
          scaleDirRef.current = -1;
        }
        if (next <= 1) {
          next = 1;
          scaleDirRef.current = 1;
        }
        controlsRef.current.scaleValue = next;
      }
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [phase, gamePhase, ringSpeed, introActive]);

  // ---------------------------------------------------------
  // XỬ LÝ HÀNH ĐỘNG NHẤN PHÍM / CLICK (2 NHỊP)
  // ---------------------------------------------------------
  const handleInput = () => {
    if (introActive) { finishIntro(); return; }
    if (gamePhase !== "playing" || shotResolved.current) return;

    // NHỊP 1: BẤM LẦN 1 -> CHỐT HƯỚNG SÚT
    if (phase === "aiming") {
      // The sweep extends past both posts so corners can be selected before the turn.
      chosenTargetX.current = getAimTargetX(controlsRef.current.aimValue);
      const quality = randomizeShotQuality();
      controlsRef.current.scaleValue = quality.scaleValue;
      scaleDirRef.current = quality.direction;
      setPhase("timing"); // Chuyển sang nhịp 2
    }
    // NHỊP 2: BẤM LẦN 2 -> CHỐT CHẤT LƯỢNG CÚ SÚT & THỰC HIỆN SÚT
    else if (phase === "timing") {
      setPhase("shooting");
      setShooting(true);

      const shot = createShot(
        chosenTargetX.current,
        controlsRef.current.scaleValue,
      );
      setBallTarget(shot.target);
      setShotSpeed(shot.speed);
      setGkTargetX(
        chooseKeeperDive(
          shot.target[0],
          difficulty,
          currentGK?.gkType ?? "human",
          controlsRef.current.scaleValue,
        ),
      );
    }
  };

  const voiceEnabled = shootMethod === "voice" && gamePhase === "playing";
  const voiceStatus = useVoiceShoot(voiceEnabled, () => {
    if (!introActive) handleInput();
  });

  const resultTimer = useRef<ReturnType<typeof setTimeout>>();
  const shotResolved = useRef(false);
  const onShotResolved = useCallback(
    (outcome: ShotOutcome) => {
      if (shotResolved.current) return;
      shotResolved.current = true;
      setPhase("result");
      setResultMsg(
        {
          save: "Saved!",
          goal: "Goal!",
          post: "Post!",
          crossbar: "Crossbar!",
          miss: "Miss!",
          burn: currentGK?.gkType === "mewtwo" ? "Destroyed!" : currentGK?.gkType === "pikachu" ? "Zapped!" : currentGK?.gkType === "gengar" ? "Cursed!" : "Burned!",
        }[outcome],
      );
      resultTimer.current = setTimeout(() => {
        setResultMsg("");
        const quality = randomizeShotQuality();
        controlsRef.current.scaleValue = quality.scaleValue;
        scaleDirRef.current = quality.direction;
        controlsRef.current.aimValue = 0.5;
        setPhase("aiming");
        shotResolved.current = false;
        recordShot(outcome === "save" || outcome === "burn" ? "miss" : outcome === "crossbar" ? "post" : outcome, matchId);
      }, outcome === "burn" ? 2800 : 1700);
    },
    [recordShot, matchId, currentGK?.gkType],
  );

  useEffect(() => () => clearTimeout(resultTimer.current), []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (gamePhase !== "playing" || (e.target instanceof HTMLElement && e.target.closest("button, input, select, textarea, [contenteditable]"))) return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        if (!e.repeat) handleInput();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  return (
    <div
      className="w-full h-full min-h-0 [container-type:size] flex flex-col items-center justify-center bg-slate-950 text-white select-none relative overflow-hidden"
      onClick={handleInput}
    >
      {/* Frame Game 3D */}
      <div className="w-full h-full min-h-0 relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center">
        {/* Truyền gkTargetX để thủ môn thực sự bay người */}
        <Penalty3D
          introActive={introActive}
          onIntroComplete={finishIntro}
          onShotResolved={onShotResolved}
          phase={phase}
          controlsRef={controlsRef}
          aimValue={controlsRef.current.aimValue}
          scaleValue={controlsRef.current.scaleValue}
          difficulty={difficulty}
          shotSpeed={shotSpeed}
          ballTarget={ballTarget}
          jerseyColor={currentPlayer?.jerseyColor || "bg-red-600"}
          players={players}
          turn={turn}
          gkType={currentGK?.gkType || "human"}
          gkTargetX={gkTargetX}
        />
        {introActive && <button type="button" onClick={event => { event.stopPropagation(); finishIntro(); }} className="absolute bottom-5 right-5 z-30 rounded-xl bg-slate-950/80 px-5 py-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-400">Skip entrance · OK / Enter</button>}

        {voiceEnabled && !introActive && (phase === "aiming" || phase === "timing") && (
          <div role="status" className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-slate-900/90 border border-green-500/50 text-green-400 font-bold rounded-full text-xs whitespace-nowrap pointer-events-none">
            {voiceStatus === "unavailable"
              ? "Microphone unavailable. Tap or press OK."
              : phase === "aiming" ? "🎙️ Shout to aim!" : "🎙️ Shout to shoot!"}
          </div>
        )}

        {/* Thông báo kết quả sút */}
        {resultMsg && (
          <div className="absolute inset-x-0 top-3 sm:top-6 flex justify-center px-4 z-30 pointer-events-none">
            <h2 className="shot-result-text" role="status" aria-live="polite" aria-atomic="true">
              {resultMsg}
            </h2>
          </div>
        )}
      </div>
    </div>
  );
}
