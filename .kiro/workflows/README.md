# Workflows

Workflow definitions for this repository live here as `<name>.workflow.json`.

Planned for phase 2, run as parallel, independently verifiable tracks once the visual core is approved:

- `hook-core`: recorder, installer/remover, stream tail, tested against a temp home directory.
- `extension`: webview host, consent card, validated messaging, staged `kiro-boss-1.0.0.vsix`.
- `arena`: leaderboard and online field relay for boss.flownie.com, plus the extension-host client.

Each track ends with `pnpm verify` passing on a clean tree.
