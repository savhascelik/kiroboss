# Workflows

Workflow definitions for this repository live here as `<name>.workflow.json`.

## `phase-2.workflow.json`

Builds Kiro Boss 1.0.0 on top of the visual core:

1. `contracts`: shared types, guards and stubs every track builds against (`packages/protocol`, the `DuelSim`, the extension messages).
2. `tracks` (parallel, each in its own git worktree under `.worktrees/`): `hook` (`packages/hook-core`), `arena` (`apps/arena-server`), `game` (engine, renderer, showcase) and `extension` (`apps/extension`).
3. `integrate`: rebase and fast-forward the tracks onto `phase2/integration` and fix the seams.
4. `package`: icons, VSIX staging (`pnpm package`), specs, READMEs and notices.
5. `review` (one pass), `fix`, and `merge` to `main`.

Every step ends with `pnpm verify` passing and its work committed. Tests never write to the real `~/.kiro/`; hook-core tests use a temp home.
