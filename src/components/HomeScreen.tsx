import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Gift, MapPin, Play, Settings2, Target, Trophy, Volume2, VolumeX, X } from "lucide-react";
import { getStadium } from "../constants/stadiums";
import { useGameStore } from "../store/gameStore";
import { useCareerStore } from "../store/careerStore";
import { useTrainingStore } from "../store/trainingStore";
import { initAudio } from "../utils/audio";
import Settings from "./Settings";
import Leaderboard from "./Leaderboard";
import Rewards from "./Rewards";
import { isRewardBall, REWARDS } from "../constants/rewards";
import { useRewardStore } from "../store/rewardStore";
import StadiumBackdrop from "./StadiumBackdrop";
import StadiumPicker from "./StadiumPicker";

function StadiumIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <ellipse cx="12" cy="9" rx="9" ry="4" /><path d="M3 9v7c0 2.2 4 4 9 4s9-1.8 9-4V9M7 12v6m5-5v7m5-8v6M6 6V3m12 3V3M9 5V2m6 3V2" />
  </svg>;
}

export default function HomeScreen({ muted, onToggleMute }: { muted: boolean; onToggleMute: () => void }) {
  const [panel, setPanel] = useState<"home" | "settings" | "stadiums" | "leaderboard" | "rewards">("home");
  const stadiumId = useGameStore(state => state.stadiumId);
  const startGame = useGameStore(state => state.startGame);
  const startCareer = useCareerStore(state => state.startCareer);
  const players = useGameStore(state => state.players);
  const beaten = useRewardStore(state => state.beaten);
  const stadium = getStadium(stadiumId);
  const dialogRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (panel === "home") return;
    const launcher = document.activeElement as HTMLElement | null;
    // Keep keyboard and assistive-technology focus inside the open panel.
    homeRef.current?.setAttribute("inert", "");
    const focusFrame = requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus());
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel("home");
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>("button, input, select, [tabindex='0']");
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => {
      cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", keydown);
      homeRef.current?.removeAttribute("inert");
      launcher?.focus();
    };
  }, [panel]);

  const quickPlay = () => {
    initAudio();
    const { ballType } = useGameStore.getState();
    useGameStore.getState().updateSettings("medium", isRewardBall(ballType) ? ballType : "standard", "button");
    useGameStore.getState().setGraphicsMode("3d");
    startGame();
  };

  const startSoloLeague = () => {
    initAudio();
    useGameStore.getState().setGraphicsMode("3d");
    startCareer(players[0].name);
  };

  const startTraining = () => {
    initAudio();
    useTrainingStore.getState().start();
  };

  return (
    <div className="home-screen" onPointerDown={initAudio} onKeyDown={initAudio} style={{ "--venue-color": stadium.color } as React.CSSProperties}>
      <StadiumBackdrop stadiumId={stadiumId} muted={muted} />
      <div className="home-vignette" />
      <div className="home-content" ref={homeRef} aria-hidden={panel !== "home" ? true : undefined}>
        <section className="home-hero" aria-labelledby="home-title">
          <p className="home-eyebrow"><span /> TWO PLAYERS. ONE MOMENT. <span /></p>
          <h1 id="home-title">PENALTY<span>SHOOTOUT<span className="home-title-dot">.</span></span></h1>
          <p className="home-tagline">{stadiumId === "home-ground" ? "Your home pitch. Make your moment." : "The crowd is waiting. Make your moment."}</p>
          <div className="home-actions">
            <button type="button" className="home-play" onClick={quickPlay}><Play size={19} fill="currentColor" /><span>Play</span><ChevronRight size={20} /></button>
            <button type="button" className="home-settings" onClick={startSoloLeague}><Trophy size={18} /><span>Solo League</span></button>
            <button type="button" className="home-settings" onClick={startTraining}><Target size={18} /><span>Training Ground</span></button>
            <button type="button" className="home-settings" onClick={() => setPanel("settings")}><Settings2 size={18} /><span>Settings</span></button>
          </div>
          <p className="home-play-caption">DEFAULT RULES <span>·</span> LOCAL 2 PLAYER <span>·</span> SOLO MODE</p>
        </section>
        <footer className="home-footer">
          <div className="home-tools">
            <button type="button" className="home-icon-button" onClick={onToggleMute} aria-label={muted ? "Unmute audio" : "Mute audio"} aria-pressed={muted} title={muted ? "Unmute audio" : "Mute audio"}>{muted ? <VolumeX size={21} /> : <Volume2 size={21} />}</button>
            <span className="home-tool-divider" />
            <button type="button" className="home-icon-button home-stadium-button" onClick={() => setPanel("leaderboard")} aria-label="Leaderboard" title="Leaderboard"><Trophy size={18} /><span>Leaderboard</span><ArrowUpRight size={15} /></button>
            <span className="home-tool-divider" />
            <button type="button" className="home-icon-button home-stadium-button" onClick={() => setPanel("rewards")} aria-label={`Rewards, ${beaten} of ${REWARDS.length} unlocked`} title="Rewards"><Gift size={18} /><span>Rewards {beaten}/{REWARDS.length}</span><ArrowUpRight size={15} /></button>
            <span className="home-tool-divider" />
            <button type="button" className="home-icon-button home-stadium-button" onClick={() => setPanel("stadiums")} aria-label="Change stadium" title="Change stadium"><StadiumIcon /><span>Change stadium</span><ArrowUpRight size={15} /></button>
          </div>
          <div className="home-location"><MapPin size={16} /><div><span className="home-location-caption">TONIGHT'S GROUND</span><span className="home-location-name">{stadium.name}<span>{stadium.city}</span></span></div></div>
        </footer>
      </div>
      {panel !== "home" && (
        <div className="home-modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setPanel("home"); }}>
          <div className={`home-panel ${panel === "settings" || panel === "rewards" ? "home-panel-settings" : ""}`} role="dialog" aria-modal="true" aria-labelledby="home-panel-title" ref={dialogRef}>
            <div className="home-panel-header">
              <div>
                <p className="home-panel-eyebrow">
                  {panel === "settings" ? "MAKE IT YOUR MATCH" : panel === "leaderboard" || panel === "rewards" ? "SOLO LEAGUE" : "CHOOSE YOUR GROUND"}
                </p>
                <h2 id="home-panel-title">
                  {panel === "settings" ? "Match settings" : panel === "leaderboard" ? "Leaderboard" : panel === "rewards" ? "Rewards" : "Choose your ground"}
                </h2>
              </div>
              <button className="home-icon-button" type="button" onClick={() => setPanel("home")} aria-label="Back to home"><X size={21} /></button>
            </div>
            {panel === "settings" ? <Settings /> : panel === "leaderboard" ? (
              <>
                <p className="home-panel-intro">Top scores from Solo League runs. Defeat all 8 Pokémon keepers to become a legend.</p>
                <Leaderboard />
                <div className="home-panel-footer">
                  <button type="button" className="home-back-link" onClick={() => setPanel("home")}><ArrowLeft size={16} /> Back</button>
                  <button type="button" className="home-confirm" onClick={startSoloLeague}><Trophy size={17} /> Start Solo League</button>
                </div>
              </>
            ) : panel === "rewards" ? (
              <>
                <p className="home-panel-intro">Beat each Solo League keeper to unlock a ball, a kit or a goal celebration. In Solo League and training you wear what {players[0].name.trim() || "Player 1"} has chosen.</p>
                <Rewards />
                <div className="home-panel-footer">
                  <button type="button" className="home-back-link" onClick={() => setPanel("home")}><ArrowLeft size={16} /> Back</button>
                  <button type="button" className="home-confirm" onClick={startSoloLeague}><Trophy size={17} /> Start Solo League</button>
                </div>
              </>
            ) : <>
              <p className="home-panel-intro">Different grounds. Different atmospheres. Pick where you play.</p>
              <StadiumPicker />
              <div className="home-panel-footer"><button type="button" className="home-back-link" onClick={() => setPanel("home")}><ArrowLeft size={16} /> Back</button><button type="button" className="home-confirm" onClick={() => setPanel("home")}><Check size={17} /> {stadium.name}</button></div>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
