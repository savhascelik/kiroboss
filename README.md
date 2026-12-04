# Kiro Boss

A calm action show for Kiro IDE. While Kiro works on a prompt, every hook event grows something out of an endless autumn pumpkin field and the Kiro hero cuts it down. When Kiro stops, the field comes to rest.

Status: 1.5.0. The extension, the hook recorder, the browser showcase and the online arena server (boss.flownie.com) are complete.

## Install the extension

Kiro Boss is published on Open VSX: [open-vsx.org/extension/savhascelik/kiro-boss](https://open-vsx.org/extension/savhascelik/kiro-boss). Install it from the Extensions view in Kiro IDE, or build the VSIX yourself:

```sh
pnpm install
pnpm package      # builds everything, then writes kiro-boss-1.5.0.vsix at the repo root
```

In Kiro IDE run **Extensions: Install from VSIX...** and pick `kiro-boss-1.5.0.vsix`.

## Use it

- Open the **Kiro Boss** view in the Activity Bar. **Kiro Boss: Open Full Arena Tab** opens the same arena in a full-size editor tab. **Kiro Boss: Open Arena in New Window** moves that tab into its own window for a second screen (where the editor offers floating windows; otherwise drag the tab out). Opening the tab again reveals it where it is.
- In a trusted window the setup card lists every path the hook install writes: `~/.kiro/hooks/kiro-boss.json` and `~/.kiro/kiro-boss/recorder.mjs`. Pressing **Install** is the consent; nothing is written before it. **Kiro Boss: Remove Hook** deletes exactly those two files and keeps the data folder `~/.kiro/kiro-boss/`.
- The recorder appends hook events to `~/.kiro/kiro-boss/stream/`. Every other open Kiro window registers itself in `~/.kiro/kiro-boss/windows/`, so windows see each other at once. CLI sessions and Crew subagents join as their own characters. Each of them gets its own stable spirit color from its session id (never your pearl white) and a plain label with its workspace folder name under the spirit. The label stays on your machine. At most 3 Crew spirits show at once; further Crew sessions still count and appear as a quiet "+N Crew" note beside your hero. Any session other than this window's own that sends no event for 3 minutes leaves quietly and returns with its next event.
- The hero's weapon follows the active model, read live from `kiroAgent.modelSelection` (fallback `kiroAgent.agentModelSelection`; CLI sessions use `chat.defaultModel` in `~/.kiro/settings/cli.json`). A model change plays a short weapon transformation.

  | Model | Weapon |
  | --- | --- |
  | Opus and other heavy tiers | Frost hammer: wide area, ground shake |
  | Sonnet | Crescent blade: flowing arc combos |
  | Haiku, Lite | Twin daggers: very fast, woven with dashes |
  | Auto, unknown | Frost lance: long piercing reach |

  The tool category picks the technique: write a three-hit combo with a finisher, read a quick probing strike, shell a dash-through cut, web a thrown weapon that returns, mcp a spectral second weapon, workflow ice pillars that call the Crew. A passing test puts the weapon in its peak state for a few strikes.
- Words live in the world. A small word (write, read, shell, web, mcp, workflow, test) is carved into the soil at the foot of each new pumpkin and fades. Whispers are on by default; turn them off with the `kiroBoss.whispers` setting. Important moments get one large word of 3D letters that rises out of the soil behind the action, lit and fading into the fog, and crumbles back: BOSS, CRITICAL, COMMIT, FAILED, HARVEST, PERFECT, and in duels CLASH, FROZEN, K.O. At most one every 4 seconds.
- During a strike the hero's body twists into the swing and two arms grow out to hold the weapon, then melt back. Hits pause the scene for a few frames and jolt the monster; only strong hits shake the camera.
- The camera frames the moment: a wide follow shot, a slow pull-back when a boss rises, brief slow motion on a critical hit or a perfect dodge.
- When Kiro stops, a 6-8 second replay of the round's best moment plays (rebuilt from the event sequence), then a quiet card with this round's Code, efficiency, best combo, grade (S, A, B or C) and perfect dodges. The grade measures play (perfect dodges, recovered Code, few hits taken, a little essence); it stays on your machine and is never sent anywhere. Click or Esc skips; nothing is lost by not watching.
- Performance: an unfocused or hidden view drops to 30 fps, the side panel renders without bloom, and on battery power (where the webview reports it) bloom is off and resolution drops.
- In the scene, click a pumpkin to mark it or plant practice seeds; Space releases a frost nova; right click or Shift dodges. Toys never add Code.
- Sound is synthesized with Web Audio and starts muted. Use the dock button or **Kiro Boss: Toggle Sound**.
- Demo mode plays a simulated Kiro stream with a manual model picker. It is on until the hook is installed.
- **Duel the Ghost** starts a 1v1 spirit duel against the Duel Champion Ghost at once, offline or online. Before every duel you pick your weapon.

## Monsters fight back

- Monsters wind up visible attacks on the ground before they hit: a pumpkin bite, a brute charge, a spitter's seed volley, a scarecrow's scythe, a crow's swoop, and the boss's slam, sweep and roll. A hit staggers or dazes the hero and can break its combo.
- Some hits steal part of the Code flying to the hero. The thief glows in the Code color and grows with what it holds. Harvesting it returns exactly what it stole; when Kiro stops, every thief drops its Code back. Theft never lowers your total Code and never changes the leaderboard.
- The hero reads attacks and dodges most heavy ones, circles big monsters and strikes in short combos. You can dodge too: **right click** dodges away from a monster under the cursor or toward the clicked point, **Shift** dodges at the last pointer position. Space is still the frost nova.
- A dodge in the last moment before the hit (0.18 s) is a perfect dodge: PERFECT, a short slow motion, and a frost counter that freezes and damages the attacker. Dodges never add Code.
- Duels move too: melee strikes wind up visibly, spirits keep their distance and sidestep while their strike cools down, and the same right click or Shift dodge makes a winding-up strike miss. A perfect dodge staggers and counters the attacker. The Ghost dodges as well, a little later.

## The living field

- The field is restless. While Kiro works but no event arrives, sleeping pumpkins wake on their own, stronger the longer the calm lasts, and rare surprises appear (a scarecrow, a crow flock, a brute). These monsters hold no Code. They give essence, a dim frost mote that flows into the hero: it shortens the nova cooldown and empowers some strikes. Essence is never shown as a number and never counts on the leaderboard.
- A failing test or a failing shell command raises a few scattered gravestones toward the fog, and a scarecrow with a scythe climbs out of one. A passing test or shell command crumbles them all. Graves are never targets and never hold Code. For shell commands the recorder stores only pass or fail from the exit code, never the command or its output.
- Scarecrows call crows. Web and mcp tools now grow spitters, pumpkins that spit seed volleys (the same Code as before).
- After every four minutes of work comes half a minute of midnight: denser fog, cooler light, dim embers, and more graves. It fades back to dusk.
- This update changes the recorder (revision 2). The setup card offers the update once; until you accept it, shell commands raise no graves.

## Second screen

Only the full arena tab can leave the main window; the Activity Bar view stays where it is. **Open Arena in New Window** runs the editor's "Move Editor into New Window" command when it exists and otherwise asks you to drag the tab out. This follows the editor API and has not yet been checked in a real Kiro IDE: floating windows and that command, whether the move reloads the arena (its field then starts fresh; Code is never counted twice), frame pacing and pixel ratio inside a floating window, battery status in the webview, and restoring the floating window after a restart. Details are in `.kiro/specs/phase-a/design.md`.

## Code and the efficiency metric

- Code is earned only by harvesting what Kiro's real work spawns. Player clicks, toys, dodges and the monsters that wake without an event never add Code. Stolen Code always comes back, so the total never goes down.
- Essence and the round grade are local play measures. Neither is part of the efficiency metric or the leaderboard.
- Line Code is live. Every write tool call carries a line count the recorder takes from the tool input: a replace counts removed plus added lines, a whole-file write its line count. Only the number is kept, never content.
- In a git repository that live count is provisional. At `Stop` a detached background worker (so the hook stays fast) computes the real line and commit delta, and the round's live line Code is trued up to it: the difference is added, or, when the live count was higher, taken from the next line Code. Banked Code never goes down, nothing counts twice, and the total equals what git alone would give. The first `Stop` in a repository only saves a git baseline, so that round's live lines stand. In a folder without git, the write lines count as before, with no reconciliation.
- Efficiency is Code per 100 Kiro credits, using each turn's real credits when they are known.

## Kiro credits

The credits readout shows what is left of the monthly allowance (`kiroBoss.monthlyCredits`, 1000 by default, resetting on `kiroBoss.creditResetDay`, default 1) and how much was used since the reset. Past the allowance it says plainly how far over it is; it never sits at a clamped 0.

The numbers come from the local Kiro session records on this machine (`~/.kiro/sessions/`), which hold the real credits of every finished turn and the session's model. Other machines and the web are not included. A read-only reader in `packages/hook-core` tails each session's `messages.jsonl` by byte offset, decodes only `usage_summary` lines and keeps only their credit numbers, plus the `modelId` of `session.json`; CLI sessions are read from `sessions/cli/<id>.json` the same way. Prompts, replies and every other field are dropped and never stored, logged or sent. The record format is undocumented and may change; when it is missing or unreadable everything falls back to the estimates below, labeled "estimated".

While a turn runs, its credits show as a model-weighted estimate (labeled "incl. estimate"). When the turn's real value is recorded, the extension host sends a `CreditUsage` event that replaces the estimate in the world, and adds the real value to the score totals once. The session's recorded model picks the hero's weapon when known, before the `kiroAgent.modelSelection` setting.

The estimate spends a fixed cost per event, scaled by the model that was active:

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

The credit tooltip in the HUD says where the numbers come from and what they leave out.

## Online arena (opt-in)

The network is off by default. Open the online panel, type a handle, pick a spirit color and press **Sign In**. Sign-In creates an Ed25519 key that stays in the editor's secret storage; **Kiro Boss: Sign Out** turns the network off again. The WebSocket client runs only in the extension host, never in the webview.

- **Shared online field.** Up to 8 developers per room share the endless field. You are the pearl white spirit; the others appear in the colors they chose (amber, emerald, sapphire, crimson, violet, teal, rose, gold) with a plain `@handle` label and help cut pumpkins and the room boss.
- **1v1 spirit duel.** Click another player's spirit or the Duel button in the member list to send a request. Both players pick a weapon first (frost hammer, crescent blade, twin daggers or frost lance); on the field the Kiro model keeps choosing. Reach beats speed, speed beats area, area beats reach; the crescent is neutral. Two strikes landing at the same moment clash: the weapons lock, both spirits are pushed back and nobody takes damage. Pumpkin harvest charges a weapon-specific peak attack (hammer ground fissure, crescent frost arc, daggers chained shadow cuts, lance piercing beam). The camera keeps both spirits in frame and a knockout plays back in slow motion. The rules live in `packages/protocol`, so the server and the clients run the identical match. If nobody is online, the Ghost duel starts with zero wait; the Ghost picks its weapon from the duel seed.
- **Worldwide leaderboard.** Ranked by Code per 100 credits from cumulative totals. A handle is ranked from 10 credits.

- **Visible by default, hidden on request.** Signed-in players are public: visitors on boss.flownie.com see them in the "Online now" list and can watch their field. **Appear offline** in the online panel (or on the site) removes you from lists, spectating, profiles and public boards.
- **Pair a browser.** **Pair a browser** shows a one-time code (`XXXX-XXXX`, 5 minutes). Typing it in the site's online panel lets that browser's own key act for your handle for 7 days, signed by this extension's key. Paired browsers are listed with **Revoke**; they can play and duel, but scores come only from the extension.

What goes over the wire: your handle, public key and signatures (with a fresh nonce and timestamp), spirit color, visibility, whether Kiro is working, the strike style, the duel weapon you picked, the tool category of each scored event and pass or fail when it was a test, room boss damage, duel inputs, your cumulative Code and credit totals and the number of bosses cut. What never does: code, prompts, file names or paths, folder names, tool input or output. Both the client and the server reject any message that carries such a field.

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
| `?quality=low` | Side-panel profile: no bloom, lower resolution |
| `?model=heavy` | Start with a model tier (`heavy`, `balanced`, `light`, `auto`) |
| `?budget=100` | Credit budget |
| `?peers=3` | Simulate 3 remote spirits (no network) |
| `?duel=ghost` | Start a Ghost duel at once (`&duelSeed=` fixes the seed) |
| `?weapon=hammer` | Preselect the duel weapon (`hammer`, `crescent`, `daggers`, `lance`) |
| `?whispers=0` | Start with whisper words off (the Words toggle in the model panel is remembered) |
| `?replay=1` | Replay the first round that ends during `?t=` |
| `?arena=ws://localhost:8787/ws` | Arena address for the online panel (default: the serving host's `/ws`) |

## Arena server

```sh
pnpm --filter @kiro-boss/showcase build
pnpm --filter @kiro-boss/arena-server build
pnpm --filter @kiro-boss/arena-server start      # http://localhost:8787, WebSocket on /ws, spectators on /watch
docker build -f apps/arena-server/Dockerfile -t kiro-boss-arena .
docker run -d -p 8787:8787 -e TRUST_PROXY=1 -v kiro-boss-data:/data kiro-boss-arena
```

The served site opens on the demo field. Around it: a quiet "Online now" list (`@handle`, spirit color, state, season rank), spectating a player (`#watch/<handle>`, a field the browser grows from the player's seed and activity categories only, 10 s late), live duels read-only (`#duel/<id>`, the same frames the players get), the leaderboard (`#board`, tabs all-time, this season, today and the Preseason archive), profiles with a report action (`#u/<handle>`), the pairing-code field and the Open VSX link. Everything except pairing and play uses the anonymous read-only channel and the public API.

Besides the arena, the server runs a read-only spectator channel (`/watch`), a small public API (`/api/season`, `/api/board`, `/api/profile/<handle>`, `/api/report`), seasons with a Preseason archive, visibility, browser pairing and a ban list file. See `apps/arena-server/README.md` for environment variables, the data volume, backups, the ban list, CSP, Docker and TLS, and `.kiro/specs/phase-b/design.md` for the wire contract.

## How it was built with Kiro

The tracked `.kiro/` folder is the build record.

- **Steering** (`.kiro/steering/`, always included): `product.md` holds the spirit, the zero-clutter UI rules, the metric and the isolation rules; `tech.md` the layer rules, the hook contract, the webview CSP and the 250-line limit; `structure.md` the layout and naming. Every session and every workflow step worked to these rules.
- **Specs** (`.kiro/specs/`): one set per phase, written before the code and updated to match what shipped. Open questions (duel rules, how the git count fits the 250 ms hook budget, who owns online state) were decided in the design file of their phase, not in chat.

  | Spec | What it built |
  | --- | --- |
  | `visual-core` | Deterministic engine, Three.js renderer, browser showcase |
  | `phase-2` | Hook recorder and installer, extension, arena server, VSIX |
  | `phase-a` | Weapons and techniques, words, camera director, round replay, duel weapons |
  | `combat-quality` | 3D soil letters, telegraphs and dodges, monster attacks, Code theft, graves, midnight |
  | `real-credits-live-code` | Real credits from local session records, live line Code, Crew cap |
  | `phase-b` | Online list, spectating, seasons, browser pairing, security gates |

- **Hooks**: the game itself runs on Kiro hooks (`SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Stop`). During development, `.kiro/hooks/line-limit.json` ran `scripts/check-lines.mjs` on every save and reported files that reached 250 lines.
- **Agent**: `.kiro/agents/field-artist.json` is scoped to the renderer: procedural art only, no game rules, verified against the showcase.
- **Workflows**: the visual core was built in one Vibe session and tuned against screenshots of the showcase (`?t=` fast-forwards the demo). Every later phase ran as a Kiro workflow: a plan, parallel tracks in their own git worktrees, integration, one review pass, one fix pass, then a fast-forward merge to `main`. `.kiro/workflows/phase-2.workflow.json` is the kept example. The single review pass found real bugs before each merge, among them score totals overwritten across windows, real credits counted twice after a settings change, and hidden players still visible in shared rooms.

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
