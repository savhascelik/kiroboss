# Tasks: phase B

Two steps share one worktree: the server step (contract, server, specs, deploy notes) and the client step (site pages, extension link and pairing UI), then one review pass and integration onto `main`.

## Server step
- [x] 1. Leaderboard restart check (it survived a clean restart; see design "Starting point") and persistence hardening: fsync, broken-file recovery, pre-migration copy, periodic backups.
- [x] 2. Protocol: v2 auth, visibility, pairing, scoped boards, new error reasons with the 1.0.0 mapping, wider forbidden-key list (folder, command and similar).
- [x] 3. Protocol: handle rules (reserved, look-alike, profanity), spectator channel types and guards, public API types and guards.
- [x] 4. Server: replay guard, handle registry with delegates and change cooldown, ban list file, report endpoint.
- [x] 5. Server: pairing codes and the pair flow (begin, grant, claim, list, revoke).
- [x] 6. Server: seasons (Preseason archive, Season 1, today), profiles (bosses, duel record), visibility.
- [x] 7. Server: spectator channel (read-only, caps), aggregated 2 Hz streams for lobby, players and duels.
- [x] 8. Server: public HTTP API, site CSP with the wss endpoint, Origin check on upgrades.
- [x] 9. Tests: read-only and capped spectator channel, aggregation independent of viewer count, hidden excluded everywhere, nonce replay, handle rules, pairing (valid, expired, revoked, wrong key), season split, restart persistence, no leak fields on any message.
- [x] 10. Docker recipe with the data volume; specs and the arena-server README with deploy notes.

## Client step
- [ ] 11. Site: "Online now" list, spectator field from seed and pulses, duel spectating from frames.
- [ ] 12. Site: leaderboard tabs (all-time, this season, today, Preseason archive), profile view, report action.
- [ ] 13. Site: pairing form (claim, then v2 auth), visibility switch; Open VSX link from one shared constant (footer, demo call-to-action, below the leaderboard).
- [ ] 14. Extension: v2 auth, `account` state, visibility switch, pairing panel (code, linked browsers, revoke), `bosses` and `test` on the wire.
- [ ] 15. Headless visual check: online list, spectator view, duel spectating, leaderboard tabs.

## Integration
- [ ] 16. One review pass, rebase onto `main`, `pnpm verify`, builds, `docker build`, VSIX, fast-forward.
