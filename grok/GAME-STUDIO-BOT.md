# Dedicated GrokBot Roster

The fresh 6-bot Game Studio GrokBot roster (1 Entry Bot + 5 Specialist Task Bots, each in its own self-contained folder with `BOT.md`, `manifest.json`, and scoped `zstack` skills under `workflows/`) lives at `grok-bots/` in the `zstack` repository root and packages into `dist/zstack-grokbot-<version>.zip`:

- `grok-bots/00-studio-director/` — **Entry Bot** (the single bot you talk to)
- `grok-bots/01-design-and-economy/` — Game design, levels, narrative & 1,000-seed economy sims
- `grok-bots/02-gameplay-engineer/` — Decoupled sim, engine code & perf audits
- `grok-bots/03-art-ux-vfx/` — Art Bible, sculpted 9-slice UI, 3-beat VFX, 2D sprites & 3D models
- `grok-bots/04-audio-voice/` — WebAudio greybox, ElevenLabs SFX/VO & LUFS mastering
- `grok-bots/05-playtester-qa/` — Independent read-only-on-source live playtester & 2x crop gatekeeper

Run `npm run sync:grok && npm run package` to sync scoped `zstack` skills into every bot folder and build `dist/zstack-grokbot-<version>.zip`.
