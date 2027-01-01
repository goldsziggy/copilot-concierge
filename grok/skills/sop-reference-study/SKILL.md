---
name: sop-reference-study
description: "SOP: Analyze a reference video or image frame by frame to break down a gameplay mechanic or visual style, implement it with data-driven tuning, and prove side-by-side visual and timing parity."
---

# SOP: Reference study (frame-by-frame mechanic & style recreation)

## Steps

1. Load `constitution`, `game-feel-and-levels`, `scout`, the single auto-detected `engine-*` skill, and `game-design` (for mechanics/timing) or `game-architecture` (for shaders/rendering/perf); locate the user-supplied reference video or image (and check project `DECISIONS.md` or upstream asset sources when matching an existing open-source base) and inspect existing target seams via `docs/zstack/knowledge.md` or `repomap.mjs` (Article 10, Article 11). If the reference file is missing or unreadable, stop and settle via `escalate`.
2. Extract and inspect keyframes in chronological order (keep all extracted frames in an untracked temp/artifact directory outside Git):
   - **Video:** Probe FPS, duration and resolution (`ffprobe`), trim to the relevant action window (typically 1–5s), extract bounded PNG keyframes (e.g. `ffmpeg -i <video> -vf "fps=10,scale=640:-1" <tmp>/frame_%03d.png`, increasing to `24–30` fps only around fast hit-stop/impact peaks so context stays lean; Article 10), and visually inspect the frames via multimodal file reading. If `ffmpeg` or visual inspection is unavailable, state the gap plainly via `escalate` rather than guessing frames.
   - **Image / keyframe stills:** Visually inspect the image(s) directly via multimodal file reading.
3. Produce a compact **Reference Breakdown Spec** before editing code, then load `plan` to map it onto existing seams and externalized tuning data (honoring `planApproval`; Article 1, Article 2, Article 3, Article 7):
   - **Mechanic / motion grammar (when copying a mechanic or feel):** Document the frame-by-frame phase timeline in frames and milliseconds (`ms = frames / fps * 1000`): *Anticipation/telegraph* (wind-up pose, cue, duration), *Active/impact* (velocity/arc curve, hit-stop freeze frames, knockback, camera kick/shake, hitbox span, VFX burst), and *Recovery/follow-through* (deceleration, cancel/input-buffer spans, trail/cooldown), mapped to externalized tuning knobs.
   - **Visual style grammar (when copying look/shaders/UI):** Document palette (dominant/secondary/accent hex colors, shadow vs. highlight tints), lighting & shading (key/fill/rim direction, toon/roughness response, outline width/color, bloom/post-fx), and composition cues (camera FOV/angle, silhouette contrast, VFX shapes, easing).
4. Capture a `before` screenshot (or baseline test output) outside Git, then implement the recreated mechanic and/or visual style cleanly using the project's own assets, geometry and externalized tuning data (JSON / `ScriptableObject` / `UDataAsset` / `.tres`)—recreating the underlying timing curves, shader math and visual grammar without copying proprietary logos or copyrighted art verbatim (Article 1, Article 3, Article 4, Article 5, Article 8).
5. Load `development`, run project build/compile and automated tests (including timing/state tests matching the extracted millisecond timings), and drive the game deterministically (e.g. `window.__GAME_DEBUG__` `step(ms)` / PlayMode camera / Godot `SubViewport`) to capture matching `after` frames across key phases or angles plus performance telemetry (FPS/frame ms, draw calls, triangles, GC/GPU memory; Article 6, Article 9). Visually inspect the `after` frames against the reference keyframes and run at most 1–2 focused tuning-data polish passes if a clear visual or timing mismatch remains.
6. On multi-file or shader/architecture changes, request an independent `review` (via `orchestrate`) or disclose self-review; clean up noisy intermediate frames while keeping the key reference and `before`/`after` comparison frames in the artifact directory outside Git, and write the proof-backed Markdown summary artifact.

## Done when

- Reference video keyframes or still image(s) were directly inspected (never guessed) and distilled into concrete timing (ms/phase) and/or visual style parameters.
- Mechanic and/or visual style is implemented with externalized tuning data, clean resource lifecycle and zero hot-loop regressions.
- Build/tests pass and `after` frames + telemetry were captured and visually compared against the reference (or runtime/visual gaps disclosed honestly when headless/engine CLI is unavailable).
- No extracted video frames, temp captures or engine caches were left inside Git.

## Reply

Return a concise reply linking the summary artifact, presenting a compact **Reference vs. Implementation** table (phases/ms or visual attributes mapped to tuning keys), citing decisive Constitution Articles (`Title (Article N)`), surfacing **Proof** checks, telemetry and reference/`before`/`after` frames, listing human feel/art checks under **Playtest & feel check**, and offering up to three concrete **Next steps**.
