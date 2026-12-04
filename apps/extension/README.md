# @kiro-boss/extension (phase 2)

The only package that imports `vscode`.

- `WebviewViewProvider` in an Activity Bar container, `retainContextWhenHidden: true`, strict CSP (one nonce module script, no eval, no WASM, no remote origins).
- One setup card in a trusted window lists every path the install writes; the button press is the consent. Nothing is written before it.
- Streams hook events from `@kiro-boss/hook-core` into the webview over `postMessage`, validated by type guards on both sides.
- Network clients (leaderboard, online field, duels) live here in the extension host, never in the webview.
- Packaging: stage a shipping manifest (`name: kiro-boss`, `publisher: savhascelik`, `version: 1.0.0`) and shipped files into `dist/vsix-stage/`, then call `createVSIX` from `@vscode/vsce` 3.9.x with that folder as `cwd`.
