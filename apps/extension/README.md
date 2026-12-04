# Kiro Boss

A calm action show for Kiro IDE. While Kiro works on a prompt, every hook event grows something out of an endless autumn pumpkin field and the Kiro hero cuts it down. When Kiro stops, the field comes to rest.

## Getting started

1. Open the **Kiro Boss** view in the Activity Bar.
2. In a trusted window the setup card lists the two files the hook install writes: `~/.kiro/hooks/kiro-boss.json` and `~/.kiro/kiro-boss/recorder.mjs`. Press **Install** to give consent; nothing is written before that. Node.js 20 or newer must be on the `PATH`.
3. Work with Kiro as usual. Prompts, tool calls and test runs spawn pumpkins, bosses and the odd surprise monster.

Until the hook is installed, demo mode plays a simulated stream with a manual model picker.

This version updates the recorder once (revision 2, adding the shell pass or fail outcome). The setup card offers the update; nothing is written before you accept it.

## Commands

| Command | What it does |
| --- | --- |
| Kiro Boss: Open Full Arena Tab | Opens the arena in a full-size editor tab, or reveals it where it is |
| Kiro Boss: Open Arena in New Window | Moves the arena tab into its own window for a second screen; where the editor has no such command, drag the tab out |
| Kiro Boss: Install Hook | Shows the setup card with the paths to install |
| Kiro Boss: Remove Hook | Deletes the hook file and the recorder copy; the data folder `~/.kiro/kiro-boss/` stays |
| Kiro Boss: Toggle Sound | Mutes or unmutes the synthesized sound (muted at first) |
| Kiro Boss: Sign Out | Leaves the online arena and turns the network off |

## In the arena

- Other open Kiro windows, CLI sessions and Crew subagents join as their own characters, each in a stable color of its own with its workspace folder name under the spirit. Folder names stay on your machine.
- The hero's weapon follows the active Kiro model: Opus a frost hammer, Sonnet a crescent blade, Haiku and Lite twin daggers, Auto and unknown models a frost lance. Switching models plays a short transformation. The tool category picks the technique (write combo, read probe, shell dash cut, web throw, mcp spectral weapon, workflow ice pillars); a passing test makes the weapon glow for a few strikes.
- A small word (write, read, shell, web, mcp, workflow, test) is carved into the soil at the foot of each new pumpkin. It is on by default; turn it off with `kiroBoss.whispers`. Big moments get one large word of 3D letters that rises out of the field behind the action, at most one every 4 seconds: BOSS, CRITICAL, COMMIT, FAILED, HARVEST, PERFECT, CLASH, FROZEN, K.O.
- During a strike the hero grows arms that hold the weapon; hits pause for a few frames and only strong ones shake the camera.
- When Kiro stops, a short replay of the round's best moment plays, then a quiet card with this round's Code, efficiency, best combo, grade (S to C) and perfect dodges. The grade stays on your machine. Click or Esc skips.
- A hidden or unfocused view drops to 30 fps; the side panel draws without bloom; on battery power bloom is off where the webview reports it.
- Click a pumpkin to mark it, plant practice seeds, or press Space for a frost nova. Toys never add Code.
- Monsters wind up visible attacks on the ground. **Right click** dodges (away from a monster under the cursor, else toward the point); **Shift** dodges at the last pointer position. A dodge in the last moment is a perfect dodge: PERFECT, brief slow motion and a frost counter. Duels use the same dodge against a winding-up strike.
- Some hits steal part of the Code flying to the hero. Harvesting the thief returns exactly what it took, and every thief drops its Code back when Kiro stops. Your total never goes down and the leaderboard is unaffected.
- While Kiro works without events, the field stays restless: pumpkins wake on their own and rare scarecrows, crows and brutes appear. They hold no Code; they give essence, a dim frost mote that speeds up the nova. Essence is never shown as a number and is not on the leaderboard.
- A failing test or shell command raises gravestones and a scarecrow climbs out; a passing one crumbles them. For shell commands the recorder keeps only pass or fail, never the command or output. Web and mcp tools grow seed-spitting pumpkins. Every four minutes of work bring half a minute of midnight.
- Code comes only from harvesting what Kiro's real work spawns. Write tools earn line Code at once from the lines they change. In a git repository that live count is trued up to the real diff when Kiro stops, so nothing counts twice and the total matches git; commits add their Code then too. Only numbers are kept, never content.
- Efficiency is Code per 100 Kiro credits, using the real credits of each turn when they are known.

## Kiro credits

The credits readout shows what is left of your monthly allowance (`kiroBoss.monthlyCredits`, 1000 by default, resetting on `kiroBoss.creditResetDay`) and how much you used since the reset. Past the allowance it says plainly how far over you are.

The numbers come from the local Kiro session records on this machine, which hold the real credits of every finished turn. Other machines and the web are not included. Kiro Boss only reads the credit numbers and the session's model id from those records, never prompts or replies, and never writes, logs or sends them. The record format is not documented and may change.

While a turn runs, its credits show as a model-weighted estimate (labeled "incl. estimate") until the real value is recorded and replaces it. Without local records the readout falls back to estimates, labeled "estimated": a prompt costs 1.0 and a tool call 0.2, scaled by the model (Opus ~2.2x, Sonnet and Auto 1.0x, Haiku and Lite 0.4x, unknown models 1.0x). The session's recorded model also picks the hero's weapon when it is known.

## Online (opt-in)

The network is off by default. Open the online panel, type a handle, pick a spirit color and press **Sign In**. Your Ed25519 key stays in the editor's secret storage.

- **Shared online field:** up to 8 developers per room. You are the pearl white spirit; the others appear in their chosen colors with an `@handle` label and help cut pumpkins and the room boss.
- **1v1 spirit duel:** click another player's spirit or the Duel button in the member list. Pick your weapon before each duel: reach beats speed, speed beats area, area beats reach. Strikes that land together clash and push both spirits back; pumpkin harvest charges a weapon-specific peak attack. **Duel the Ghost** starts a duel against the Duel Champion Ghost at once, with or without the network.
- **Leaderboard:** worldwide ranking by Code per 100 credits.

Only your handle, public key, spirit color, working state, strike style, duel weapon, tool categories, room boss damage, duel inputs and cumulative Code and credit totals go to `wss://boss.flownie.com/ws`. Code, prompts, file names, paths and tool input or output never leave your machine.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `kiroBoss.monthlyCredits` | `1000` | Monthly Kiro credit allowance |
| `kiroBoss.creditResetDay` | `1` | Day of the month the credits reset |
| `kiroBoss.whispers` | `true` | Show a small word next to each new pumpkin |
| `kiroBoss.arenaUrl` | `wss://boss.flownie.com/ws` | Online arena address, used only after Sign-In |

## Independent community extension

Kiro Boss is an independent community extension. It is not an official Kiro product and is not affiliated with or endorsed by the Kiro team.
