# Design: real credits, live Code and a calmer Crew

## 1. Crew cap, idle leave, spacing

Engine only (`crew.ts`, `sessions.ts`): a visible-Crew cap with held sessions acting through the lead hero, idle expiry on event `at` and on simulated time, and golden-angle idle slots. The renderer draws the "+N Crew" ground note (`crew-count.ts`).

## 2. Real credits

Data flow:

```text
~/.kiro/sessions/**  --SessionUsageReader (hook-core, read-only)-->  CreditFeed (host)
CreditFeed --CreditUsage event--> webview world      (replaces the turn's estimate)
CreditFeed --addCredits-------->  Scoring/score.json (final credits, once)
CreditFeed --credits message--->  HUD                (CreditView: used, allowance, source)
```

- `SessionUsageReader` (`packages/hook-core/src/usage/`): rescans the sessions root every 30 s and skips files last written before the reset date. `has(id)` finds one session on demand. Each poll reads at most 16 MB, so a long backlog never blocks the host. Lines are split on bytes, only lines with the marker are decoded, and lines over 256 KB are skipped. A complete usage line at the end of the file is taken at once. CLI files are read whole (32 MB at most) when their size or mtime changes, and new `metering_usage` turns are emitted. It returns `{ session, at, credits }` and model ids only.
- `CreditLedger` (host, pure): turns per session open on `UserPromptSubmit` and collect the tagged estimates. With a local record the estimate stays open. A usage is matched to the latest turn that started before it (2 s skew), and that turn's estimate becomes `replaces`. With no record, or 10 min without a real value, the estimate becomes final. If a real value arrives later, it takes the final estimate back. `settled` is real plus final estimates.
- `CreditFeed` (host, pure): polls on the 2 s controller tick. It turns settlements into `CreditUsage` events `{ credits: real, replaces: estimate }` and hands score totals only increases of `settled`, so a lower real value never subtracts from a total already submitted. It also builds the `CreditView`.
- Protocol: the `CreditUsage` stream trigger plus an optional `replaces` field. The host makes these events itself and drops any found in stream files. Engine: `creditsUsed += credits - replaces` (never below 0). There is no hero, spawn or seen mark, so rng draws and the field stay unchanged. The round card's credits are never below 0.
- Scoring: world reports add Code only. Credits reach `score.json` through `Scoring.addCredits` from the feed, real when known.
- Model: `tagEvent` uses `event.model`, then the session record's model, then the settings model.
- HUD: shows `N left` or `N over`, plus `used of allowance` with "this month", "incl. estimate" or "estimated". The gauge empties past the allowance. The demo field shows its own simulated estimate.
- Settings: `kiroBoss.monthlyCredits` and `kiroBoss.creditResetDay` replace `kiroBoss.creditBudget`. Days past a short month's end use its last day.

## 3. Live line Code

```text
write PostToolUse (git) --recorder--> { lines, provisional: true }  --engine--> line Code now, session bucket += lines, Code
Stop --recorder--> detached git worker --> GitContribution { lines, commits[, baseline] }
GitContribution --engine--> diff = gitLineCode(lines) - bucket.code; bucket cleared
```

- Recorder (`lines.ts`, `payload.ts`): in a git repo `lineDeltaFromToolInput` counts a replace (`oldStr`/`newStr` and snake_case or `Text` variants) as removed plus added lines after common ends, else a whole-file `text`/`content` line count, capped at 2000. Non-git folders keep `linesFromToolInput`. Revision 3.
- Git worker: appends a GitContribution on every completed run, also an empty one (a zero diff still trues the live count down). Its first run in a repository saves the baseline and appends `{ lines: 0, commits: 0, baseline: true }`. A run that loses the lock or the time budget appends nothing; its lines roll into the next run's diff.
- Protocol: optional booleans `provisional` (write) and `baseline` (GitContribution).
- Engine (`live-lines.ts`, `world.lineLedger`): a scored provisional write earns `min(80, round(lines x 0.5))` at once, but one bucket never earns past the per-contribution cap (400), and it is noted in the session's bucket. A GitContribution of that session replaces the bucket with the truth: a positive difference is awarded as orbs (with commit Code), a negative one becomes `debt`, paid from the next line Code (live or git). `stats.code` only rises, so the host's score deltas stay safe. `linesWritten` moves by `git - live`.
- Invariant: line Code credited = sum of git line Code + open buckets + debt, so after the debt is paid the total equals git-only Code. It holds across sessions sharing one repository and across lost worker runs, since every git delta and every bucket is counted exactly once. Unscored events never touch the ledger. Pure and deterministic: no clock, no rng.
