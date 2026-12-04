---
inclusion: always
---

# Tech rules

## Stack

- pnpm 10 workspace, TypeScript (strict, ESM), Node >= 20.19.
- Rendering: Three.js with procedural geometry and procedural canvas textures. No image, model or font files from third parties.
- Showcase: Vite. Tests: Vitest.
- Internal packages export TypeScript source (`main: src/index.ts`); apps bundle them.

## Layer rules

- `packages/protocol` has no dependencies. It defines stream events, type guards and classification (tool category, session role, strike style).
- `packages/game-engine` depends only on `protocol`. Pure, deterministic simulation: seeded RNG, fixed 60 Hz step, no DOM, no time source of its own. The same event stream always produces the same world.
- `packages/renderer` depends on `game-engine` types and `three`. It only reads world snapshots and draws them. It owns no game rules. Purely cosmetic randomness is derived from entity ids by hashing.
- `packages/hook-core`: recorder, git worker, hook installer and remover, stream tail, window registry. Node only, no `vscode` import.
- `apps/extension`: the only place that imports `vscode`. Network and WebSocket clients live in the extension host, never in the webview.
- `apps/arena-server`: online field, duels and leaderboard for boss.flownie.com; serves the built showcase.

## Hook contract (non-negotiable)

- Triggers: `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Stop`. Never `PreToolUse` for effects.
- The recorder prints nothing, always exits 0, reads STDIN with a 3 s timeout, stays under 250 ms, appends one JSON line, never stores `tool_input` or `tool_response`, and redacts prompts.

## Webview CSP

```text
default-src 'none'; img-src <cspSource> data: blob:; media-src <cspSource> data: blob:; font-src <cspSource>; style-src <cspSource> 'unsafe-inline'; script-src 'nonce-<nonce>' <cspSource>; connect-src <cspSource>
```

No `unsafe-eval`, no WASM, no remote origins. The showcase uses the same policy with `'self'` so the art is proven under it.

## Code rules

- Every source file stays under 250 lines (`pnpm check:lines`). Split before adding.
- Validate every message that crosses host and webview with a type guard on both sides.
- Windows: resolve watched paths with `fs.realpathSync.native`; write UTF-8 without BOM.
- Sound is synthesized with the Web Audio API.
