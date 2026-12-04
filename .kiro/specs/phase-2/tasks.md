# Tasks: phase 2

The work ran as the workflow in `.kiro/workflows/phase-2.workflow.json`: one contracts step, four parallel tracks in their own git worktrees, then integration, packaging, one review pass and the merge.

## Contracts
- [x] 1. Dependencies (`esbuild`, `ws`, `@types/*`, `@vscode/vsce` 3.9.2) and per-package build and typecheck config.
- [x] 2. `protocol`: `GitContribution`, `origin` and `scored`, model tiers, credits, spirit colors, duel rules, arena wire messages and guards. Tests.
- [x] 3. `game-engine`: new world fields, `peer` and `setModel` inputs, `DemoStream` moved into the engine, the full `DuelSim`. Tests.
- [x] 4. Stubs for the renderer, hook-core and the extension messages, with the extension message guard test.

## Track: hook-core
- [x] 5. Recorder: STDIN with timeout, safe payload, prompt redaction, non-git line count, append to the stream file.
- [x] 6. Git worker for `Stop`: detached, lock-free, baseline first, capped contributions.
- [x] 7. Installer and remover, hook status, stream tail and prune, window registry, origin classification.
- [x] 8. Tests against a temp home with a mocked `os.homedir()`: silent exit 0 on bad input, no stored tool text, timing, git worker, end-to-end hook command.

## Track: game
- [x] 9. Peers (window presence, remote spirits, pulses, room boss), unscored events, git contribution award, live model style.
- [x] 10. Ghost and remote duel sessions, the online adapter. Tests.
- [x] 11. Renderer: spirit looks, `@handle` labels, hero picking, clash, charge and contribution effects, sound cues.
- [x] 12. Showcase: model picker with credit weights, Ghost duel, simulated peers, online panel with WebCrypto identity and leaderboard.

## Track: arena-server
- [x] 13. HTTP static server with CSP, WebSocket gateway, Ed25519 auth, rate limits, JSON store.
- [x] 14. Rooms (cap 8, unique colors, room boss), duels (request, accept, expiry, Ghost), leaderboard.
- [x] 15. Integration tests with real WebSocket clients: room cap, duels, bot duel, room boss, wire safety, rate limits, leaderboard, static files.
- [x] 16. Server bundle and Docker image.

## Track: extension
- [x] 17. Manifest, Activity Bar view, full arena tab, commands and settings; esbuild host and webview bundles with the recorder copy.
- [x] 18. Host: setup consent, stream bridge with origin tagging, live model source, estimated credits, score totals, arena link, identity, status bar and badge.
- [x] 19. Webview: HUD, dock, setup card, online panel, duel HUD, demo mode.
- [x] 20. Tests: message guards, CSP string, tagging, CLI model, totals, message flow.

## Integration and packaging
- [x] 21. Rebase and fast-forward the four tracks; origin tagging delegated to `classifyOrigin`; arena end-to-end test from the host link to the webview adapter.
- [x] 22. Procedural store icon (`scripts/make-icon.mjs`, `icon.svg` + `icon.png`) and the monochrome Activity Bar icon.
- [x] 23. VSIX staging script and `pnpm package`.
- [x] 24. Specs, workflow definition, READMEs with the community note, third-party notices.
