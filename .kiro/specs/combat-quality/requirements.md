# Requirements: combat quality

Combat quality turns the show from a parade into a fight in three stages: a quality pass on words, weapons and hit feel; moving combat with telegraphed attacks and dodges; and a living field with event-less monsters, graves and midnight. It keeps every earlier rule: Code comes only from real hook events, `stats.code` never goes down, and the same event stream still produces the same world.

## Stage 1: quality pass

### 1. World-space headlines
- 1.1 Headlines (BOSS, CRITICAL, COMMIT, FAILED, HARVEST, PERFECT, CLASH, FROZEN, K.O.) are extruded 3D letters standing in the field behind the action, not a screen overlay.
- 1.2 Letters are lit, fade into the fog and are hidden by anything passing in front of them (depth tested).
- 1.3 Letters rise out of the soil, hold, then sink and crumble while shedding soil and shards. One headline at a time; the engine keeps one per 4 s.
- 1.4 Frost-tone words are ice; amber-tone words are carved pumpkin flesh.

### 2. Engraved whispers
- 2.1 Whisper words (write, read, shell, web, mcp, workflow, test) are carved flat into the soil at the foot of the new pumpkin, readable upright from the camera.
- 2.2 They carve in, then fade. They do not float. At most 6 alive; the `kiroBoss.whispers` toggle still applies.

### 3. Weapon in hand and hit feel
- 3.1 The body drives every strike: anticipation twist, strike, follow-through.
- 3.2 Two arms grow out of the spirit during a strike, grip the weapon and melt back afterwards. Nothing floats above the head.
- 3.3 The weapon is pearl with a frost core and a rim light flowing from grip to tip; its trail starts at the blade edge.
- 3.4 Hits pause the scene for 2-4 frames (local heroes only), jolt and squash the foe, and only strong hits shake the camera. Fewer, quieter glows.

## Stage 2: moving combat

### 4. Telegraphed monster attacks
- 4.1 Monsters wind up visible attacks on the ground (circle, cone, line, volley points) before they hit. The fill shows the time left.
- 4.2 A hit staggers or dazes the hero, knocks it back and may break the combo. Daze shows as a body wobble, dim rim and narrowed eyes, with no ring or halo.
- 4.3 Attacks only start and resolve while Kiro works. On Stop, every attack is cancelled.

### 5. Recoverable Code theft
- 5.1 Some hits steal a share of the Code orbs flying to the hero. The thief glows in the Code color and grows with what it holds.
- 5.2 Harvesting the thief returns exactly the stolen Code with its own value. At Stop, every thief drops its Code back to the lead hero.
- 5.3 `stats.code` never decreases, theft never changes the final Code of a stream, and the leaderboard is unaffected.
- 5.4 Heroes go for thieves first.

### 6. Dodges
- 6.1 The auto hero reads telegraphs and dodges most heavy attacks, orbits big foes, strikes in short combos and disengages between them.
- 6.2 The player dodges with a right click (away from a monster under the cursor, else toward the point) or Shift (at the last pointer point). Space stays the frost nova. A dodge has a cooldown.
- 6.3 A dodge with at most 0.18 s of wind-up left is perfect: PERFECT headline, brief slow motion, and a frost counter that freezes and damages the attacker.
- 6.4 Dodges and perfect dodges never add Code.

### 7. Duel movement
- 7.1 Melee duel strikes wind up visibly before they can land or clash.
- 7.2 Both spirits keep spacing and sidestep while their strike cools down.
- 7.3 A dodge during the wind-up makes the strike miss; one begun at most 8 ticks before landing is perfect and staggers and counters the attacker.
- 7.4 The auto brain and the Ghost dodge visible wind-ups. The rules live in `packages/protocol` and run identically on the server and the clients.

## Stage 3: living field

### 8. Restless field and surprises
- 8.1 While Kiro works but no event arrives, sleeping field pumpkins wake on their own: sprouts first, brutes after longer calm, then a grave with a scarecrow.
- 8.2 Rare surprises (a scarecrow, a crow flock, a brute) appear during work.
- 8.3 Field monsters hold no Code. They give essence: a dim frost mote into the hero, never shown as a number, never on the leaderboard. Essence shortens the nova cooldown and adds empowered strikes.
- 8.4 Field life never runs while Kiro is stopped, and the same seed and stream give the same field.

### 9. Graves and scarecrows
- 9.1 A failing test or a failing shell command raises a scattered cluster of graves toward the fog; a scarecrow with a scythe climbs out of the first.
- 9.2 A passing test or shell command crumbles every grave.
- 9.3 Graves are never struck and never hold Code. At most 9 stand at once, never in lines or rings.
- 9.4 Scarecrows call crows that swoop at the hero.
- 9.5 The recorder stores only the pass or fail of a shell command's exit code, never the command or its output.

### 10. Midnight
- 10.1 After every 240 s of work, 30 s of midnight: denser fog, cooler and dimmer light, dim embers, and climber graves.
- 10.2 Midnight eases in and out; duels stay at dusk.

### 11. New monsters
- 11.1 Spitter: a pumpkin with a mouth tube that swells before it spits a seed volley. Web and mcp tools spawn spitters with the wisp's Code value.
- 11.2 Grave, scarecrow and crow are procedural meshes with no image, model or font files. No fences, edges or connecting lines.

### 12. Round grade
- 12.1 The quiet summary card adds Grade (S, A, B, C) and Perfect dodges lines in both apps.
- 12.2 The grade is local only: never sent to the host's stats message, the arena or the leaderboard.
- 12.3 The HUD keeps only credits and Code prominent.

### 13. Recorder update
- 13.1 The recorder revision is 2. An installed revision-1 recorder is reported outdated and the one-time update card is offered again.
