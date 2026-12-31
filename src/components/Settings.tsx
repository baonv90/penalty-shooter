import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  useGameStore,
  Difficulty,
  BallType,
  ShootMethod,
  AVAILABLE_COLORS,
  GKType,
} from "../store/gameStore";
import { STADIUMS } from "../constants/stadiums";
import { REWARDS } from "../constants/rewards";
import { isUnlocked, useRewardStore } from "../store/rewardStore";
import { initAudio } from "../utils/audio";
import { detectTV, type RenderPreset } from "../utils/tvPreset";
import KeeperIcon from "./KeeperIcon";

const KEEPERS: { type: GKType; label: string; trait: string }[] = [
  { type: "human", label: "Human", trait: "Balanced" },
  { type: "pidgey", label: "Pidgey", trait: "Fly 67% · Tornado 33%" },
  { type: "gyarados", label: "Gyarados", trait: "Tail 67% · Water 33%" },
  { type: "charizard", label: "Dracaufeu", trait: "Fly 67% · Fire 33%" },
  { type: "pikachu", label: "Pikachu", trait: "Jump 67% · Zap 33%" },
  { type: "mewtwo", label: "Mewtwo", trait: "Fly 25% · Destroy 75%" },
  { type: "psyduck", label: "Psyduck", trait: "Freezes or panics" },
  { type: "gengar", label: "Gengar", trait: "Huge · Vanishes" },
];

interface StepperProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** Previous and next buttons around a value: works the same with a finger, a mouse and a TV remote. */
function Stepper<T extends string>({ label, value, options, onChange }: StepperProps<T>) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const move = (step: number) => onChange(options[(index + step + options.length) % options.length].value);
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span className="stepper-label">{label}</span>
      <div className="stepper-control">
        <button type="button" onClick={() => move(-1)} aria-label={`Previous ${label.toLowerCase()}`}><ChevronLeft size={26} /></button>
        <output className="stepper-value" aria-live="polite">{options[index].label}</output>
        <button type="button" onClick={() => move(1)} aria-label={`Next ${label.toLowerCase()}`}><ChevronRight size={26} /></button>
      </div>
    </div>
  );
}

export default function Settings() {
  const {
    difficulty, ballType, shootMethod, players, updateSettings, startGame,
    setPlayerColor, setPlayerName, setGKType, setGraphicsMode,
    renderPreset, setRenderPreset, tvDiagnostics, setTVDiagnostics, stadiumId, setStadium,
  } = useGameStore();
  const beaten = useRewardStore((state) => state.beaten);
  const unlocked = REWARDS.filter((reward) => isUnlocked(reward, beaten));
  const colors = [
    ...AVAILABLE_COLORS.map((id) => ({ id, name: id.replace("bg-", "").replace(/-\d+$/, "") })),
    ...unlocked.filter((reward) => reward.kind === "kit"),
  ];

  const [tab, setTab] = useState(0);
  const [diff, setDiff] = useState<Difficulty>(difficulty);
  const [ball, setBall] = useState<BallType>(ballType);
  const [method, setMethod] = useState<ShootMethod>(shootMethod);
  const playerId = tab - 1;
  const tabs = ["Match", ...players.map((player, i) => player.name.trim() || `Player ${i + 1}`)];

  const handleStart = () => {
    initAudio();
    updateSettings(diff, ball, method);
    startGame();
  };

  const handleGkChange = (type: GKType) => {
    setGKType(playerId, type);
    if (type !== "human") setGraphicsMode("3d");
  };

  return (
    <div className="match-settings">
      <div className="settings-tabs" role="tablist" aria-label="Match settings">
        {tabs.map((name, i) => (
          <button key={i} type="button" role="tab" id={`settings-tab-${i}`} aria-selected={tab === i} aria-controls="settings-panel" onClick={() => setTab(i)}>
            {i > 0 && <span className={`settings-swatch ${players[i - 1].jerseyColor}`} aria-hidden="true" />}
            <span>{name}</span>
          </button>
        ))}
      </div>

      <div id="settings-panel" className="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
        {tab === 0 ? (
          <div className="settings-grid">
            <Stepper<Difficulty> label="Difficulty" value={diff} onChange={setDiff} options={[
              { value: "easy", label: "Easy" }, { value: "medium", label: "Medium" }, { value: "hard", label: "Hard" },
            ]} />
            <Stepper label="Stadium" value={stadiumId} onChange={setStadium}
              options={STADIUMS.map(({ id, name }) => ({ value: id, label: name }))} />
            <Stepper<BallType> label="Ball" value={ball} onChange={setBall} options={[
              { value: "standard", label: "Black & white" }, { value: "classic", label: "Brown leather" }, { value: "modern", label: "Neon" },
              ...unlocked.filter((reward) => reward.kind === "ball").map((reward) => ({ value: reward.id as BallType, label: reward.name })),
            ]} />
            <Stepper<ShootMethod> label="Shoot with" value={method} onChange={setMethod} options={[
              { value: "button", label: "Key or tap" }, { value: "voice", label: "Your voice" },
            ]} />
            <Stepper<RenderPreset> label="Graphics" value={renderPreset} onChange={setRenderPreset} options={[
              { value: "auto", label: detectTV() ? "Auto (TV)" : "Auto" }, { value: "tv", label: "TV, 30 fps" }, { value: "standard", label: "Full" },
            ]} />
            <Stepper label="Frame rate details" value={tvDiagnostics ? "on" : "off"} onChange={(value) => setTVDiagnostics(value === "on")}
              options={[{ value: "off", label: "Hidden" }, { value: "on", label: "Shown" }]} />
          </div>
        ) : (
          <>
            <div className="settings-player">
              <label className="settings-name">
                <span className="stepper-label">Name</span>
                <input aria-label={`Player name ${playerId + 1}`} type="text" value={players[playerId].name} maxLength={12}
                  onChange={(event) => setPlayerName(playerId, event.target.value)} placeholder={`Player ${playerId + 1}`} />
              </label>
              <div role="group" aria-label="Shirt">
                <span className="stepper-label">Shirt</span>
                <div className="settings-colors">
                  {colors.map(({ id, name }) => (
                    <button key={id} type="button" aria-label={`Jersey color ${name} for player ${playerId + 1}`}
                      aria-pressed={players[playerId].jerseyColor === id} onClick={() => setPlayerColor(playerId, id)}>
                      <span className={id} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <span className="stepper-label" id="keeper-label">In goal</span>
            <div className="settings-keepers" role="group" aria-labelledby="keeper-label">
              {KEEPERS.map(({ type, label, trait }) => (
                <button key={type} type="button" aria-pressed={players[playerId].gkType === type} onClick={() => handleGkChange(type)}>
                  <KeeperIcon type={type} />
                  <span className="settings-keeper-name">{label}</span>
                  <span className="settings-keeper-trait">{trait}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="settings-footer">
        <button type="button" onClick={handleStart} className="match-button is-primary settings-start">Start match</button>
      </div>
    </div>
  );
}
