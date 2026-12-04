# Design: phase 2 (hook, online arena, extension)

This file records the decisions taken for the four points phase 2 left open (duel rules, the git contribution inside the 250 ms hook budget, online-field authority, the Duel Champion Ghost), the further decisions the tracks depended on, and the shared contract every track built against. The contract code lives in `packages/protocol`, with exported signatures in the owning packages. Everything below describes the shipped 1.0.0 code.

## Architecture

```text
Kiro hooks ─> recorder.mjs ─> ~/.kiro/kiro-boss/stream/*.jsonl
                                   │ (byte-offset tail, windows/*.json registry)
                                   v
              extension host ── tag origin/scored/model/credits ──> webview (engine + renderer)
                    │  WebSocket (host only, off until Sign-In)
                    v
              arena server (boss.flownie.com/ws): rooms, room boss, duels, leaderboard
```

- `packages/protocol`: stream events, credits, spirit colors, duel rules, arena wire types and guards. No dependencies.
- `packages/hook-core`: recorder bundle, installer and remover, stream tail and prune, window registry, origin classification. Node only. Every function takes `home`.
- `packages/game-engine`: the field simulation, peer input, the demo stream and the duel simulation (`DuelSim`). Pure and deterministic.
- `packages/renderer`: draws a `World`; spirit looks, labels, hero picking and duel effects. No game rules.
- `apps/arena-server`: the WebSocket server that also serves the built showcase.
- `apps/extension`: the only package that imports `vscode`; the only place a WebSocket client runs.

## Decision 1: duel rules

- **Arena.** A duel runs in its own simulation (`DuelSim`, fixed 60 Hz) on an unbounded patch of the pumpkin field. Spirits start at (-5, 0) and (5, 0). A soft radius of 12 pushes spirits back toward the centre; nothing marks the edge, the fog hides it.
- **Round length.** A 3 s countdown (inputs ignored), then one round of 60 s. One round per duel, so no between-round state travels.
- **HP and strikes.** 100 HP each. A blade strike lands within reach 1.8, deals 6, has a 0.7 s cooldown and staggers the target for 0.3 s. Aiming at a point more than 4 units away triggers a dash (1.2 s cooldown).
- **Harvest powers attacks.** Duel pumpkins ripen at seeded spots within radius 9: one every 3 s, at most 5 alive. Cutting one takes one strike and adds +1 charge (max 3). A `frost` input spends all charge `c >= 1` as a frost lance: it hits when the opponent is within 7, deals `10 x c` and freezes for `0.5 x c` s. Out of range, the charge is spent and the lance misses. Harvest is the only way to deal heavy damage.
- **Win condition.** Knockout (HP 0) ends the duel at once. At time-out the higher HP wins, then the higher harvest count; otherwise a draw (`winner: null`). Forfeit or disconnect gives the win to the other side.
- **Control.** `aim {x, z}`: within 1.5 of the opponent means chase and strike; on a ripe pumpkin means harvest it; otherwise walk there. `frost` releases the charge. After 1.5 s without input the shared auto brain takes over: harvest the nearest ripe pumpkin while charge < 2 and it is nearer than the opponent, otherwise close in and strike; release frost at charge >= 2 in range.
- **Economy.** Duels never add Code and never touch the leaderboard. The result shows for 4 s and is not stored.
- All constants are `DUEL_RULES` in `packages/protocol`; server and clients share them.

## Decision 2: git contribution inside the 250 ms hook budget

- The `Stop` recorder only does file-system work in the hook process. It walks up from `cwd` looking for `.git` (a few `statSync` calls). When it finds one, it spawns a detached background worker (`spawn(process.execPath, [recorder, '--git-worker', sessionId, cwd], { detached: true, stdio: 'ignore', windowsHide: true }).unref()`), appends the normal `Stop` line and exits 0. The hook costs Node startup plus a few ms.
- The worker sets its own 10 s budget and a 5 s timeout per git call, runs git with `GIT_OPTIONAL_LOCKS=0` (never takes the index lock), holds a per-repo lock file (`open(..., 'wx')`, skip when present), never stages, never writes the index, never stores content.
- State per repo: `~/.kiro/kiro-boss/git/<sha1(toplevel)>.json` = `{ head, dirty }`.
  1. `git rev-parse --show-toplevel`, `git rev-parse HEAD` (empty repo: `head: null`).
  2. `dirtyNow` = insertions + deletions of `git diff HEAD --shortstat` (against the empty tree in a repo without commits), plus the line count of untracked, not ignored text files (`git ls-files --others --exclude-standard`, a bounded number of files, stopped at the worker deadline). The worker counts newlines in memory and skips binary files; no content is kept or written.
  3. No prior state: save the baseline, emit nothing. Old history can never be farmed.
  4. `prev.head` is an ancestor of HEAD and differs: `commits = git rev-list --count prev..HEAD`, `committedLines` from `git diff --shortstat prev HEAD`.
  5. `lines = max(0, committedLines + dirtyNow - prev.dirty)`, capped at 4000; `commits` capped at 20.
  6. Save the state and append `{ v:1, at, trigger:'GitContribution', sessionId, lines, commits }` to the session's stream file.
- A worker killed with the hook's process tree leaves the state untouched; the next Stop computes the cumulative delta. Contributions can be late, never lost or counted twice.
- **One line source per project type.** In a git repo `PostToolUse` carries no `lines`; line Code comes only from `GitContribution` (lines x 0.5, capped at 400 per contribution, plus 40 per commit). In a non-git folder, write events carry `lines` counted from the tool input (content never stored) and the per-event line bonus applies. Both keep the base Code per tool unit. The recorder never emits `commit`; that field stays for the demo.

## Decision 3: online field authority

- **Each client is authoritative for its own world.** Its hook events, foes, Code, credits and pause state never leave the machine, except cumulative score totals. Positions are not sent; every client keeps its own coordinate frame.
- A client sends presence and activity only: `field.state { working, style }` on change and `field.pulse { category }` (at most 2/s) per scored local tool event. Receivers show each remote member as a locally simulated spirit (`peerId`, color, `@handle` label) that follows the local lead hero and helps cut local foes. A pulse grows one zero-value practice pumpkin next to that spirit (at most 3 per spirit).
- Remote spirits never change Code: a foe's value is fixed by the local event that spawned it; who cuts it only changes where the orbs fly.
- **The server is authoritative for** room membership and colors (max 8 per room, unique colors per room), the room boss's HP, duels (it runs `DuelSim`) and the leaderboard.
- **Room boss.** With at least 2 members and 20 pulses since the last boss, the server announces `room.boss { bossId, hp = 30 x members (max 240) }`. Clients spawn it as a zero-value boss. Local damage collects in `world.roomHits` and is sent as `field.hit { bossId, damage }` every 500 ms; the server caps each hit at 40 and each member at 60 per second and broadcasts `room.bossHp`. At 0 HP or after 90 s it broadcasts `room.bossDown`; every client plays the harvest with 0 Code.
- The local pause still applies: when this window's Kiro stops, the local world rests, remote spirits included.

## Decision 4: the Duel Champion Ghost

- A bot that runs the same brain as an idle player, with a deterministic champion style seeded from the duel seed (a harvest-versus-chase bias). It decides every 0.25 s, moves at 0.92x speed, has a +0.1 s strike cooldown and releases frost only at full charge (3) with the opponent within 6. An active player who harvests and times frost wins most duels; an idle player's auto spirit wins about half.
- Label "Duel Champion Ghost", handle `duel-champion-ghost`, color `violet`, always side 1.
- Offline or with the network off, the client runs `DuelSim` locally with the ghost on side 1: zero wait, zero network.
- Online, `duel.bot` makes the server start a ghost duel at once with the same `DuelSim`. Room members see the player as `inDuel`; nobody can invite them meanwhile.

## Further decisions

- **Model-weighted estimated credits.** `credits = CREDIT_COST[trigger] x modelWeight(model)`: `UserPromptSubmit` 1.0, `PostToolUse` 0.2, everything else 0. Tiers by id pattern: heavy `/(opus|ultra|large|\bpro\b)/` 2.2, balanced `/(sonnet|medium|standard)/` 1.0, light `/(haiku|mini|flash|small|lite|nano)/` 0.4, `auto` 1.0, unknown 1.0. Default budget 100 (`kiroBoss.creditBudget`). Hooks carry no billing data; the UI says these are estimates.
- **Active model.** The host reads `kiroAgent.modelSelection`, falling back to `kiroAgent.agentModelSelection`, live through `onDidChangeConfiguration`; CLI sessions use `chat.defaultModel` from `~/.kiro/settings/cli.json`. Demo mode and the showcase keep a manual picker.
- **Origin tagging.** The host tags each stream event before the webview sees it: `cwd` inside this window's folders is `origin:'self'`, scored; inside another registered window's folders is `origin:'other'`, unscored; neither is a CLI session, scored only in the eldest live window. With no folder open, everything not claimed by another registered window is self. The rule lives in `classifyOrigin` (`packages/hook-core`), and the host only applies it.
- **Identity.** Ed25519. The extension keeps a PKCS8 PEM in secret storage; the showcase keeps a non-extractable WebCrypto key in IndexedDB. The first claim binds a handle to a key; a different key later gets `handle-taken`. Network is off by default; Sign-In is one inline handle field, a color swatch and a button.
- **Score totals.** Cumulative since install and shared by every window in `~/.kiro/kiro-boss/score.json`: each window adds only its own delta with a locked read-modify-write. Only the eldest live window holds the arena link and submits; the other windows show the account as signed in elsewhere. Totals are submitted at most every 10 s as `score.submit { points, credits }`. The server accepts only non-decreasing totals, at most +20000 points and +2000 credits per submit, efficiency at most 50000, and ranks a handle from 10 credits. Player clicks and toys never add Code.

## Shared contract

### Stream (`packages/protocol/src/events.ts`)
- `TRIGGERS` stays the four hook triggers. `STREAM_TRIGGERS` adds `GitContribution`; `KiroEvent.trigger` is a `StreamTrigger`.
- New optional fields: `commits` (integer >= 0), `origin` (`'self' | 'other'`, host only), `scored` (default true).
- `modelTier`, `TOOL_CATEGORIES`, `STRIKE_STYLES`; `sessionRoleFor` returns `window` for `origin:'other'`.

### Credits and spirits
- `credits.ts`: `DEFAULT_CREDIT_BUDGET`, `MODEL_WEIGHTS`, `CREDIT_COST`, `modelWeight`, `estimateCredits` (4 decimals), `efficiencyOf`.
- `spirits.ts`: `SPIRIT_COLORS` (pearl is always the local player), `ONLINE_COLORS` (choosable), `SPIRIT_PALETTE`, `isOnlineColor`, `cssHex`.

### Arena wire (`packages/protocol/src/online/`)
- `messages.ts`: `ARENA_URL` (`wss://boss.flownie.com/ws`), `ROOM_CAPACITY` 8, `MAX_WIRE_BYTES` 2048, `MIN_RANKED_CREDITS` 10, id and handle patterns, `authPayload(nonce, handle)` = `kiro-boss-auth:v1:<nonce>:<handle>`, and the `ClientMessage` / `ServerMessage` unions.
- Client messages: `auth`, `room.join`, `room.leave`, `field.state`, `field.pulse`, `field.hit`, `duel.request`, `duel.answer`, `duel.bot`, `duel.input`, `duel.forfeit`, `score.submit`, `board.get`, `ping`.
- Server messages: `hello`, `welcome`, `error`, `room.state`, `room.member`, `room.left`, `field.state`, `field.pulse`, `room.boss`, `room.bossHp`, `room.bossDown`, `duel.sent`, `duel.invite`, `duel.declined`, `duel.start`, `duel.state`, `duel.end`, `board`, `score.ok`, `pong`.
- Guards (`isClientMessage`, `isServerMessage`, `parseClientMessage`): exact key allow-list per message, no key from `FORBIDDEN_WIRE_KEYS` at any depth (code, prompt, path, file, cwd, content, diff, text and similar), every id and handle matches its pattern, enums and numeric ranges checked, raw frames above 2048 characters rejected.
- `duel.ts`: `DUEL_RULES`, duel input, snapshot and result types with guards, ghost handle, name and color.

### Engine (`packages/game-engine`)
- `Hero` gains `spirit`, `label`, `peerId`; `Foe` gains `roomBossId`, `pulsePeer`; `World` gains `roomHits`, `model`; `FxEvent` gains `clash`, `charge`, `contribution`.
- `GameEngine.peer(input: PeerInput)` and `setModel(model)`, both queued to the next tick. `applyPeer`, `drainRoomHits`, `heroByPeer`.
- `DemoStream` and `DEMO_MODELS` move into the engine with an injected clock (`now`, default 0) and an optional manual model.
- `DuelSim` (real): `input`, `forfeit`, `tick`, `runFor`, `snapshot` (rounded, drains effects), `result`, `tickCount`. `createGhostDuel`, `createRemoteDuel`, `DuelSession`, `DuelHud`, `OnlineAdapter`, `OnlineNotice`.

### Renderer
- `spiritLook(color)`, `BossRenderer.pickHero(clientX, clientY)`, `SoundCue` and `SoundBoard.cue(kind)`.

### Hook core
- `bossPaths(home)`: `<home>/.kiro/hooks/kiro-boss.json` and `<home>/.kiro/kiro-boss/{recorder.mjs,stream,windows,git,score.json}`; `toForwardSlashes`, `safeSessionFile`.
- Installer: `hookCommand`, `buildHookFile` (v1 format, the four triggers, `timeout: 15`, never `PreToolUse`), `installTargets`, `checkNode`, `installHook`, `removeHook`, `hookStatus`.
- Stream: `readFrom`, `StreamTail`, `pruneStream`. Windows: `WindowEntry`, `WindowRegistry`, `WINDOW_HEARTBEAT_MS` 10 s, `WINDOW_STALE_MS` 35 s. Origin: `classifyOrigin`.
- Recorder bundle: `packages/hook-core/dist/recorder.mjs`, built by `scripts/build-recorder.mjs`.

### Extension messages (`apps/extension/src/shared/messages.ts`)
- `HostMessage`: `init`, `events` (at most 200, tagged), `model`, `budget`, `setup`, `windows`, `online`, `arena` (a guarded `ServerMessage`), `sound`.
- `WebviewMessage`: `ready`, `install`, `remove`, `update`, `signIn`, `signOut`, `arenaSend` (never `auth` or `score.submit`; those are host-only), `stats`, `setMuted`, `setDemo`, `openFullTab`.
- `isHostMessage` and `isWebviewMessage` use exact key allow-lists; both sides drop anything else.

## Security notes
- No code, prompt or file path goes over the network; both sides reject such keys anywhere in a message.
- The webview runs under the strict zero-remote CSP in `.kiro/steering/tech.md`; the WebSocket lives in the extension host.
- The server validates every frame, rate-limits per socket, per member and per IP, and authenticates handles with Ed25519 signatures over a server nonce.

## Credit table

| Trigger | Base cost | Heavy (2.2x) | Balanced or Auto (1.0x) | Light (0.4x) |
| --- | --- | --- | --- | --- |
| `UserPromptSubmit` | 1.0 | 2.2 | 1.0 | 0.4 |
| `PostToolUse` | 0.2 | 0.44 | 0.2 | 0.08 |
| `SessionStart`, `Stop`, `GitContribution` | 0 | 0 | 0 | 0 |

These are model-weighted estimates. The HUD tooltip, the `kiroBoss.creditBudget` setting description and both READMEs say so.

## Packaging

- `pnpm package` runs `pnpm build` and then `apps/extension/scripts/package-vsix.mjs`.
- The script stages only shipped files into `apps/extension/dist/vsix-stage/`: `dist/extension.cjs`, `dist/webview.js`, `dist/webview.css`, `dist/recorder.mjs`, `media/` (`icon.png`, its source `icon.svg`, the monochrome `activity-bar.svg`), the extension `README.md`, the root `LICENSE` and `THIRD_PARTY_NOTICES.md`.
- It writes a shipping manifest (`name: kiro-boss`, `publisher: savhascelik`, `version: 1.0.0`, repository, homepage `https://boss.flownie.com`, bugs, icon, gallery banner) without `private`, `type`, `scripts`, `dependencies` or `devDependencies`. It fails when the stage holds `node_modules` or any `workspace:` text, then calls `createVSIX` with the stage as `cwd`. Output: `<repo root>/kiro-boss-1.0.0.vsix` (gitignored).
- `pnpm icons` (`scripts/make-icon.mjs`) draws the icon from one list of primitives and writes both `icon.svg` and the 128x128 `icon.png` (4x4 supersampling, PNG encoded with `node:zlib`).
