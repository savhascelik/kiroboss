# Kiro Boss

A calm action show for Kiro IDE. While Kiro works on a prompt, every hook event grows something out of an endless autumn pumpkin field and the Kiro hero cuts it down. When Kiro stops, the field comes to rest.

Status: phase 1, the playable visual core (engine, renderer, browser showcase). Hooks, the extension and the online arena follow in phase 2.

## Run the showcase

```sh
pnpm install
pnpm dev          # http://localhost:5178
```

URL options: `?t=20` fast-forwards the simulated stream by 20 seconds, `?auto=0` starts without the demo, `?quality=low` skips bloom, `?seed=7` changes the world seed.

In the scene: click a pumpkin to mark it, pick the seed tool to plant practice pumpkins, press Space for a frost nova. The last dock button opens the simulator (keys `P`, `1`-`8`, `C`, `W`, `L`, `S`, `A`).

## Check

```sh
pnpm verify       # line limit, typecheck, tests, production build
```

## Layout

| Path | Role |
| --- | --- |
| `packages/protocol` | Stream event schema, guards, classifiers. No dependencies. |
| `packages/game-engine` | Deterministic simulation. No DOM. |
| `packages/renderer` | Three.js view of a world. No game rules. |
| `packages/hook-core` | Phase 2: recorder, installer, stream tail. |
| `apps/showcase` | Browser preview with a simulated Kiro stream. |
| `apps/extension` | Phase 2: Kiro IDE extension. |
| `apps/arena-server` | Phase 2: leaderboard and online field. |

## License

MIT. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.
