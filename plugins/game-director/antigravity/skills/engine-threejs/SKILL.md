---
name: engine-threejs
description: "Three.js, React Three Fiber, WebGL2 and WebGPU game engineering guardrails and visual proof harness. Load only when repository markers indicate a web 3D/canvas game."
---

# Three.js / WebGL / WebGPU

Fastest visual feedback loop: keep rendering leak-free, expose a deterministic dev debug bridge, and prove visual/runtime behavior in a real browser (Article 1, Article 5, Article 6, Article 9).

## Rendering & lifecycle guardrails

- **Strict GPU disposal (Article 4, Article 5):** Dispose every dynamically created `BufferGeometry`, `Material`, `Texture`, `RenderTarget` and `EffectComposer` pass on teardown or scene switch; verify `renderer.info.memory.geometries` and `.textures` do not climb across restarts.
- **Draw-call discipline:** Use `InstancedMesh` or merged static geometry for repeated props/tiles; avoid creating `new THREE.Vector3()`, `Quaternion`, `Matrix4` or `Color` inside `requestAnimationFrame` / `useFrame` loops.
- **Loop & context safety:** Clamp frame `dt` (`Math.min(rawDt, 0.05)`), pause cleanly on `visibilitychange`, handle `webglcontextlost` / `webglcontextrestored`, and cancel `requestAnimationFrame` + remove resize/input listeners on unmount.
- **Shaders & lighting:** Treat WebGL/WebGPU shader compile warnings and errors as blocking failures; set explicit `outputColorSpace` / tone mapping and pixel-ratio cap (`Math.min(devicePixelRatio, 2)`).

## Deterministic Debug Bridge (`window.__GAME_DEBUG__`)

For runnable games, expose a small dev-only hook (stripped or disabled in production builds, Article 1, Article 9) so automated verification and browser proofs stay deterministic:

- `reset(seed)` — resets level/simulation deterministically to a clean state
- `step(ms)` — advances the fixed simulation clock deterministically without flaky wall-clock waits
- `setCamera(preset)` — snaps camera to named proof angles (`overview`, `player`, `closeup`)
- `trigger(scenario)` — places entities into a reproducible verification scenario (e.g. combat hit, goal reached, game over)
- `getStats()` — returns `{ fps, frameMs, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, state }`

## Visual proof & `verify-<game>` loop (Article 6)

1. Start the local dev server (cleanly stopped in `Cleanup`).
2. Verify zero console errors, zero uncaught exceptions, zero shader errors, active WebGL/WebGPU canvas (`width > 0 && height > 0`), and `window.__GAME_DEBUG__` reachable.
3. Capture `before` screenshot(s) prior to visible edits, drive scripted states via `window.__GAME_DEBUG__` / real input events, capture matching `after` screenshot(s) outside Git (artifact/temp dir), and record `getStats()` telemetry (`calls`, `triangles`, `geometries`, `textures`) in the summary artifact's `## Proof` section.
4. Keep pure simulation modules testable with `node --test` / Vitest without needing a DOM or GPU context.
