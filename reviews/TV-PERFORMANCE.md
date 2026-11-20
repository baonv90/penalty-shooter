# LG TV performance

The Auto preset recognizes LG `Web0S`/`webOS`, NetCast, SmartTV and other TV user-agent markers. Detection is best effort; screen size alone is not treated as proof of a TV. Settings → Rendering offers Auto, TV, and Standard; the choice is saved when browser storage is available. `?tv=1` or `?tv=0` overrides that choice for the current URL.

TV mode fits the drawing buffer inside 1280 × 720, preserves the viewport aspect ratio, uses pixel ratio 1, disables antialiasing, and paces the match and home backdrop at 30 FPS. This is a frame-rate target, not a guarantee on every TV. Distant crowds, scenery, traffic, garden foliage and small architectural details are reduced; compatible static geometry/instances are batched. The camera uses elapsed wall time rather than capped physics time. The entrance lasts 3.5 seconds and can be skipped with a click, Space, Enter/remote OK, or its button. Scene, selected goalkeeper and attack shaders compile before the match entrance begins.

## Capture on the TV

1. Enable **Show performance diagnostics** in Settings, or open the game with `?tv=1&profile=1`.
2. Let each stadium entrance finish, play several shots, and record at least 30 seconds. Repeat with the Pokémon attacks that appear slow. The display/export retains the last 300 rendered frames (about 10 seconds at 30 FPS); export while the problem is happening. Long-task and flicker-marker counts cover the whole capture.
3. Read FPS, frame p95, CPU p95, GPU time, long tasks and draw/triangle counts. A frame budget at 30 FPS is 33.3 ms. CPU includes animation, physics, render submission and profiling overhead. GPU timing uses asynchronous timer queries when available; invalid disjoint results are discarded. GPU “n/a” means the TV does not expose usable timing, not that GPU work is zero. CPU/GPU labels are hints, not definitive diagnoses; browser scheduling, garbage collection, thermal throttling and compositor work can also cause missed frames.
4. Use **Freeze camera and scenery** at a troublesome camera position. If a surface still flickers while frame times are healthy, mark it with **Mark flicker** and note the stadium/surface. If flicker only appears while moving, check thin geometry/texture aliasing. The tool does not automatically detect pixel flicker or claim to identify a bad surface.
5. Select **Save profile** to download `penalty-tv-profile.json`. If the TV blocks downloads, LG Web Inspector can read `window.__penaltyTVProfile`, refreshed once per second. Compare the same stadium, camera and keeper between TV and Standard presets. High CPU time/long tasks suggest CPU stalls; high measured GPU time suggests GPU load. Lowering resolution while keeping the same scene can further isolate pixel/shader cost.

No remote TV is connected to the development workspace, so actual LG frame times and remaining flicker must be captured on the device. No telemetry is uploaded.

References: [LG browser user agents](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine), [LG Web Inspector](https://webostv.developer.lge.com/develop/getting-started/app-debugging), [Three.js compileAsync](https://threejs.org/docs/pages/WebGLRenderer.html#compileAsync).
