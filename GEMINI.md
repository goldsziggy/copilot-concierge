# Workspace automation (Gemini / Antigravity)

- Changes made by Gemini in this repository are automatically mirrored to Google Drive (`My Drive/concierge/Repo`, rclone target `gdrive-backup:concierge/Repo`) via `.agents/hooks.json` and `scripts/sync-gdrive.mjs`.
- `PostToolUse` marks the local repo dirty (`.git/gdrive-sync-dirty`) after mutating tools (`edit_file`, `write_file`, `run_command`), and `Stop` checks the tracked/working tree fingerprint and queues a detached, lock-guarded incremental `rclone sync` only when files actually changed (state cached in `.git/gdrive-sync-state.json`, log in `.git/gdrive-sync.log`).
- To trigger a manual sync or preview changes, run `npm run sync:gdrive` or `npm run sync:gdrive -- --dry-run` (pass `--force` to ignore the cached fingerprint).
- The hook fails open cleanly on machines where `rclone` or the `gdrive-backup:` remote is not configured.
