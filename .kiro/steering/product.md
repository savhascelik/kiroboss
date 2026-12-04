---
inclusion: always
---

# Product: Kiro Boss

Kiro Boss is a Kiro IDE extension (v1.5.0, publisher `savhascelik`, name `kiro-boss`) that plays a calm, noble action show in a side panel while Kiro works on a prompt, and pauses gracefully when Kiro stops.

## Spirit

- An endless autumn pumpkin field fading into fog. No fences, no edges, no artificial green lines between pumpkins. A follow camera watches from slightly behind and above.
- The Kiro hero is sharp, simple and fast: dash bursts, a light trail, frost-energy strikes. No spinning rings or halos.
- Other Kiro windows, CLI sessions and Crew subagents join as separate characters.
- Every hook event grows something out of the soil: monster pumpkins, a sudden giant pumpkin boss, and rare surprise monsters.
- The model in use selects the hero's strike style and effect.

## Interface rules (zero clutter)

- Only two numbers are prominent: Kiro credits (power) and harvested Code.
- No crowded top bars, no emoji, no loud gradients. Text uses one quiet typeface and a small type scale.
- The player can act directly in the scene (click to mark a target) and with a few toys in the bottom dock.

## Metric

- Code is earned by harvesting what Kiro's real work spawns.
- Efficiency = Code per 100 Kiro credits. Non-git projects still produce Code units from file writes.
- The leaderboard ranks efficiency computed only from real hook data. Player interaction never inflates it.

## Isolation

- Own files only: `~/.kiro/hooks/kiro-boss.json`, `~/.kiro/kiro-boss/recorder.mjs`, `~/.kiro/kiro-boss/stream/<session>.jsonl`.
- Never mention, read or depend on any other extension, project or third-party game or brand in code, UI, docs or commits.
