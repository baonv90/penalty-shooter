import type { WebGLRenderer } from "three";

export function createTVProfiler(renderer: WebGLRenderer, output: HTMLElement) {
  const gl = renderer.getContext();
  const extension = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  type Sample = { frame: number; cpu: number; submit: number; gpu?: number; stage: string };
  const pending: { query: WebGLQuery; sample: Sample }[] = [];
  const samples: Sample[] = [];
  const flicker: { time: number; stage: string }[] = [];
  let current: WebGLQuery | null = null;
  let lastFrame = 0, start = 0, renderStart = 0, lastReport = 0, frame = 0;
  let longTasks = 0, longestTask = 0;
  let observer: PerformanceObserver | undefined;
  const started = performance.now();
  const supported = typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask");
  if (supported) {
    observer = new PerformanceObserver(list => {
      for (const task of list.getEntries()) { longTasks++; longestTask = Math.max(longestTask, task.duration); }
    });
    observer.observe({ entryTypes: ["longtask"] });
  }
  const percentile = (values: number[], fraction: number) => {
    if (!values.length) return null;
    values.sort((a, b) => a - b);
    return +values[Math.min(values.length - 1, Math.floor(values.length * fraction))].toFixed(2);
  };
  const report = () => {
    const cpu = percentile(samples.map(sample => sample.cpu), 0.95);
    const gpu = percentile(samples.flatMap(sample => sample.gpu === undefined ? [] : [sample.gpu]), 0.95);
    const frameTime = percentile(samples.map(sample => sample.frame), 0.95);
    return {
      elapsedSeconds: +((performance.now() - started) / 1000).toFixed(1),
      userAgent: navigator.userAgent, resolution: [renderer.domElement.width, renderer.domElement.height],
      stage: samples[samples.length - 1]?.stage, windowFrames: samples.length,
      fps: samples.length ? +(1000 / (samples.reduce((total, sample) => total + sample.frame, 0) / samples.length)).toFixed(1) : 0,
      frameP95Ms: frameTime, cpuP95Ms: cpu, renderSubmitP95Ms: percentile(samples.map(sample => sample.submit), 0.95), gpuP95Ms: gpu,
      longTasks: supported ? longTasks : null, longestTaskMs: supported ? +longestTask.toFixed(2) : null,
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      programs: renderer.info.programs?.length, flickerMarks: flicker.slice(),
      indication: cpu !== null && cpu > 25 ? "CPU stalls likely"
        : gpu !== null && gpu > 28 ? "GPU overload likely"
        : frameTime !== null && frameTime > 45 ? "Missed frames; inspect browser scheduling, GC and GPU"
        : gpu === null ? "GPU timer unavailable; CPU data alone cannot rule out GPU load" : "Within 30 FPS budget",
      samples: samples.slice(),
    };
  };
  return {
    resetClock() { lastFrame = 0; },
    begin(time: number) {
      start = performance.now();
      if (extension && gl.getParameter(extension.GPU_DISJOINT_EXT)) {
        pending.splice(0).forEach(({ query }) => gl.deleteQuery(query));
      } else if (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const { query, sample } = pending.shift()!;
        sample.gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(query);
      }
      const interval = lastFrame ? time - lastFrame : 1000 / 30;
      lastFrame = time;
      samples.push({ frame: interval, cpu: 0, submit: 0, stage: "" });
      if (samples.length > 300) samples.shift();
    },
    beforeRender() {
      renderStart = performance.now();
      if (extension && pending.length < 4 && frame++ % 5 === 0) {
        current = gl.createQuery();
        if (current) gl.beginQuery(extension.TIME_ELAPSED_EXT, current);
      }
    },
    end(stage: string) {
      if (current && extension) { gl.endQuery(extension.TIME_ELAPSED_EXT); pending.push({ query: current, sample: samples[samples.length - 1] }); current = null; }
      const end = performance.now();
      Object.assign(samples[samples.length - 1], { cpu: end - start, submit: end - renderStart, stage });
      if (end - lastReport >= 1000) {
        lastReport = end;
        const data = report();
        Object.assign(window, { __penaltyTVProfile: data });
        output.textContent = `${data.fps} FPS · ${data.resolution.join("×")}\nFrame p95 ${data.frameP95Ms} ms\nCPU p95 ${data.cpuP95Ms} ms · GPU ${data.gpuP95Ms ?? "n/a"} ms\n${data.drawCalls} draws · ${data.triangles} triangles\nLong tasks ${data.longTasks ?? "n/a"} · max ${data.longestTaskMs ?? "n/a"} ms\n${data.indication}`;
      }
    },
    markFlicker() { flicker.push({ time: performance.now() - started, stage: samples[samples.length - 1]?.stage ?? "loading" }); },
    download() {
      const url = URL.createObjectURL(new Blob([JSON.stringify(report(), null, 2)], { type: "application/json" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = "penalty-tv-profile.json"; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    dispose() {
      observer?.disconnect();
      if (current && extension) { gl.endQuery(extension.TIME_ELAPSED_EXT); gl.deleteQuery(current); }
      pending.forEach(({ query }) => gl.deleteQuery(query));
    },
  };
}
