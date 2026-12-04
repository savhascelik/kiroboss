# Design: combat quality

The engine owns every rule and stays pure: seeded RNG, fixed 60 Hz step, plain-data state (round checkpoints are `structuredClone`d). The renderer only reads world snapshots and `world.fx`. No new host/webview message type: dodges are local engine commands, and online duel dodges travel inside the existing guarded `arenaSend` and `arena` messages.

## Stage 1: renderer quality

### World headlines (`packages/renderer/src/words`)
- `glyph-mask.ts` rasterizes one character (system font stack, weight 700, 160 px) into an alpha mask; `contour.ts` traces it with marching squares, simplifies with Ramer-Douglas-Peucker and groups outers and holes; `letter-geometry.ts` extrudes (depth 0.32, bevel 0.05/0.035, 2 segments), scaled to cap height 1 and cached per character.
- `letter-materials.ts`: frost is ice (physical, color 0xcfe8ff, roughness 0.18, clearcoat 1); amber is carved flesh (standard, 0xe0822e, roughness 0.75). Both fogged, depth tested and written.
- `HEADLINE_WORLD = { behind: 9, side: 2.6, height: 2.4, letterGap: 0.12 }`: the anchor is the event point plus `behind` along the camera's ground forward and `side` along its right, letters facing the camera horizontally.
- `HEADLINE_TIMING = { rise: 0.45, hold: 1.2, crumble: 0.7 }`, 0.05 s stagger between letters.

### Engraved whispers
A flat plane at y 0.025, 0.9 units from the foe toward the camera, 0.45 units tall, `depthTest` on, `depthWrite` off, polygon offset -1/-1, fogged. It carves in by scaling x 0.6 to 1, then fades. `MAX_ALIVE` 6.

### Body, arms and weapon
- `bodyMotion(family, p, hitAt)`: anticipation twist to -A (hammer 0.55, crescent 0.7, daggers 0.35, lance 0.4), strike to +1.15A over 0.22, settle by p = 1. Arms ramp in over the first 0.12 and melt over [0.85, 1].
- `SpiritArms`: two Bezier tubes (8 x 6) from shoulders at (±0.2, 0.68, 0.08) to the weapon grips, in the hero's own pearl material.
- `weaponMaterial`: pearl with a fresnel rim, a band moving grip to tip at 2.2/s and a frost core.

### Hit feel
| Constant | Value |
| --- | --- |
| Hit-stop frames | crit, finisher or hammer 4; daggers 2; else 3; remote heroes 0 |
| Hit-stop scale | 0.04, never extended past 4 frames from now |
| Foe jolt | offset peak 0.35 x strength, squash y 0.78 / xz 1.12, back within 0.35 s |
| `STRONG_SHAKE` | 0.2 (weaker shakes are dropped; crit shake 0.3) |
| `GLOW_COUNT_SCALE` / `GLOW_ALPHA` / `MAX_FLASHES` | 0.55 / 0.75 / 3 |

## Stage 2: field combat

### Attacks (`combat-tuning.ts`, `attacks/`)
Attacks are state on the foe (`foe.attack`); the renderer draws telegraphs from the snapshot. Wind-ups and `every` are seconds; `every` is picked by `hashUnit(look, attacks)`.

| Foe | Kind | Shape | Wind-up | Every | Trigger | Effect |
| --- | --- | --- | --- | --- | --- | --- |
| sprout | bite | circle r 1.3, 0.7 ahead | 0.45 | 3.5-5.5 | 2.0 | stagger 0.35 |
| brute | charge | line 5.5, hw 0.9 | 0.75 | 5-7 | 7 | knock 8, stagger 0.5, combo break |
| spitter | volley | 3 points r 0.9 around the hero | 0.7 | 4-6 | 9 | daze 0.5, steal 0.15 |
| scarecrow | scythe | cone r 2.8, ha 1.0 | 0.8 | 4-5.5 | 3.4 | daze 0.7, steal 0.2 |
| crow | swoop | line 4, hw 0.6 | 0.4 | 3-4 | 6 | stagger 0.25 |
| boss | slam | circle r `BOSS_SLAM_RADIUS` | 1.1 | `BOSS_SLAM_EVERY` | 14 | slam knock, daze 1.2, steal 0.35 |
| boss | sweep | cone r 5.5, ha 0.9 | 1.0 | `BOSS_SLAM_EVERY` | 14 | daze 1.0, steal 0.3 |
| boss | roll | line 10, hw 1.4 | 1.2 | `BOSS_SLAM_EVERY` | 14 | knock 9, daze 0.9, steal 0.3 |

The boss cycles slam, sweep, slam, roll from `look % 4`; every boss attack breaks the combo. `FEED = { full: 40, dazeBonus: 0.5 }`: a fed foe dazes up to 1.5x. With no hero in range a foe retries after 0.5 s. Heroes that are leaving, presence heroes and dodging heroes are not hit.

New monster stats (`FOES`): spitter hp 2, value 14, radius 0.6; scarecrow hp 6, value 0, radius 0.7; crow hp 1, value 0, radius 0.35, speed 3.2; grave hp 1, value 0, speed 0, rise 1.4 s.

### Theft invariant
Code a hero "holds" is Code orbs in flight to it. `stealFrom` takes `floor(share x Σ in-flight value)` from those orbs into `foe.stolen`; `pendingCode` is unchanged, so `stats.code + pendingCode` is unchanged. Harvesting the thief spreads `value + stolen` over its orbs. `endCombat` (at Stop, before `finishRound`) cancels every attack and releases all stolen Code as orbs to the lead hero, as does a room boss going down without a lead hero. At every tick `combat.stolen - combat.recovered === Σ foe.stolen`. `stats.code` only grows in `stepOrbs`, so the server's non-decreasing score rule holds.

### Dodges and engagement
| `DODGE` | Value |
| --- | --- |
| speed, seconds, cooldown | 18, 0.2, 0.7 |
| perfectWindow | 0.18 s of wind-up left |
| aiLead, aiPerfectShare, aiPerfectAt | 0.28, 0.2, 0.08 |
| threat margin | 0.4 |
| counter | freeze 1.5 s, damage 2 |

`AI_DODGE_CHANCE`: slam, sweep, roll 1; scythe 0.85; charge 0.8; volley 0.7; bite, swoop 0.5. Decisions use `hashUnit` of foe look, attack count and hero id. `ENGAGE = { bigHp: 5, disengageSeconds: 0.7, orbitGap: 2.0, orbitSpeed: 4.2, reenterAngle: 1.1, telegraphGap: 0.6 }`; combos are 2-3 strikes. The perfect slow motion is factor 0.3 for 0.6 s, at most every 2 s, for local heroes only.

### Separate decisions from `world.rng`
New combat decisions draw nothing from `world.rng`; they use `hashUnit(a, b)`, a pure integer mix. Event spawns, positions and Code therefore stay exactly where they were before this work.

### Duel wind-up and dodge (`packages/protocol/src/online/duel-moves.ts`)
| `DUEL_MOVES` | Value |
| --- | --- |
| windupTicks | 15 (clash window opens after it) |
| dodgeSeconds, dodgeSpeed, dodgeCooldown | 0.2, 17, 1.0 |
| perfectWindowTicks | 8 |
| perfectStagger, counterDamage, counterFreeze | 0.5 s, 8, 0.35 s |
| spacing, sidestepSpeed, sidestepFlipSeconds | reach x 1.4, 2.6, 1.3 s |
| brainDodgeSlack | 0.8 |

Clashes are checked first; a pending strike landing on a dodging spirit misses and emits `dodge {perfect}`. `DuelInput` adds `dodge {x, z}`, `DUEL_ACTIONS` adds `windup` and `dodge`, `DuelFx` adds `dodge {by, perfect}`, all with exact-key guards.

Older-client note: clients built before this change reject `duel.state` snapshots that carry the `windup` or `dodge` action or the `dodge` fx. Server and clients must be updated together.

## Stage 3: living field

### Field RNG
Event-less life draws only from `world.field.rng = { seed: (seed ^ 0x2f6b1a3d) | 0 }`. Field monsters have `source: 'field'`, value 0 and essence > 0. `stepField` runs only while `world.running && sdt > 0`; `UserPromptSubmit` and `PostToolUse` reset calm.

| Constant | Value |
| --- | --- |
| `RESTLESS` | every 4-7 s, maxAwake 6, strongAfter 14 s, strongerAfter 26 s, headroom 8 |
| `MIDNIGHT` | every 240 s of work, 30 s long, 2-3 climber graves, climbDelay 3 s, fogEase 0.5/s |
| `SURPRISE` | every 50-90 s: scarecrow, crow flock or brute |
| `ESSENCE` | sprout 2, brute 5, spitter 3, scarecrow 8, crow 1, wisp 2 |
| `ESSENCE_USE` | 0.25 s nova cooldown per point, one empowered strike per 12 lifetime points |
| `GRAVES` | cluster 3, spread 2.2, minGap 0.9, 8-13 units from the lead hero, max 9, crumble stagger 0.12 s |
| `CROW_CALL` | every 9 s, own < 2, total ≤ 4, flock 2 |

`test` or `shell` fail raises a cluster whose first grave is a climber; pass crumbles all. Graves are excluded from targeting, hits, damage and the nova. Web spawns one spitter and mcp two (value 14, equal to the wisp).

### Round grade (`show/grade.ts`)
Points: `min(4, perfectDodges)` + (`codeStolen > 0 ? 2 x recovered / stolen : 2`) + `max(0, 2 - 0.25 x hitsTaken)` + `min(1, essence / 30)`. S ≥ 7, A ≥ 5, B ≥ 3, else C. `RoundSummary` carries `grade`, `perfectDodges`, `hitsTaken`, `codeRecovered`, `essence`. The webview `stats` message stays `{ code, credits }`; no wire message has a grade field.

### Renderer
- `geometry/graveyard.ts`: three arched headstone variants with vertex-color cracks, grime and lichen, and a soil mound. `geometry/scarecrow.ts`: pole, crossbar, stitched sack head, hat, ragged coat, scythe. `geometry/crow.ts`: low-poly body and two wings. The spitter is a pumpkin with a mouth tube that swells during the volley wind-up.
- `actors/monster-base.ts` gives non-pumpkin monsters the shadow, mark ring, fed glow, hit tint and jolt; `grave-view.ts` cracks up out of the soil and crumbles, `scarecrow-view.ts` climbs out, `crow-view.ts` flaps. `ActorSync` picks the view by kind.
- `fx/field-fx.ts`: `crumble` (soil and stone dust), `essence` (small dim frost motes into the hero, no number), `midnight` (dim mist).
- `world/midnight-look.ts` `midnightLook(amount)` (smoothstep): fog density 0.034 to 0.05, light scale 1 to 0.6 toward cool blue, embers 0.7 to 0.25. The renderer reads `world.field?.midnight ?? 0`, so duels stay at dusk.

## Recorder revision
`KiroEvent.shell?: 'pass' | 'fail'` comes from the exit code of a shell tool's response; the command and output are never stored. `RECORDER_REVISION = 2`; the one-time update offer is keyed `${version}+r${revision}`, and the byte comparison in `hookStatus` reports an installed revision-1 recorder as outdated.
