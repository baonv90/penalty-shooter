let audioCtx: AudioContext | null = null;
let isMuted = false;
let ambientInterval: any = null;
const noiseBuffers = new Map<number, AudioBuffer>();
function getNoiseBuffer(duration: number): AudioBuffer {
  const cached = noiseBuffers.get(duration);
  if (cached) return cached;
  const buffer = audioCtx!.createBuffer(1, Math.ceil(audioCtx!.sampleRate * duration), audioCtx!.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffers.set(duration, buffer);
  return buffer;
}

export const initAudio = () => {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext ||
      (window as any).webkitAudioContext)();
    // Prepare crowd noise once, outside the shot animation loop.
    getNoiseBuffer(1.5);
    getNoiseBuffer(2);
  }
  // The home scene may create a suspended context before the first gesture.
  if (audioCtx.state === "suspended" && navigator.userActivation?.isActive) {
    void audioCtx.resume().catch(() => {});
  }
};

export const getAudioContext = (): AudioContext => {
  initAudio();
  return audioCtx!;
};

export const toggleMute = () => {
  isMuted = !isMuted;
  if (isMuted) {
    stopAmbientCrowd();
  }
  return isMuted;
};

export const getIsMuted = () => isMuted;

export const playFireBreath = () => {
  if (isMuted) return;
  initAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const noise = audioCtx.createBufferSource();
  noise.buffer = getNoiseBuffer(1.5);
  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(450, now);
  filter.frequency.exponentialRampToValueAtTime(2600, now + 0.12);
  filter.frequency.exponentialRampToValueAtTime(180, now + 0.7);
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.3, now + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
  noise.connect(filter).connect(gain).connect(audioCtx.destination);
  noise.start(now);
  noise.stop(now + 0.8);
};

// Tiếng lầm rầm ambient của khán đài khi đang diễn ra trận đấu
export const startAmbientCrowd = () => {
  if (ambientInterval || isMuted) return;
  initAudio();

  ambientInterval = setInterval(() => {
    if (isMuted || !audioCtx) return;
    try {
      const buffer = getNoiseBuffer(1.5);

      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 300;
      filter.Q.value = 1.5;

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.01, audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0.04, audioCtx.currentTime + 0.5);
      gain.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + 1.4);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      noise.start();
      noise.stop(audioCtx.currentTime + 1.5);
    } catch (e) {
      // Bỏ qua lỗi audio context nếu chưa tương tác
    }
  }, 2000);
};

export const stopAmbientCrowd = () => {
  if (ambientInterval) {
    clearInterval(ambientInterval);
    ambientInterval = null;
  }
};

export const playWhistle = () => {
  if (isMuted) return;
  initAudio();
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(2500, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(1800, audioCtx.currentTime + 0.15);
  gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.3);
};

export const playKick = () => {
  if (isMuted) return;
  initAudio();
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(120, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.15);
  gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.15);
};

// Tiếng khán đài reo hò bùng nổ khi ghi bàn
/** `intensity` above 1 is a louder crowd, for goal streaks. */
export const playCheer = (intensity = 1) => {
  if (isMuted) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  // Tạo tiếng hú reo từ đám đông bằng White Noise kết hợp bộ lọc
  const buffer = getNoiseBuffer(2);

  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;

  const filter = audioCtx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(800, now);
  filter.frequency.linearRampToValueAtTime(1200, now + 1);
  filter.Q.value = 1;

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.05, now);
  gain.gain.linearRampToValueAtTime(0.25 * intensity, now + 0.4);
  gain.gain.exponentialRampToValueAtTime(0.01, now + 2);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);

  noise.start(now);
  noise.stop(now + 2);

  // Âm giai chiến thắng hòa cùng tiếng reo
  playChime();
};

/** The rising notes alone, used when a training target is hit. */
export const playChime = () => {
  if (isMuted) return;
  initAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    const osc = audioCtx!.createOscillator();
    const g = audioCtx!.createGain();
    osc.frequency.setValueAtTime(freq, now + i * 0.1);
    g.gain.setValueAtTime(0.1, now + i * 0.1);
    g.gain.exponentialRampToValueAtTime(0.01, now + i * 0.1 + 0.4);
    osc.connect(g);
    g.connect(audioCtx!.destination);
    osc.start(now + i * 0.1);
    osc.stop(now + i * 0.1 + 0.4);
  });
};

// Tiếng khán đài ồ lên thất vọng khi miss hoặc sút trúng cột dọc
export const playGroan = () => {
  if (isMuted) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const buffer = getNoiseBuffer(1.5);

  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;

  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(800, now);
  filter.frequency.linearRampToValueAtTime(1200, now + 1.2);

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.2, now);
  gain.gain.exponentialRampToValueAtTime(0.01, now + 1.2);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);

  noise.start(now);
  noise.stop(now + 1.2);
};
