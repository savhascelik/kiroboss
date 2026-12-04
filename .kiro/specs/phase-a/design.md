# Design: phase A

Layer rules stay as before: `protocol` has no dependencies, the engine is deterministic with no DOM, the renderer only reads World snapshots and the `world.fx` log, and only `apps/extension` imports `vscode`.

## Shared contract (`packages/protocol`)

- `weapons.ts`: `WEAPON_FAMILIES = hammer | crescent | daggers | lance`, `WEAPON_NAMES`, `weaponForModel` via `TIER_WEAPONS` (heavy hammer, balanced crescent, light daggers, auto and unknown lance). Weapons map 1:1 onto the existing strike styles (`STYLE_WEAPONS`: nova hammer, blade crescent, swift daggers, lance lance), so Code, `STYLES` and the wire `style` field are unchanged. `CATEGORY_TECHNIQUES` (write combo, read probe, shell dashCut, web throw, mcp spectral, workflow pillars, other basic), `comboStep` (0, 1, 2 = finisher), `PEAK_STATE` (4 strikes, scale 1.35, glow 1.6). Roles and `WEAPON_BEATS`: lance beats daggers, daggers beat hammer, hammer beats lance, crescent neutral; `weaponEdge` 1.2 / 0.85 / 1.
- `words.ts`: `WHISPER_WORDS`, `whisperWordFor(category, test)` (a test outcome wins, `other` gives none), `WHISPER_SECONDS`, `HEADLINE_WORDS`, `HEADLINE_TONES` (frost or amber), `HEADLINE_GAP_SECONDS = 4`, `headlineAllowed`.
- `spirits.ts`: `sessionHash` (FNV-1a), `spiritForSession(id)` returns an `OnlineColor` (never pearl), `folderLabel(path)` basename, capped at 24 chars.
- `online/duel-weapons.ts`: `DUEL_WEAPONS` (damage, reach, cooldown; the crescent equals the old `DUEL_RULES` strike), `PEAK_ATTACKS` (hammer fissure, crescent frost arc = the old frost lance, daggers shadow chain of 3 hits, lance piercing lance), `DUEL_CLASH` (window 6 ticks, lock 0.45 s, push back 2.4), `DEFAULT_DUEL_WEAPON = crescent`, `strikesClash`, `duelDamage`, `ghostWeapon(seed)` (integer mix, never touches the duel RNG).
- Wire: `duel.request`, `duel.answer`, `duel.bot` take an optional `weapon`; `duel.start` carries optional `weapons: [a, b]`. Missing means crescent, so older clients keep working. `DUEL_ACTIONS` gains `clash`; `DuelFx` gains `clash` and `peak`. Client and server guards check exact keys and the weapon family.

## Engine (`packages/game-engine`)

- `Hero.folder` (local label), new fx: `whisper`, `headline`, `weaponShift`, `weaponClash`, `peakAttack`, `knockout`; strike fx carry `weapon`, `technique`, `combo`. `World` gains `mode`, `headlineAt`, `round`, `lastRound`, `replay`.
- Sessions: non-main local heroes get `spiritForSession(sessionId)` and `folderLabel(cwd)`; `windowJoin` takes the window id and an optional folder. The main window keeps the pearl look.
- `show/words.ts`: one whisper per tool event at the spawned pumpkin; headlines gated by `headlineAllowed` on the tick clock (ticks count while paused), so at most one every 4 s.
- `show/round.ts`: moments (boss 4, bossDown 10, critical 3, commit 6, failed 2, harvest 1, cap 400); on pause `lastRound` with Code this round, credits, efficiency, best combo, harvests and the best 7 s window. Code and credits keep settling while the world rests.
- `replay/round-recorder.ts` + `round-replay.ts`: the engine records `(tick, input)` from the round start plus a `structuredClone` checkpoint every 10 s (cap 20 000 inputs). `roundReplay()` clones the nearest checkpoint, re-applies inputs headless to the start of the best moment and returns a `ReplayPlayer` of 6-8 s. It never touches the live world.
- Duel: `duel/strikes.ts` holds strike, hit and peak code. Melee strikes on the opponent pend for the clash window; two pending strikes within 6 ticks clash (both lock, pushed apart, no damage), otherwise the pending strike lands with the weapon edge applied. The frost input releases the weapon's peak attack. `DuelSim({ seed, ghost, weapons })` exposes `weapons`; the ghost's harvest bias is still the first RNG draw.
- Projection (`duel/project.ts`, `project-fx.ts`): `world.mode = 'duel'`, hero styles from the weapons, CLASH / FROZEN / K.O. headlines on the world clock. Sessions keep 2 s of snapshots; `knockoutReplay()` replays the last 1.6 s at 0.4 speed.

## Arena server

`DuelHub.request/answer/bot` take the weapon, the ghost side gets `ghostWeapon(seed)`, `new DuelSim({ seed, ghost, weapons })`, and both `duel.start` messages carry `weapons`. A test runs a server ghost duel and a local `DuelSim` with the same seed and weapons and compares the result.

## Renderer (`packages/renderer`)

- Looks: local heroes with a spirit use the spirit colors at their role's scale; `hero.folder` draws a smaller, dimmer label under the spirit.
- Weapons: `geometry/weapons.ts` (procedural meshes), `actors/weapon-view.ts` (peak state, trail, 0.6 s frost-shard morph on `weaponShift`), `actors/weapon-pose.ts` (pose per family, technique and combo step).
- Effects: `fx/techniques.ts` and `fx/weapon-fx.ts` (combo finisher ring, probe flash, dash-through slash, thrown weapon, spectral copy, ice pillars, weapon flavor, clash sparks, peak attacks, knockout burst).
- Words: `words/word-texture.ts` (canvas, system font stack, light capitals, soft glow), `whisper-layer.ts` (world-space, at most 6 alive, hidden when whispers are off), `headline-layer.ts` (screen-space pass after the main pass, enters from `screenSide`, 3 ghost copies as motion blur, holds 1.2 s, breaks into letters on exit).
- Camera: `camera/director.ts` and `camera/shots.ts` behind `camera-rig.ts`. Shots follow, bossRise, duel, knockout, roundReplay; critical slow motion 0.35 for 0.5 s (once per 8 s), clash 0.3 for 0.45 s (once per 2 s); 3 s between shot changes, damping rate at most 0.9/s. `renderer.timeScale` exposes the slow-motion factor.
- Sound: `audio/weapon-sounds.ts`, per family swing and impact, technique accents, peak attacks, clash ring, weapon-shift glissando, headline whoosh. Whispers are silent.
- Performance: `pacing.ts` (`performanceFor`, `FramePacer`), `setPerformance` toggles bloom and the pixel-ratio cap, `resize()` re-reads `devicePixelRatio`.

## Apps

- Both apps: `frame-loop.ts` (rAF while visible, 30 fps when unfocused, a 33 ms timer while hidden that advances sims without drawing, battery feature detection, pixel-ratio watch). The shown local sim advances by `dt × renderer.timeScale`; server duels and hidden sims use real time.
- `round-show.ts`: replay tag (click or Esc skips) and the summary card; the card waits while the view is hidden or a duel is shown.
- `weapon-pick.ts`: four buttons with `aria-pressed` before every duel (ghost, request, accepting an invite); the last pick is remembered. The duel HUD names both weapons. A knockout plays `knockoutReplay()` before the result card.
- Extension: setting `kiroBoss.whispers` (default on) reaches the webview in `InitState.whispers` and the `whispers` message. Host presence sends `{ windowId, folder }` with the basename only (at most 64 chars, no separators); the folder never goes to the arena (`folder` stays a forbidden wire key).
- Showcase: "Words" toggle in the model panel (stored in localStorage), `?whispers=0`, `?weapon=<family>`, `?replay=1`.

## Second screen

What the editor API offers (`engines.vscode ^1.100.0`):
- Webview panels can live in floating editor windows: drag the tab out or run `workbench.action.moveEditorToNewWindow`. Side views cannot move to another window, so only the full arena tab can.
- `panel.reveal(undefined, false)` keeps the panel in its current group and window; a column argument would pull it back. `openFullTab()` now reveals without a column.
- `kiroBoss.openArenaWindow` opens the tab, then runs the move command when `getCommands(true)` lists it, else shows a drag hint.
- `registerWebviewPanelSerializer('kiroBoss.fullArena')` plus the `onWebviewPanel:kiroBoss.fullArena` activation event restore the tab after a restart through the same wiring.
- The webview protocol is the same in every window: same host, same `cspSource`, same `ready` → `init` handshake. A reloaded webview sends `ready` again and gets `init`; the score totals treat a lower report as a reset, so Code is not counted twice.

### Unverified in a real Kiro IDE

These were checked against the editor API only, not in a running Kiro IDE:
- That Kiro exposes floating editor windows and the `workbench.action.moveEditorToNewWindow` command id (the command falls back to a drag hint).
- Whether moving the tab reloads the webview (the tab's world then restarts empty) and whether `retainContextWhenHidden` survives the move.
- WebGL, rAF throttling and focus and visibility events inside a floating window, and `devicePixelRatio` changes when the window crosses monitors.
- `navigator.getBattery` inside the webview (feature-detected; without it quality follows the view type only).
- Restoring the floating window with the serializer after a restart.
- `vscode.window.state.focused` with floating windows (not relied on).

## Determinism and Code

- Field code adds no RNG draws; `engine.test.ts` Code totals are unchanged. Words, colors, weapons and replays only emit fx or fill new fields.
- The duel crescent mirror reproduces the old rules; the existing duel tests pass unchanged. Same seed, weapons and inputs give the same snapshots on the server and the client.
