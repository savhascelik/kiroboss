# Requirements: phase 2 (hook, online arena, extension, packaging)

Requirements for what Kiro Boss 1.0.0 ships on top of the visual core. Decisions behind them are in `design.md`.

## 1. Hook file and recorder (`packages/hook-core`)

1.1 The installer shall write only `~/.kiro/hooks/kiro-boss.json` and `~/.kiro/kiro-boss/recorder.mjs`.
1.2 The hook file shall use the v1 format with the triggers `SessionStart`, `UserPromptSubmit`, `PostToolUse` and `Stop`, `"timeout": 15` and the command `node "<absolute forward-slash path>/recorder.mjs" <Trigger>`. It shall never use `PreToolUse`.
1.3 When Node.js 20 or newer is not available, the installer shall write nothing and report `node-missing` or `node-too-old`.
1.4 When the hook is removed, the remover shall delete exactly the two installed files and keep `~/.kiro/kiro-boss/`.
1.5 When a hook fires, the recorder shall print nothing to stdout, exit 0 on any input (including empty or broken STDIN and unknown triggers), read STDIN with a 3 s timeout and finish in under 250 ms.
1.6 When a hook fires, the recorder shall append one JSON line to `~/.kiro/kiro-boss/stream/<safe session id>.jsonl` and shall never store `tool_input`, `tool_response` or file content.
1.7 When a prompt is recorded, the recorder shall redact keys, tokens, secrets, e-mail addresses and long hex or base64 runs and cut it to 200 characters. If redaction fails, it shall store `prompt: null`.
1.8 On Windows, the recorder and the stream tail shall resolve paths with `fs.realpathSync.native`.
1.9 When `Stop` fires in a git repository, the recorder shall hand the line and commit count to a detached background worker and exit, so the hook stays within its budget.
1.10 The git worker shall never take the index lock, stage or write the index, shall count only changes since its saved baseline, and shall cap one contribution at 4000 lines and 20 commits.
1.11 When a write tool runs in a folder without git, the recorder shall store the number of lines written, counted from the tool input.
1.12 While the extension runs, each Kiro window shall register `~/.kiro/kiro-boss/windows/<window>.json` and refresh it every 10 s. Entries older than 35 s or from dead processes shall drop out.
1.13 The stream tail shall read by byte offset and prune only its own stream folder (older than 7 days, more than 200 files).

## 2. Extension (`apps/extension`)

2.1 The extension shall show the arena in an Activity Bar view with `retainContextWhenHidden: true` and provide the command "Kiro Boss: Open Full Arena Tab".
2.2 In a trusted window, the setup card shall list every path the install writes. Pressing Install shall be the only consent, and nothing shall be written before it.
2.3 The webview shall run under the strict zero-remote CSP in `.kiro/steering/tech.md`, with one nonce script and no `unsafe-eval`.
2.4 Both the host and the webview shall drop every message that fails its exact-key type guard.
2.5 The host shall read the active model from `kiroAgent.modelSelection` (fallback `kiroAgent.agentModelSelection`) and, when the setting changes, update the hero's strike style at once. CLI sessions shall use `chat.defaultModel` from `~/.kiro/settings/cli.json`.
2.6 The host shall charge model-weighted estimated credits per event (prompt 1.0, tool 0.2; heavy 2.2x, balanced and Auto 1.0x, light 0.4x) against a budget of 100 by default, set by `kiroBoss.creditBudget`. The HUD tooltip shall say these are estimates.
2.7 The host shall score an event only in the window whose folders contain its `cwd`. Events from other windows shall be shown unscored. CLI sessions shall be scored only in the eldest live window.
2.8 Sound shall be synthesized with Web Audio and shall have a mute toggle.
2.9 The network shall be off by default. A single inline Sign-In (handle, color, button) shall turn it on, and Sign-Out shall turn it off. The WebSocket shall run only in the extension host.
2.10 Demo mode shall play a simulated stream with a manual model picker.

## 3. Online arena (`apps/arena-server`)

3.1 The server shall serve the built showcase over HTTP and the arena on `/ws` (`wss://boss.flownie.com/ws` in production) and run in Docker.
3.2 The server shall authenticate a `@handle` with an Ed25519 signature over a server nonce and bind the handle to the first key.
3.3 The server shall reject any frame above 2048 bytes, any frame with an unknown key, and any frame carrying code, prompt, path, file, content or similar keys at any depth, and shall never relay a rejected frame.
3.4 The server shall rate-limit per socket, per member and per IP, and close a socket after three violations in 10 s.
3.5 A room shall hold at most 8 members with unique spirit colors. The local player shall always appear pearl white; others appear in their chosen color with an `@handle` label.
3.6 When a room has at least 2 members and 20 pulses have arrived, the server shall start a shared room boss whose HP only the server changes.
3.7 When a player requests a duel and the other accepts, the server shall run the duel simulation and stream its state to both. A request shall expire after 20 s.
3.8 When a player starts a Ghost duel, it shall begin at once against the Duel Champion Ghost, on the server when online and locally when the network is off.
3.9 The leaderboard shall rank handles by Code per 100 credits from non-decreasing cumulative totals, with per-submit caps, from 10 credits. Player clicks and toys shall never add Code.

## 4. Packaging

4.1 `pnpm package` shall produce `kiro-boss-1.0.0.vsix` at the repository root from a stage that holds only shipped files.
4.2 The VSIX manifest shall carry `name: kiro-boss`, `publisher: savhascelik`, `version: 1.0.0`, repository `https://github.com/savhascelik/kiro-boss.git`, homepage `https://boss.flownie.com` and the 128x128 `media/icon.png`, and no `node_modules` or `workspace:` specifier.
4.3 The Activity Bar icon shall be a separate monochrome SVG. The store icon shall be original procedural art with its SVG source next to it.
4.4 `THIRD_PARTY_NOTICES.md` shall list every bundled package with its full license text.
4.5 Both READMEs shall end with the independent community extension note.
