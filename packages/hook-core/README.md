# @kiro-boss/hook-core
Node-only code that connects Kiro's hooks to the game. No `vscode` import. Every function takes the home directory, so tests run against a temp home.

## Recorder (`dist/recorder.mjs`, copied to `~/.kiro/kiro-boss/recorder.mjs`)
- One bundled ESM file (`pnpm --filter @kiro-boss/hook-core build`) that imports only `node:` modules.
- Prints nothing to stdout or stderr and always exits 0. Reads STDIN with a 3 s timeout. Stays under 250 ms per event (Node startup plus a few ms).
- Appends one JSON line to `~/.kiro/kiro-boss/stream/<safe session id>.jsonl`. Keeps only metadata: `sessionId`, `cwd`, `toolName`, the `filePath` basename, a `test` outcome, a `shell` outcome, `brief`, and `lines` for write tools in non-git folders. `tool_input` and `tool_response` are never stored.
- Shell tools (recorder revision 2) add `shell: 'pass' | 'fail'` from the reported exit code only; the command text and its output are never stored.
- Prompts are redacted (keys, tokens, passwords, e-mail addresses, long hex and base64 runs) and cut to 200 characters. If redaction fails, the prompt is dropped (`prompt: null, promptRedactionFailed: true`).
- Home is resolved with `fs.realpathSync.native`, so Windows short paths never reach file watchers.

## Code contribution
- Non-git folder: write tools report `lines` counted from the tool input. Only the number is kept.
- Git repository: at `Stop` the recorder starts a detached worker (`recorder.mjs --git-worker <session> <cwd>`) and exits. The worker runs git with `GIT_OPTIONAL_LOCKS=0`, a 10 s budget and 5 s per call, holds a per-repo lock, never stages and never writes the index. It keeps `{ head, dirty }` per repo in `~/.kiro/kiro-boss/git/` and appends a `GitContribution` line with the line delta (committed + tracked changes + untracked text files, capped at 4000) and new commits (capped at 20). The first run only saves a baseline, so old history never counts.

## Host-side API
- `installHook`, `removeHook`, `hookStatus`, `checkNode`, `buildHookFile`: the hook file `~/.kiro/hooks/kiro-boss.json` (v1, `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Stop`, `timeout: 15`, never `PreToolUse`). Install checks Node >= 20 first and writes nothing when it fails. Remove deletes exactly the hook file and the recorder copy; the data folder stays.
- `readFrom`, `StreamTail`, `pruneStream`: byte-offset tail of the stream folder (watcher plus poll), and pruning of this folder only (older than 7 days, at most 200 files).
- `WindowRegistry`: `~/.kiro/kiro-boss/windows/<window>.json` written on start and every 10 s; other windows are seen at once through a folder watcher, and stale (35 s) or dead-process entries drop out.
- `classifyOrigin`: whether an event's `cwd` belongs to this window, another registered window, or neither (a CLI session).
