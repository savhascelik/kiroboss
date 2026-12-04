# Tasks: phase A

The work ran as one contract step, three parallel tracks in their own git worktrees (sim, render, apps), then integration with one review pass.

## Contract
- [x] 1. `protocol`: weapons, techniques, words, session colors and folder labels.
- [x] 2. `protocol`: duel weapons, rock-paper-scissors, clash, peak attacks, ghost weapon, wire messages and guards.
- [x] 3. Protocol tests: weapons, spirits, words, duel wire.
- [x] 4. Engine type contract (new fx, world fields, `Hero.folder`, `windowJoin.folder`, `DuelSimOptions.weapons`, replay player types).
- [x] 5. Renderer API (`setWhispers`, `setPerformance`, `timeScale`) and the frame pacer with tests.

## Track: sim
- [x] 6. Session colors and folder labels, whispers, rate-limited headlines, weapon shift.
- [x] 7. Round track, summary and round replay from recorded inputs and checkpoints.
- [x] 8. Duel weapons, matchups, clash, peak attacks.
- [x] 9. Duel projection words and knockout replay.
- [x] 10. Arena server weapon choice and shared determinism test.

## Track: render
- [x] 11. Spirit looks for local sessions and folder labels.
- [x] 12. Weapon meshes, poses, peak state and transformation.
- [x] 13. Techniques and duel effects.
- [x] 14. Whisper and headline layers, screen side.
- [x] 15. Camera director and slow motion.
- [x] 16. Weapon sounds.
- [x] 17. Performance profile and runtime toggles.

## Track: apps
- [x] 18. Extension setting `kiroBoss.whispers`, new messages and guards, window folders in presence.
- [x] 19. Second-screen tab: reveal in place, "Open Arena in New Window", panel serializer.
- [x] 20. Frame loops with fps throttle, battery and pixel-ratio watch in both apps.
- [x] 21. Round replay and summary card in both apps.
- [x] 22. Duel weapon pick and knockout replay in both apps.
- [x] 23. Whisper toggle wiring.

## Integration
- [x] 24. Merge the tracks, wire end to end, `pnpm verify`, showcase and arena-server builds.
- [x] 25. Headless visual check of weapons, words and the duel; the summary card now waits while a duel is shown.
- [x] 26. Specs and READMEs.
