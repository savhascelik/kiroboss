# Requirements: phase A (watching pleasure)

Phase A makes the show worth watching on a second screen and in duels. It changes no Code value: player and visual variety never add Code, and the same event stream still produces the same world.

## 1. Second-screen arena
- 1.1 The "Kiro Boss: Open Full Arena Tab" editor tab can live in its own window on another monitor.
- 1.2 "Kiro Boss: Open Arena in New Window" opens the tab and moves it into a new window where the editor offers that command; otherwise it explains how to drag the tab out.
- 1.3 Opening the tab again reveals it where it is; it is never pulled back into the main window.
- 1.4 A tab restored after a restart gets the same wiring as a new one.
- 1.5 Behavior that could not be checked in a real Kiro IDE is documented (design.md, "Unverified").

## 2. Camera director
- 2.1 Wide follow shot by default.
- 2.2 A rising boss: slow pull-back that frames the lead hero and the boss while it lives.
- 2.3 A local critical hit: brief slow motion, at most once per 8 s.
- 2.4 Duel: both spirits in frame, distance grows with theirs and clamps.
- 2.5 Clash: brief slow motion, at most once per 2 s. Knockout: slow-motion replay with a low orbit.
- 2.6 At least 3 s between shot changes; slow damping.

## 3. Round replay and summary
- 3.1 On Stop, a 6-8 s replay of the round's best moment, rebuilt from the deterministic input sequence (no video capture).
- 3.2 Then a quiet summary card: Code this round, efficiency (Code per 100 credits), best combo.
- 3.3 Skippable by click or Esc; the card closes on click, after 8 s, or when Kiro runs again. It waits while the view is hidden or a duel is shown.
- 3.4 Building or playing a replay never changes the live world or its stats.

## 4. Per-session spirit colors and labels
- 4.1 Every local session other than the main window (other windows, CLI, Crew) gets a stable color from its session id, taken from the online palette, never pearl.
- 4.2 A plain label under the spirit shows the workspace folder basename. It is local only and never sent to the arena.
- 4.3 Online peers keep their chosen colors.

## 5. Weapons and techniques
- 5.1 The model picks the weapon family on the field: heavy frost hammer, balanced crescent blade, light twin daggers, auto and unknown frost lance.
- 5.2 The tool category picks the technique: write three-hit combo with finisher, read quick probe, shell dash-through cut, web thrown weapon that returns, mcp spectral second weapon, workflow ice pillars, other a basic strike.
- 5.3 A passing test puts the weapon in its peak state for 4 strikes (larger, brighter, trail).
- 5.4 A model change plays a short weapon transformation.
- 5.5 Each weapon has its own procedural mesh and synthesized sound.

## 6. Words on screen (English)
- 6.1 Whisper level, on by default, switchable (`kiroBoss.whispers`, showcase "Words" toggle and `?whispers=0`): a small thin word next to the spawned pumpkin for every tool event: write, read, shell, web, mcp, workflow, test.
- 6.2 Headline level for important moments: BOSS, CRITICAL, COMMIT, FAILED, HARVEST, and in duels CLASH, FROZEN, K.O. It slides in from the side of the screen the event is on, with slight motion blur, and breaks apart on exit.
- 6.3 At most one headline every 4 s.
- 6.4 Canvas text with system fonts only, frost blue or amber, soft glow; no font files.

## 7. Duel spectacle
- 7.1 Before every duel each player picks one of the four weapons; on the field the model keeps choosing.
- 7.2 Reach beats speed, speed beats area, area beats reach; the crescent is neutral.
- 7.3 Two strikes landing at the same moment clash: weapons lock, brief slow motion, spark burst, CLASH, both pushed back, no damage.
- 7.4 The harvest charge releases a weapon-specific peak attack.
- 7.5 The rules live in `packages/protocol`, so the server and the clients run the identical match. The Duel Champion Ghost picks its weapon from the duel seed.
- 7.6 Arena wire messages and guards carry the weapon choice; older clients without it get the crescent.

## 8. Performance
- 8.1 An unfocused or hidden view drops to 30 fps (hidden: sims keep running, nothing is drawn).
- 8.2 The side panel renders without bloom.
- 8.3 On battery power, where the battery API exists, bloom goes off and the pixel ratio drops to 1.
- 8.4 Moving the view to a screen with other scaling re-reads the pixel ratio.
