---
name: engine-godot
description: "Godot game engineering guardrails - typed GDScript, text-native .tscn/.tres hygiene, signal boundaries and headless CLI/GUT verification. Load only when repository markers indicate a Godot project."
---

# Godot

Take advantage of Godot's human-readable `.gd`, `.tscn` and `.tres` formats while keeping scene dependencies clean, typed and headlessly verifiable (Article 1, Article 3, Article 4, Article 6).

## Typed GDScript & scene hygiene

- **Typed domain code (Article 3, Article 5):** Use `class_name`, explicit static type annotations on parameters, returns and exported vars (`@export var max_speed: float = 8.0`), and typed `signal` declarations so errors surface at parse time instead of runtime.
- **Data-driven tuning (Article 3):** Store tuning tables and stats in custom `Resource` subclasses saved as `.tres` files so designers can iterate without touching scripts.
- **Call down, signal up (Article 1, Article 2):** Parent scenes call methods on children; children emit `signal`s upward instead of reaching up via brittle `get_parent().get_parent()` paths or global singletons.
- **Text-native `.tscn`/`.tres` safety (Article 4):** Keep edits to `.tscn`/`.tres` minimal and valid—preserve `uid://`, `ext_resource` IDs and `res://` paths; check references via `scout`'s `repomap.mjs blast <script.gd>` before moving or renaming resources.
- **Loop & cleanup hygiene:** Put physics movement and collision logic in `_physics_process(delta)` (never `_process`), clamp `delta` where appropriate, guard freed nodes with `is_instance_valid(...)`, and disconnect dynamic signals or `queue_free()` cleanly on scene reset.
- **Skip cache directories:** Ignore `.godot/`, `.import/` and `.mono/` (`repomap.mjs` excludes these automatically).

## Verification & proof loop (Article 6)

- Check available tooling before running commands:
  - **Parse & boot check:** Run `godot --headless --path . --quit` (or `godot4`) to catch script parse errors, broken `res://` paths and invalid `.tscn`/`.tres` loads.
  - **Automated tests:** Run GUT (`godot --headless -s addons/gut/gut_cmdln.gd ...`) or GdUnit4 headless suites when configured; keep pure logic testable without booting the full game scene.
  - **Visual & telemetry proof:** Capture deterministic test-camera frames (`SubViewport` / `get_viewport().get_texture().get_image().save_png(...)` to an untracked artifact/temp path) and assert `Performance.get_monitor(...)` metrics (FPS, draw calls, primitives, orphan nodes) when graphics/headless rendering is available.
  - **Honest gap reporting:** If the `godot` binary is unavailable in the current environment, report the unverified runtime gap plainly under **Gaps & uncertainty** without guessing parse or scene passes.
