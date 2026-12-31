/**
 * Runs inside the page before the game loads. Once `__manual` is set, time only moves when
 * `__step(seconds, fps)` is called: animation frames, timers and CSS animations all follow it.
 * Only the last frame of a step is drawn, which keeps software rendering fast.
 */
export function installClock() {
  const frames = new Map(), timers = new Map(), started = new WeakMap();
  const real = {
    frame: window.requestAnimationFrame.bind(window), cancelFrame: window.cancelAnimationFrame.bind(window),
    timeout: window.setTimeout.bind(window), clearTimeout: window.clearTimeout.bind(window),
    interval: window.setInterval.bind(window), clearInterval: window.clearInterval.bind(window),
    now: performance.now.bind(performance),
  };
  let id = 1e6, now = 0, manual = false, skipDrawing = false;

  window.requestAnimationFrame = (run) => {
    if (!manual) return real.frame(run);
    frames.set(++id, run);
    return id;
  };
  window.cancelAnimationFrame = (key) => { frames.delete(key); real.cancelFrame(key); };
  // Very short timers belong to libraries, not to the game's rhythm.
  window.setTimeout = (run, ms = 0, ...args) => {
    if (!manual || ms < 50) return real.timeout(run, ms, ...args);
    timers.set(++id, { run: () => run(...args), at: now + ms });
    return id;
  };
  window.clearTimeout = (key) => { timers.delete(key); real.clearTimeout(key); };
  window.setInterval = (run, ms, ...args) => {
    if (!manual) return real.interval(run, ms, ...args);
    timers.set(++id, { run: () => run(...args), at: now + ms, every: ms });
    return id;
  };
  window.clearInterval = (key) => { timers.delete(key); real.clearInterval(key); };
  performance.now = () => (manual ? now : real.now());

  for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const draw = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...args) {
      if (!skipDrawing) draw.apply(this, args);
    };
  }

  window.__takeClock = () => { now = real.now() + 50; manual = true; };
  window.__step = async (seconds, fps = 30) => {
    const count = Math.round(seconds * fps);
    for (let i = 0; i < count; i++) {
      now += 1000 / fps;
      skipDrawing = i < count - 1;
      for (const [key, timer] of [...timers]) {
        if (timer.at > now) continue;
        if (timer.every) timer.at += timer.every;
        else timers.delete(key);
        timer.run();
      }
      const due = [...frames.values()];
      frames.clear();
      due.forEach((run) => run(now));
      // Let React render before CSS animations are moved to the same moment.
      await new Promise((done) => real.timeout(done, 0));
      for (const animation of document.getAnimations()) {
        if (!started.has(animation)) { started.set(animation, now); animation.pause(); }
        animation.currentTime = now - started.get(animation);
      }
    }
  };
}
