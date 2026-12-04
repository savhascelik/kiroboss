# Phase 2 outline (not started)

1. `hook-core`: recorder, installer/remover for `~/.kiro/hooks/kiro-boss.json`, stream tail and pruning, all tested against a temp home.
2. `extension`: webview view under the strict CSP, one-click consent card, validated messaging, status bar and badge, `kiro-boss-1.0.0.vsix` through vsce staging.
3. `arena-server` and client: opt-in leaderboard (Code per 100 credits), shared online field and 1v1 duels on boss.flownie.com.

## Open questions

- Credit source: the hook payload carries no credit usage. Where the real per-prompt credit number comes from is not decided yet.
- Model source: the hook payload carries no model id. How the extension learns the active model is not decided yet.
- Commit and line counts: the recorder can count lines in a write tool's input and detect a successful `git commit` without storing either. Whether this stays within the 250 ms budget needs a measurement.
