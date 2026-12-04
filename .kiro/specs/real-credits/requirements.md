# Real credits, live Code and a calmer Crew

## 1. Small fixes

- R1.1 At most 3 Crew spirits (`CREW_VISIBLE`) show at once. Further Crew sessions get no spirit: their events still count and act through the lead hero, and a small quiet "+N Crew" ground note beside the lead hero shows how many there are. When a visible Crew spirit leaves, the next event of a held session gives it a spirit.
- R1.2 Any non-main local session (window, CLI, Crew) with no event for 3 minutes leaves quietly and stops counting as active. The check runs on event time (`at` of each arriving event) and on simulated world time, never on a wall clock inside the engine, so the same stream always gives the same world. Its next event brings it back. Presence heroes of other windows and online spirits follow their own join and leave inputs.
- R1.3 Spirits keep apart: idle spirits hold a golden-angle slot on loose rings around the lead hero, and a hero without a target keeps 2.1 units from the others. A fighting hero keeps the old 1.3 radius, so melee approaches and combat are unchanged.
- R1.4 The public Open VSX listing `https://open-vsx.org/extension/savhascelik/kiro-boss` appears in the showcase (a quiet footer line, a closable demo call-to-action card, a line right after the leaderboard) and in the README.
