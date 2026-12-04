# Real credits, live Code and a calmer Crew

## 1. Small fixes

- R1.1 At most 3 Crew spirits (`CREW_VISIBLE`) show at once. Further Crew sessions get no spirit: their events still count and act through the lead hero, and a small quiet "+N Crew" ground note beside the lead hero shows how many there are. When a visible Crew spirit leaves, the next event of a held session gives it a spirit.
- R1.2 Any non-main local session (window, CLI, Crew) with no event for 3 minutes leaves quietly and stops counting as active. The check runs on event time (`at` of each arriving event) and on simulated world time, never on a wall clock inside the engine, so the same stream always gives the same world. Its next event brings it back. Presence heroes of other windows and online spirits follow their own join and leave inputs.
- R1.3 Spirits keep apart: idle spirits hold a golden-angle slot on loose rings around the lead hero, and a hero without a target keeps 2.1 units from the others. A fighting hero keeps the old 1.3 radius, so melee approaches and combat are unchanged.
- R1.4 The public Open VSX listing `https://open-vsx.org/extension/savhascelik/kiro-boss` appears in the showcase (a quiet footer line, a closable demo call-to-action card, a line right after the leaderboard) and in the README.
- R1.5 The credits gauge never rests at a misleading clamped 0: it shows what is left of the monthly allowance, or plainly how far over it the month is (R2.5).

## 2. Real Kiro credits

- R2.1 A read-only reader in `packages/hook-core` finds Kiro's local session records: `~/.kiro/sessions/<workspace-hash>/sess_<uuid>/messages.jsonl` and `session.json`, and CLI sessions in `~/.kiro/sessions/cli/<uuid>.json`. The `sess_<uuid>` name equals the hook `session_id`.
- R2.2 It tails `messages.jsonl` by byte offset and decodes only lines that contain `"usage_summary"`; of those it keeps only the sum of `payload.promptTurnSummaries[].usage` with unit `credit` and the line's timestamp. Of `session.json` it keeps only `modelId`. Prompts, replies, titles and every other field are never stored, logged or sent. The watched root is resolved with `fs.realpathSync.native`. Tests use a temp home with fixtures that contain prompt text and assert it never leaves the reader.
- R2.3 The extension host attributes real credits per session: during a turn its model-weighted estimate shows live, labeled as an estimate; when the turn's usage arrives, the real value replaces the estimate in the world and in the score. Files missing or unreadable: silent fallback to the estimates, labeled "estimated".
- R2.4 The session's `modelId` picks the strike style when known, before `kiroAgent.modelSelection`.
- R2.5 Settings `kiroBoss.monthlyCredits` (default 1000) and `kiroBoss.creditResetDay` (default 1). Used this month = real usage since the last reset across all local sessions. The HUD shows remaining (or "over") and used this month; tooltip and README say the numbers come from local session records on this machine and leave out other machines and the web. Credits and Code stay the only two prominent numbers.
- R2.6 Efficiency (Code per 100 credits) uses real credits when known. `score.submit` keeps its wire shape.

## 3. Live line-based Code with Stop reconciliation

- R3.1 In git repositories too, each write `PostToolUse` carries an immediate line delta counted by the recorder from the tool input (never stored).
- R3.2 At Stop the git worker's real diff trues the round's live line Code up to the git result, so nothing counts twice and the total equals git-only Code. Non-git behavior is unchanged. The recorder revision is bumped; the hook contract stays.
