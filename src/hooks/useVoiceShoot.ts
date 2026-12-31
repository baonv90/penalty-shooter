import { useEffect, useRef, useState } from "react";

// Average spectrum level (0-255) that counts as a shout, and the level that re-arms it.
const SHOUT_LEVEL = 30;
const QUIET_LEVEL = 18;

/** Calls onShout once per shout; the voice must drop before the next one counts. */
export function useVoiceShoot(enabled: boolean, onShout: () => void) {
  const [status, setStatus] = useState<"listening" | "unavailable">("listening");
  const onShoutRef = useRef(onShout);
  useEffect(() => {
    onShoutRef.current = onShout;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let frame = 0;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    setStatus("listening");

    const listen = async () => {
      // mediaDevices is missing on insecure origins and on many TV browsers.
      if (!navigator.mediaDevices) throw new Error("Microphone is not supported");
      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelled) {
        mediaStream.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = mediaStream;
      context = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      // Smoothing is applied per read, so keep it low for the meter to fall quickly at TV frame rates.
      analyser.smoothingTimeConstant = 0.4;
      context.createMediaStreamSource(stream).connect(analyser);
      const levels = new Uint8Array(analyser.frequencyBinCount);
      let armed = true;
      const check = () => {
        frame = requestAnimationFrame(check);
        analyser.getByteFrequencyData(levels);
        let sum = 0;
        for (let i = 0; i < levels.length; i++) sum += levels[i];
        const level = sum / levels.length;
        if (armed && level > SHOUT_LEVEL) {
          armed = false;
          onShoutRef.current();
        } else if (level < QUIET_LEVEL) armed = true;
      };
      check();
    };
    listen().catch((error) => {
      console.error("Mic error:", error);
      if (!cancelled) setStatus("unavailable");
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close();
    };
  }, [enabled]);

  return status;
}
