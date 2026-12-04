# Kiro Boss

A calm action show for Kiro IDE. While Kiro works on a prompt, every hook event grows something out of an endless autumn pumpkin field and the Kiro hero cuts it down. When Kiro stops, the field comes to rest.

## Getting started

1. Open the **Kiro Boss** view in the Activity Bar.
2. In a trusted window the setup card lists the two files the hook install writes: `~/.kiro/hooks/kiro-boss.json` and `~/.kiro/kiro-boss/recorder.mjs`. Press **Install** to give consent; nothing is written before that. Node.js 20 or newer must be on the `PATH`.
3. Work with Kiro as usual. Prompts, tool calls and test runs spawn pumpkins, bosses and the odd surprise monster.

Until the hook is installed, demo mode plays a simulated stream with a manual model picker.

## Commands

| Command | What it does |
| --- | --- |
| Kiro Boss: Open Full Arena Tab | Opens the arena in a full-size editor tab |
| Kiro Boss: Install Hook | Shows the setup card with the paths to install |
| Kiro Boss: Remove Hook | Deletes the hook file and the recorder copy; the data folder `~/.kiro/kiro-boss/` stays |
| Kiro Boss: Toggle Sound | Mutes or unmutes the synthesized sound (muted at first) |
| Kiro Boss: Sign Out | Leaves the online arena and turns the network off |

## In the arena

- Other open Kiro windows, CLI sessions and Crew subagents join as their own characters.
- The hero's strike style follows the active Kiro model and changes the moment you switch models.
- Click a pumpkin to mark it, plant practice seeds, or press Space for a frost nova. Toys never add Code.
- Code comes only from harvesting what Kiro's real work spawns. In a git repository, line and commit contributions are added when Kiro stops; elsewhere, write tools count the lines they write. Only numbers are kept, never content.
- Efficiency is Code per 100 Kiro credits.

## Credits are model-weighted estimates

Kiro hooks carry no billing data, so the credits shown here are **model-weighted estimated credits**, not your real bill. A prompt costs 1.0 and a tool call 0.2, scaled by the active model: Opus ~2.2x, Sonnet and Auto 1.0x, Haiku and Lite 0.4x, unknown models 1.0x. The session budget is 100 by default; change it with the `kiroBoss.creditBudget` setting.

## Online (opt-in)

The network is off by default. Open the online panel, type a handle, pick a spirit color and press **Sign In**. Your Ed25519 key stays in the editor's secret storage.

- **Shared online field:** up to 8 developers per room. You are the pearl white spirit; the others appear in their chosen colors with an `@handle` label and help cut pumpkins and the room boss.
- **1v1 spirit duel:** click another player's spirit or the Duel button in the member list. Blade strikes, and frost lances powered by pumpkin harvest. **Duel the Ghost** starts a duel against the Duel Champion Ghost at once, with or without the network.
- **Leaderboard:** worldwide ranking by Code per 100 credits.

Only your handle, public key, spirit color, working state, strike style, tool categories, room boss damage, duel inputs and cumulative Code and credit totals go to `wss://boss.flownie.com/ws`. Code, prompts, file names, paths and tool input or output never leave your machine.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `kiroBoss.creditBudget` | `100` | Session budget in model-weighted estimated credits |
| `kiroBoss.arenaUrl` | `wss://boss.flownie.com/ws` | Online arena address, used only after Sign-In |

## Independent community extension

Kiro Boss is an independent community extension. It is not an official Kiro product and is not affiliated with or endorsed by the Kiro team.
