# 3D Modeling, Rigging & Game Asset Field Notes

Progressive-disclosure industry reference for `game-feel-and-levels` and `/gamestudio` (`modeler-3d`, `art-director`, `tech-architect`). Open **only** when modeling, sculpting, retopologizing, UV-unwrapping, baking, rigging, generating via **Tripo Studio MCP (`tripo`)**, tweaking/cleaning meshes in **Blender MCP / OpenSCAD**, or importing 3D game assets. Enforce the **1-Pilot Asset Gate** before batching rosters (Article 1, Article 6, Article 8).

## 1. Topology, Silhouette & Poly Budgets

| Concept | Industry Standard & Game-Ready Rule | Common Mistake to Prevent |
| --- | --- | --- |
| **Silhouette First** | Readability at gameplay camera distance beats micro-surface noise; concentrate edge density on outer curves (head, shoulders, weapons, cape edges) and keep flat interiors lean. | Spending 60% of polygons on tiny recessed bolts invisible from gameplay camera. |
| **Deformation Topology** | Keep **quad-dominant** source meshes with **3 concentric edge loops** around bending joints (elbows, knees, wrists, shoulders, waist) and clean facial loops; triangulate deterministically on export (preserve consistent diagonals). | Leaving **n-gons**, poles inside bend areas, or long skinny triangles that pinch/collapse during animation. |
| **Manifold & Cleanup** | Ensure watertight **manifold** geometry (zero non-manifold edges, zero zero-area faces, zero duplicate loose vertices, unified outward face normals, zero internal hidden faces). | Importing raw AI/sculpt meshes with flipped normals, holes, or interior geometry wasting overdraw. |
| **Triangle Budgets (LOD0)** | Lock explicit per-tier ceilings in `DECISIONS.md` / `docs/zstack/knowledge.md`: Hero character `8k–25k` tris (`3k–12k` stylized/WebGL), regular enemy `2k–8k`, hero prop `1k–4k`, clutter prop `150–800`. | Dropping raw 150k-triangle raw generated/sculpted meshes directly into a real-time scene. |
| **Hard-Surface Shading** | Use **chamfered/beveled edges** or **weighted face normals** + **hard edges along UV seams** so smooth shading never produces dark pillow gradients across flat metal/stone faces. | Smoothing a 90-degree cube across one smoothing group without bevels or normal splits. |

## 2. UVs, Baking, Normals & Channel-Packed Materials

| Concept | Industry Standard & Game-Ready Rule | Common Mistake to Prevent |
| --- | --- | --- |
| **Texel Density & Packing** | Maintain uniform **texel density** (e.g., `256–512 px/m` stylized, `512–1024 px/m` realistic; boost focal areas like faces/weapons up to `1.5x`). Pack UV0 tightly (`>= 70%` fill) with **4–16 px island padding/dilation** at target mip size. | Mixing giant blurry wall texels beside ultra-sharp prop texels or causing mipmap seam bleeding. |
| **UV Channels & Trim Sheets** | Reserve **UV0** for albedo/normal/material and non-overlapping **UV1/UV2** for baked lightmaps when static. Use **Trim Sheets** and modular texture atlases for architectural kits to slash draw calls. | Giving every modular crate and wall its own unique 4K texture set. |
| **Normal Maps & Handedness** | Bake with **MikkTSpace** tangent basis using an averaged cage (no skewed rays). Match engine normal green channel (**OpenGL `+Y`**: Three.js, Unity, Godot, Blender vs. **DirectX `-Y`**: Unreal) — invert G channel on cross-engine export! | Shipping inverted DirectX normals into Three.js/Unity/Godot (lighting looks inside-out). |
| **ORM / MRAO Channel Packing** | Pack scalar PBR maps into one RGB texture (**R = Ambient Occlusion, G = Roughness, B = Metallic**) to cut samplers and VRAM by 3x; keep Albedo `sRGB` and Normal/ORM strictly `Linear` color space. | Loading Normal or ORM textures as `sRGB` (washes out roughness and breaks lighting). |
| **Stylized vs. PBR Look-Dev** | Choose deliberately: full **PBR Metallic/Roughness** OR **Stylized** (`pbr: false` / baked cavity + top-down gradient + **Fresnel rim**). Prefer **KTX2 / Basis / BC7** compression for WebGL/native GPU memory safety. | Enabling glossy photoreal PBR on stylized low-poly assets so everything looks like wet plastic. |

## 3. Coordinate Conventions, Pivots, Rigging & Skinning

| Concept | Industry Standard & Game-Ready Rule | Common Mistake to Prevent |
| --- | --- | --- |
| **Origin Pivot & Scale** | Place character/prop pivot at **bottom-center feet-at-origin `(0, 0, 0)`** (`y=0` floor contact) with scale frozen `(1, 1, 1)`. Honor engine units (`1 unit = 1m` in Three.js/Unity/Godot/Blender; `1uu = 1cm` in Unreal) and forward axis (`+Z` Unity/Three.js, `-Z` Godot, `+X` Unreal). | Floating/sunken meshes, unapplied `0.01` export scales, or characters spawning backwards. |
| **Rest Bind & Skeleton** | Model/generate humanoid rigs in clean neutral **T-Pose or A-Pose** with straight spine, separated fingers/legs, and standard humanoid hierarchy (`Root -> Pelvis/Hips -> Spine -> Chest -> Neck -> Head`, symmetric `L`/`R` limbs + twist bones). | Rigging posed action silhouettes (crossed arms/flowing robes fused to thighs) causing torn skinning. |
| **GPU Skinning & Weights** | Normalize bone weights to `1.0` and clamp to **`<= 4` bone influences per vertex** (standard real-time GPU skinning cap). Strip non-joint wrapper nodes (`VisualGroundV2`, empty mesh parents) from animation tracks to eliminate `SanitizeBoneTrack` errors! | Exceeding 4 weights/vertex (silently dropped on GPU) or exporting unstripped wrapper tracks. |
| **LODs & Colliders** | Author/decimate **`LOD0 (100%) -> LOD1 (~50%) -> LOD2 (~25%) -> LOD3 (~10%)`** with hysteresis thresholds. Pair visual meshes with cheap **primitive/convex-hull colliders**—never raw high-poly triangle mesh colliders on dynamic bodies. | Running physics against a 15k-triangle visual mesh or skipping LODs on repeated army/forest instances. |

## 4. Tripo Studio MCP & Blender Tweaks Production Pipeline (Post-Greybox)

1. **Greybox Gate:** Never spend paid 3D generation credits before greybox locks scale, silhouette, and 3Cs.
2. **Concept Sheet First:** Generate clean neutral-lit concept art (`t_pose` for characters; orthographic front/side/back multiview when accuracy matters) and confirm Studio credit spend against `tripo-studio-mcp` credit rules (honoring explicit upfront user authorization).
3. **1-Pilot Asset Gate (`tripo` — Tripo Studio MCP):** Route all standard generation/editing through the connected **Tripo Studio MCP** (`tripo`, using Studio web credits directly): upload local concepts via `tripo_create_image_upload_grant` (or `tripo_create_model_upload_grant`), run **1 hero/prop pilot** via `tripo_image_to_model`, `tripo_multiview_to_model`, or `tripo_text_to_model`, inspect `tripo_get_model_asset`, apply optional `tripo_texture_model`, `tripo_smart_low_poly_model`, or selective part edits (`tripo_segment_model` -> `tripo_complete_model`), rig/animate via `tripo_rig_model` (+ `tripo_list_motion_presets` -> `tripo_retarget_model`), and export via `tripo_export_model` (**GLB** for Three.js/Godot/Unity; **FBX** with `fbx_preset: blender`, `texture_packaging: embedded` for Blender/Unreal/Unity) -> `tripo_get_model_export`. Use browser/desktop Studio Web UI **only** as an emergency fallback if `tripo` MCP is unavailable or lacks a web-only control (pause `BLOCKED` vs. silently abandoning 3D).
4. **Blender MCP Tweaks, Cleanup & Look-Dev (`blender`, Optional/Complementary):** **Blender MCP** (`execute_blender_code` / `execute_blender_code_for_cli`, `get_objects_summary`, `render_viewport_to_path` / `render_thumbnail_to_path` — or OpenSCAD for parametric mechanical/architectural CAD parts) is also available alongside Tripo Studio MCP whenever direct geometry control is faster or preferred: tweak existing or generated 3D assets (proportions, silhouette fixes, part/accessory edits, material/roughness/color tweaks, UV fixes, decimation/LODs, weight-paint touch-ups) or harden exports (freeze transforms, seat feet at `y=0`, verify outward normals & `+Y`/`-Y` normal space, strip non-joint tracks, generate LODs, and render a **4-angle turnaround contact sheet** outside Git). Allow both paths—do not force Blender when Tripo Studio MCP edits/regenerations fit better and Studio credits are available.
5. **In-Engine Sweep & Disposal:** Verify bounds, facing, draw calls, triangle count, skinning bend test, and symmetric GPU `.dispose()` on scene reload **before** batching the rest of the roster.

## Quick 3D Asset QA Checklist

- [ ] Pivot seated at bottom-center `(0, 0, 0)`, scale frozen `(1, 1, 1)`, forward axis matches target engine.
- [ ] Triangle count within tier budget, LOD chain present (`LOD0..LOD2`), and cheap convex/primitive colliders wired.
- [ ] Normal map green channel (`+Y` OpenGL vs. `-Y` DirectX) and `Linear` vs. `sRGB` color spaces match target engine.
- [ ] Rigged meshes obey `<= 4` bone influences/vertex, normalized weights, and zero `SanitizeBoneTrack` wrapper errors.
- [ ] Pilot turnaround contact sheet + in-engine bounds/disposal sweep verified before batch generation.
