import type { WebGLRenderer } from "three";

export type RenderPreset = "auto" | "tv" | "standard";
let sessionPreset: RenderPreset | undefined;
export function detectTV(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent) {
  return /web[0o]s|netcast|smart[ -]?tv|hbbtv|tizen.*tv|android.*\btv\b|aftb|aftm|aftt/i.test(userAgent);
}
export function savedRenderPreset(): RenderPreset {
  if (sessionPreset) return sessionPreset;
  try {
    const saved = localStorage.getItem("penalty-render-preset");
    if (saved === "tv" || saved === "standard") return saved;
  } catch { /* Storage can be unavailable in TV private browsing. */ }
  return "auto";
}
export function saveRenderPreset(preset: RenderPreset) {
  sessionPreset = preset;
  try { localStorage.setItem("penalty-render-preset", preset); } catch { /* Keep the session override without storage. */ }
}
export function isTVMode(preset = savedRenderPreset()) {
  const forced = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("tv");
  if (forced === "1" || forced === "0") return forced === "1";
  return preset === "tv" || (preset === "auto" && detectTV());
}
export function sizeRenderer(renderer: WebGLRenderer, width: number, height: number, tv: boolean) {
  width = Math.max(width, 1); height = Math.max(height, 1);
  const scale = tv ? Math.min(1, 1280 / width, 720 / height) : 1;
  renderer.setPixelRatio(tv ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(Math.floor(width * scale), Math.floor(height * scale), false);
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
}
