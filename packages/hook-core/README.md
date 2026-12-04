# @kiro-boss/hook-core (phase 2)

Node-only code that connects Kiro's hooks to the game. No `vscode` import.

- `recorder.mjs`: one bundled file copied to `~/.kiro/kiro-boss/recorder.mjs`. Reads STDIN (3 s timeout), redacts the prompt, keeps only safe metadata (`toolName`, `filePath` basename, `test`, `lines`, `commit`, `brief`), appends one line to `~/.kiro/kiro-boss/stream/<session>.jsonl`, prints nothing, always exits 0, stays under 250 ms.
- Installer and remover for `~/.kiro/hooks/kiro-boss.json` (triggers `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Stop`). Takes the home directory as a parameter so tests use a temp home.
- Stream tail: watches the stream folder (resolved with `fs.realpathSync.native`), reads each file from its last byte offset and yields `KiroEvent`s parsed by `@kiro-boss/protocol`.
- Pruning of the own stream folder on activation (older than 7 days, at most 200 files).
