# Game UI, UX & Polish Field Notes (15 Techniques)

Progressive-disclosure reference for `game-feel-and-levels` and `/gamestudio` (`ux-vfx`, `playtester`, `sprite-artist-2d`). Open **only** when designing or overhauling game menus, HUDs, cards, inventory, prompts, or tactile UI polish. Prove visual quality on real rendered PNGs plus **2x zoomed control crops** (Article 6, Article 8).

## 1. Visual Hierarchy, Sculpted Chrome & Ergonomics

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 01 | **200 ms Visual Hierarchy** | Enforce strict eye-lock priority: **(1)** player, **(2)** threat/telegraph, **(3)** objective, **(4)** HUD; verify in blurred greyscale (**Squint Test**) that chrome never steals focus from gameplay. | Cluttered high-saturation HUD boxes competing directly with enemies and projectiles. |
| 02 | **Sculpted 9-Slice Frameworks** | Lock visual mocks first (`"This is a video game"` in art prompts), then wire panels, buttons, pills, and badges onto a sculpted **9-slice UI kit** (e.g., CC0 Kenney UI Pack & Prompts or custom bespoke plates) clamping corner insets to logical widget size (`min(rawCorner, widgetDim * 0.45)`). | Shipping flat code-drawn rectangles, raw dev borders, or pinched football buttons on narrow pills. |
| 03 | **Complete State Matrix** | Author distinct visual + motion feedback for every interactive state: `normal`, `hover`, `pressed` (e.g., `+2 px` Y depress + brighter rim), `focused` (gamepad ring), and `disabled` (desaturated, non-clickable). | Leaving hover/pressed states identical to idle so menus feel dead or broken. |
| 04 | **Diegetic & Spatial First** | Put urgent combat state directly in the world when legible (floating stagger arc, weapon charge glow, low-ammo clip tint, overhead parry glint) before adding another corner HUD meter. | Forcing players to stare at screen corners while dodging fast attacks in center frame. |
| 05 | **Fitts's & Hick's Ergonomics** | Make primary actions large and edge/corner-anchored (**Fitts's Law**) and keep each menu layer to `<= 4–5` clear choices (**Hick's Law**) with sane default focus. | Tiny nested icons or 14-button modal walls that stall momentum between matches. |

## 2. Tactile UI Juice, Layout & Accessibility

| # | Technique | How to Build It | Common Mistake to Prevent |
| --- | --- | --- | --- |
| 06 | **Non-Linear Easing & Overshoot** | Animate panels, cards, popups, and counters with short springs or cubic/back curves (`120–220 ms`, `easeOutBack` on open, `easeInCubic` on close) using **unscaled UI time** so hitstop/pause never freezes UI motion. | Instant 0-frame popping or lifeless linear tweens that feel like a business spreadsheet. |
| 07 | **Drain Ghosting & Popups** | On health/shield loss, snap the primary fill immediately and trail a bright delayed ghost bar (`200–450 ms` catch-up); scale critical damage numbers larger with crisp outlines and arc offset. | Smoothly lerping raw HP with zero immediate impact snap so hits feel delayed. |
| 08 | **Split-Screen Safe Zones** | Compute every 1P/2P/4P widget width and anchor from `paneWidth` minus safe margins (`>= 16 px` / `3–5%`) and center seam width; verify `1280x720`, `800x600`, and `640x480`. | Sizing split-screen health bars or minimaps off full viewport width so panes clip. |
| 09 | **Dual Gamepad/KB Focus Parity** | Support full D-pad/stick navigation with unmistakable focus rings, explicit wrap/neighbor links, and dynamic glyph swap (`[A]`/`[Space]`, `[B]`/`[Esc]`) based on last active input device. | Menus that only work with a mouse cursor or silently lose focus when pressing Back. |
| 10 | **2x Control-Zoom Visual QA** | Capture and inspect **2x zoomed crops** of small buttons, narrow pills, keycaps, badges, and corners (idle vs. pressed) alongside full-frame screenshots before declaring `PASS`. | Signing off from zoomed-out full frames that hide pinched corners, clipped labels, or blurry glyphs. |
| 11 | **Capture-Visible Render Path** | Render game HUDs on the captured UI canvas / Scene / UMG / CanvasLayer pipeline so screenshots, trailers, and offscreen QA captures see the exact player HUD—never uncaptured debug `OnGUI`. | Shipping a HUD that disappears in screenshots or automated QA renders. |
| 12 | **Instant Retry Loop (`< 1.5s`)** | Keep Game Over -> Retry one press away with near-zero fade delay and deterministic `reset()`, skipping redundant title-screen reloads during active play sessions. | Making players sit through 5-second unskippable animations after every tough death. |
| 13 | **Multi-Channel Accessibility** | Never rely on color alone (red vs. green): pair hue with distinct icon shapes, patterns, motion, and audio; respect `reduceMotion`, `highContrast`, and UI text scale (`>= 14–16 px` readable at 720p). | Dark-on-dark low-contrast panels or rapid full-screen flashing without an accessibility toggle. |
| 14 | **Microcopy & Char-Cap Hygiene** | Keep labels crisp (`1–3` words), enforce explicit max character counts per container (tested with long localization strings), and purge all `"TODO"`, `"Lorem"`, or raw variable keys (`ui_btn_play`). | Overlapping two-line banners or truncated numbers cutting off damage/cost values. |
| 15 | **Layered Tactile UI Audio** | Pair focus/hover with a soft subtle tick (`-18` to `-22 LUFS`, slight pitch jitter), confirm with a warm crisp click, and invalid/deny with a muted low double-thud. | Silent menus or harsh full-volume piercing beeps on rapid scroll. |

## Quick Game UI & Polish Audit Checklist

- [ ] Zero boxy dev rectangles, pinched 9-slice corners, or uncaptured immediate-mode HUD overlays.
- [ ] `normal` / `hover` / `pressed` / `focused` / `disabled` states verified cleanly on 2x zoomed control crops.
- [ ] Split-screen/responsive layouts keep zero clipping and zero text overlap across target aspect ratios.
- [ ] Unscaled UI time drives animations, `reduceMotion` clamps shake/flash, and Retry restarts cleanly in `< 1.5 s`.
