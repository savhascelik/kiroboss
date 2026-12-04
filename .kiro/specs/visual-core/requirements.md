# Requirements: playable visual core (phase 1)

## Scope

`packages/protocol`, `packages/game-engine`, `packages/renderer` and a browser showcase (`apps/showcase`) driven by a simulated Kiro stream. No hook, extension or network code in this phase.

## Requirements

1. **World.** WHEN the showcase opens THEN it shows an endless autumn pumpkin field without fences or edges that fades into fog, seen by a follow camera from slightly behind and above the hero.
2. **Field.** The field is filled with half-buried ripe and dormant pumpkins scattered organically. Nothing connects pumpkins with lines.
3. **Hero.** The Kiro hero is a sharp, simple white spirit with a floating frost blade. It dashes in bursts, leaves a light trail and afterimages, and strikes with frost energy. No rings or halos around its head.
4. **Other sessions.** WHEN a new session id appears THEN it joins as its own hero: a second IDE window, a CLI session, or a Crew subagent (workflow brief). Crew heroes leave after their Stop.
5. **Events grow foes.** WHEN a `PostToolUse` event arrives THEN foes grow out of the soil with an animation, by tool category (write, read, shell, web, mcp, workflow, other).
6. **Boss.** A giant pumpkin boss rises on every 15th tool event and on a failing test. It slams the ground and staggers heroes.
7. **Tests.** WHEN a test passes THEN the hero's next strikes are critical hits.
8. **Strike style by model.** The model id selects the strike: heavy models a frost nova, balanced ones a crescent blade, light ones twin quick cuts, anything else an ice lance.
9. **Harvest and Code.** WHEN a foe is cut down THEN Code orbs fly into the hero and the Code counter rises as they land. Written lines and commits add Code, so non-git projects still earn it.
10. **Efficiency.** The engine reports Code per 100 Kiro credits, computed only from event data.
11. **Pause.** WHEN every running session has stopped THEN the show eases into slow motion and rests: heroes settle, open orbs land, the camera drifts back. The next prompt resumes it.
12. **Player.** The player can click a foe to mark it (the hero goes for it first), plant practice seeds on the soil, and cast a frost nova from the dock. Player actions never add Code.
13. **Interface.** Only Kiro credits and Code are prominent, plus one quiet status line and a small dock. No emoji, no crowded bars, no loud gradients.
14. **Determinism.** The same seed and input sequence produce the same world. Cosmetic variation comes from hashes of entity ids.
15. **CSP.** The showcase runs under the webview policy shape (no eval, no inline script, no remote origins). No external image, model or font files.
