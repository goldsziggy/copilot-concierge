# 2D Sprite Generation, Animation & Atlas Field Notes

Progressive-disclosure industry reference for `game-feel-and-levels` and `/gamestudio` (`sprite-artist-2d`, `ux-vfx`, `art-director`). Open **only** when generating, painting, animating, slicing, packing, or auditing 2D sprites, pixel art, 2.5D HD-2D billboards, tilesets, or 9-slice UI sheets. Lock **1 style-pilot sprite** and verify on **2x zoomed contact sheets** before batching a full roster (Article 1, Article 6, Article 8).

## 1. Pixel Craft, Value & Style Consistency

| Concept | Industry Standard & Game-Ready Rule | Common Mistake to Prevent |
| --- | --- | --- |
| **Uniform PPU (Anti-Mixels)** | Lock one global **Pixels Per Unit (PPU)** / logical pixel grid across characters, props, tiles, and UI (e.g., `16`, `24`, or `32 px/unit`). Never scale sprites unevenly or mix resolutions (**mixels**). | Placing a 256 px crisp boss beside a 32 px blocky hero or scaling pixel sprites by `1.37x`. |
| **Hue Shifting** | Shift shadows toward cooler hues (blue/violet) and highlights toward warmer hues (yellow/peach) along a curated **ramp palette** (`16–64` colors)—never muddy pure black/white shading. | Shading by sliding only lightness/value down to flat grey/black ("muddy shadows"). |
| **Silhouette & Sel-Out** | Ensure instant **silhouette recognition** in solid black and blurred greyscale (**Squint Test**). Use dark tinted outlines or **selective outlining (sel-out)** (brighter outline on lit edges, darker on shadowed edges) to lift characters cleanly off backgrounds. | Flat uniform pure-black outlines everywhere OR zero edge contrast melting into floor tiles. |
| **Ban Banding & Pillow Shading** | Reject **pillow shading** (shading rings centered blindly around the sprite outline ignoring light direction), **banding** (staircase lines hugging parallel pixels), jagged **jaggies**, and stray **orphan pixels** (noise). | Accepting raw AI raster noise downscaled linearly as "pixel art." |
| **Consistent Light & Palette** | Lock one consistent global light direction (typically top-left or top-center) and value-zoned **60-30-10 palette** (low-contrast desaturated backgrounds, mid-value props, high-contrast characters/projectiles). | Characters glowing from the left while tilesets are lit from the bottom-right. |

## 2. 2D Sprite Animation & 2.5D HD-2D Craft

| Concept | Industry Standard & Game-Ready Rule | Common Mistake to Prevent |
| --- | --- | --- |
| **Keyframes -> Breakdowns** | Block clear **Keyframes** (Anticipation -> Contact/Peak -> Follow-Through) first, add expressive **Breakdowns**, and keep loop frame counts tight: Idle `4–6f`, Run `6–8f`, Light Attack `3–5f`, Heavy Attack `6–10f`, Hurt/Death `3–6f`. | Generating 24 muddy similar frames that lack crisp pose silhouettes and bloat atlas VRAM. |
| **Smear Frames & Sub-Pixel** | Use **1–2 Smear Frames** (swept motion arc bridging wind-up to follow-through) for fast melee slashes/dashes, and **sub-pixel animation** (shifting color weights by 1 pixel step) for breathing idles. | Drawing rigid wooden limb swings with no motion arc across 4–6 frames. |
| **Consistent Foot-Anchor Pivot** | Align every animation frame to an identical **bottom-center foot-anchor pivot** inside a uniform logical frame box (e.g., `64x64` or `128x128`) so characters never bob, slide, or jitter during loops. | Auto-trimming individual frames without recording pivot offsets so sprites vibrate wildly. |
| **2.5D / HD-2D Billboards** | Anchor grounded shadow discs under billboarded sprites, tilt slightly toward camera pitch (or Y-axis cylindrical billboard) to avoid paper-thin perspective distortion, and enable alpha-cutout depth write (`alphaTest`) for clean Z-sorting with 3D props. | Unsorted transparent quads causing depth-buffer flickering or sprites floating above floor. |

## 3. Texture Atlases, Filtering, Alpha & Autotiling

| Concept | Industry Standard & Game-Ready Rule | Common Mistake to Prevent |
| --- | --- | --- |
| **POT Texture Atlases** | Pack related animations/tiles into **Power-of-Two (POT)** atlases (`512x512`, `1024x1024`, `2048x2048`) with structured JSON/XML/engine metadata (`frame`, `pivot`, `durationMs`, `hitFrame`) to collapse draw calls. | Binding 60 separate individual PNGs per character and blowing draw-call budgets. |
| **2 px+ Extrusion & Padding** | Add **`>= 2 px` edge-pixel extrusion** plus `>= 2 px` gutter padding around every packed sprite/tile in the atlas to prevent **texture bleeding / sub-pixel hairline seams** during camera scroll. | Zero-padding tilemaps so flickering grid lines appear between tiles whenever the camera moves. |
| **Point vs. Bilinear + PMA** | For **pixel art**: use **Nearest-Neighbor (`Point`) filtering** + **Mipmaps OFF** + pixel-snapped camera coordinates. For **painterly/HD/vector sprites**: use **Bilinear filtering** + **Premultiplied Alpha (PMA)** (or RGB border dilation) to eliminate **white/dark alpha halo fringes**. | Turning linear filtering + mipmaps on pixel art (blurry soup) or shipping straight alpha with white fringe edges. |
| **Autotiling & Parallax** | Build modular terrain using **16-tile Wang** or **47-tile Blob autotiling** rulesets and layer backgrounds into **3–5 Parallax Depth Planes** (sky -> far desaturated -> mid -> crisp playable -> subtle foreground). | Painting giant non-reusable level bitmaps or giving background clouds higher contrast than enemies. |
| **9-Slice UI Sheets** | Author sculpted UI panels/buttons/pills with explicit corner margins (`marginRatio` clamped to logical widget size) and full `normal`/`hover`/`pressed`/`disabled` frames. | Stretching whole button sprites unevenly so beveled corners distort into footballs. |

## 4. AI 2D Sprite Generation & Post-Processing Pipeline

1. **1-Pilot Style Lock:** Generate and inspect **1 hero pilot sprite** first (specifying camera angle—e.g. `"orthographic side view"` / `"3/4 top-down RPG"` / `"2.5D HD-2D sprite"`—silhouette, palette, light direction, and `"solid neutral chroma background"` or transparent `background` per model schema; include `"This is a video game"` on UI mocks). Reuse a single `flow_id` and validate non-zero image bytes.
2. **Reference-Anchored Roster & Frames:** Feed the locked pilot sprite back as a reference image for directional turns, animation poses, and sibling characters so proportions, line weight, and palette never drift.
3. **Deterministic Post-Processing Script (Article 4, Article 9):** Run a repeatable pure-Node/image pipeline to: (a) decontaminate chroma/alpha edges (zero halo fringe), (b) quantize to target palette + clean orphan pixels if pixel-art, (c) align every frame to the exact bottom-center foot pivot, and (d) pack into a POT atlas with `>= 2 px` extrusion + JSON frame manifest.
4. **2x Zoomed Contact-Sheet & Flipbook QA:** Inspect a **2x zoomed strip/contact sheet** (checking feet alignment, limb continuity, mixels, alpha edges, and readability over the actual game background) BEFORE batching full sheets.

## Quick 2D Sprite & Atlas Audit Checklist

- [ ] Uniform global PPU across all sprites and tiles (zero mixels); consistent top-left/global light direction.
- [ ] Every animation frame shares an identical bottom-center foot-anchor pivot (zero loop jitter).
- [ ] POT texture atlas includes `>= 2 px` extrusion + padding and structured JSON frame/pivot metadata.
- [ ] Pixel art uses `Point`/nearest filtering (`mipmaps: false`); HD/painterly sprites use PMA / decontaminated alpha (zero fringe).
- [ ] 2x zoomed contact sheet verified for silhouette, smear arcs, clean alpha edges, and background separation.
