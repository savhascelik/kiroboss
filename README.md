# Kiro Boss

A calm action show for Kiro IDE. While Kiro works on a prompt, every hook event grows something out of an endless autumn pumpkin field and the Kiro hero cuts it down. When Kiro stops, the field comes to rest.

Status: 1.0.0. The extension, the hook recorder, the browser showcase and the online arena server (boss.flownie.com) are complete.

## Install the extension

```sh
pnpm install
pnpm package      # builds everything, then writes kiro-boss-1.0.0.vsix at the repo root
```

In Kiro IDE run **Extensions: Install from VSIX...** and pick `kiro-boss-1.0.0.vsix`.

## Use it

- Open the **Kiro Boss** view in the Activity Bar. **Kiro Boss: Open Full Arena Tab** opens the same arena in a full-size editor tab.
- In a trusted window the setup card lists every path the hook install writes: `~/.kiro/hooks/kiro-boss.json` and `~/.kiro/kiro-boss/recorder.mjs`. Pressing **Install** is the consent; nothing is written before it. **Kiro Boss: Remove Hook** deletes exactly those two files and keeps the data folder `~/.kiro/kiro-boss/`.
- The recorder appends hook events to `~/.kiro/kiro-boss/stream/`. Every other open Kiro window registers itself in `~/.kiro/kiro-boss/windows/`, so windows see each other at once. CLI sessions and Crew subagents join as their own characters.
- The hero's strike style follows the active model, read live from `kiroAgent.modelSelection` (fallback `kiroAgent.agentModelSelection`; CLI sessions use `chat.defaultModel` in `~/.kiro/settings/cli.json`).
- In the scene, click a pumpkin to mark it or plant practice seeds; Space releases a frost nova. Toys never add Code.
- Sound is synthesized with Web Audio and starts muted. Use the dock button or **Kiro Boss: Toggle Sound**.
- Demo mode plays a simulated Kiro stream with a manual model picker. It is on until the hook is installed.
- **Duel the Ghost** starts a 1v1 spirit duel against the Duel Champion Ghost at once, offline or online.

## Code and the efficiency metric

- Code is earned only by harvesting what Kiro's real work spawns. Player clicks and toys never add Code.
- In a git repository, the recorder adds a line and commit contribution at `Stop` (computed in a detached background worker, so the hook stays fast). In a folder without git, write tools count the lines they write. Only numbers are kept, never content.
- Efficiency is Code per 100 Kiro credits.

## Credits are model-weighted estimates

Kiro hooks carry no billing data, so the credit numbers in Kiro Boss are **model-weighted estimated credits**, not your real bill. Every prompt and tool event spends a fixed cost scaled by the model that was active:

| Event | Base cost |
| --- | --- |
| Prompt submitted | 1.0 |
| Tool used | 0.2 |
| Session start, stop, git contribution | 0 |

| Model family | Weight |
| --- | --- |
| Opus (and other heavy tiers) | ~2.2x |
| Sonnet, Auto | 1.0x |
| Haiku, Lite (and other light tiers) | 0.4x |
| Unknown | 1.0x |

The session budget defaults to 100 credits; change it with the `kiroBoss.creditBudget` setting. The credit tooltip in the HUD says the same.

## Online arena (opt-in)

The network is off by default. Open the online panel, type a handle, pick a spirit color and press **Sign In**. Sign-In creates an Ed25519 key that stays in the editor's secret storage; **Kiro Boss: Sign Out** turns the network off again. The WebSocket client runs only in the extension host, never in the webview.

- **Shared online field.** Up to 8 developers per room share the endless field. You are the pearl white spirit; the others appear in the colors they chose (amber, emerald, sapphire, crimson, violet, teal, rose, gold) with a plain `@handle` label and help cut pumpkins and the room boss.
- **1v1 spirit duel.** Click another player's spirit or the Duel button in the member list to send a request. After acceptance the two spirits fight with blade strikes and frost lances powered by pumpkin harvest. If nobody is online, the Ghost duel starts with zero wait.
- **Worldwide leaderboard.** Ranked by Code per 100 credits from cumulative totals. A handle is ranked from 10 credits.

What goes over the wire: your handle, public key and signature, spirit color, whether Kiro is working, the strike style, the tool category of each scored event, room boss damage, duel inputs and your cumulative Code and credit totals. What never does: code, prompts, file names or paths, folder names, tool input or output. Both the client and the server reject any message that carries such a field.

## Browser showcase

```sh
pnpm dev          # http://localhost:5178
```

URL options:

| Option | Effect |
| --- | --- |
| `?t=20` | Fast-forward the simulated stream by 20 seconds |
| `?auto=0` | Start without the demo stream |
| `?seed=7` | Change the world seed |
| `?quality=low` | Skip bloom |
| `?model=heavy` | Start with a model tier (`heavy`, `balanced`, `light`, `auto`) |
| `?budget=100` | Credit budget |
| `?peers=3` | Simulate 3 remote spirits (no network) |
| `?duel=ghost` | Start a Ghost duel at once (`&duelSeed=` fixes the seed) |
| `?arena=ws://localhost:8787/ws` | Arena address for the online panel (default: the serving host's `/ws`) |

## Arena server

```sh
pnpm --filter @kiro-boss/showcase build
pnpm --filter @kiro-boss/arena-server build
pnpm --filter @kiro-boss/arena-server start      # http://localhost:8787, WebSocket on /ws
docker build -f apps/arena-server/Dockerfile -t kiro-boss-arena .
```

See `apps/arena-server/README.md` for environment variables, Docker and TLS.

## Check

```sh
pnpm verify       # line limit, typecheck, tests, production builds
pnpm icons        # regenerates the store icon from its procedural source
```

## Layout

| Path | Role |
| --- | --- |
| `packages/protocol` | Stream events, credits, spirit colors, duel rules, arena wire types and guards. No dependencies. |
| `packages/hook-core` | Recorder, hook installer and remover, stream tail, window registry. Node only. |
| `packages/game-engine` | Deterministic field and duel simulation, peers, demo stream. No DOM. |
| `packages/renderer` | Three.js view of a world and synthesized sound. No game rules. |
| `apps/extension` | Kiro IDE extension: host, webview and VSIX packaging. |
| `apps/showcase` | Browser preview with a simulated Kiro stream and the online panel. |
| `apps/arena-server` | WebSocket arena and static showcase for boss.flownie.com. |

## License

MIT. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.

## Independent community extension

Kiro Boss is an independent community extension. It is not an official Kiro product and is not affiliated with or endorsed by the Kiro team.
