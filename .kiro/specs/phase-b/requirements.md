# Requirements: phase B (online for visitors and players)

Phase B opens boss.flownie.com to visitors: who is online, what they are doing, live duels and the leaderboard, without ever sending code, prompts, file paths, folder names or command text over the network. The demo field still opens first.

## 1. Visibility
- 1.1 A signed-in player is public by default.
- 1.2 The player can switch to hidden ("appear offline") in the extension and on the site; the choice persists per handle.
- 1.3 Hidden players never appear in the online list, spectating, profiles or public boards. Their duels cannot be watched. Their own board entry still shows to themselves.

## 2. Online now (site)
- 2.1 A quiet list: @handle, spirit color, state (working, resting, in duel) and season rank. No emoji, no clutter.
- 2.2 The list updates live over the spectator channel.

## 3. Spectate a player
- 3.1 Clicking a listed player shows their spirit (color, @handle) on a field the viewer's browser builds deterministically from their seed and relayed activity categories only (write, read, shell, web, mcp, workflow, other, plus a test pass or fail).
- 3.2 Relayed activity reaches viewers with a delay; public timestamps are coarse.

## 4. Live duel spectating
- 4.1 Spectators receive the snapshots the players get, read-only, and see the identical match and result.

## 5. Leaderboard, seasons and profiles
- 5.1 Tabs: all-time, this season, today (UTC). The pre-Phase-B board is archived as "Preseason"; Season 1 ranks fresh.
- 5.2 A public profile per handle: efficiency and rank (all-time, season), bosses cut, duel record (player duels).
- 5.3 Board, profile and online list exclude hidden and banned handles.

## 6. Identity pairing
- 6.1 The extension shows a one-time short code; entering it on the site lets the browser key act for the same @handle.
- 6.2 The extension key signs the delegation (Ed25519); the code expires after 5 minutes and works once; the delegation expires after 7 days and can be revoked from the extension.
- 6.3 A paired browser may play, duel and switch visibility, but never submits scores (scores come from real hook data only).

## 7. Open VSX
- 7.1 The site shows `https://open-vsx.org/extension/savhascelik/kiro-boss` in the footer, on the demo call-to-action card for actions that need the extension, and below the leaderboard, from one shared constant.

## 8. Security gates
- 8.1 A separate read-only spectator channel: anonymous viewers may only subscribe and unsubscribe; anything else closes the socket. Per-IP and total socket caps, a frame size cap and a subscription cap per socket.
- 8.2 Each watched stream is broadcast at most twice a second as one aggregated packet, so server work does not grow with the viewer count.
- 8.3 Signed messages carry a nonce and a timestamp; reused nonces and stale timestamps are rejected. Existing guards, rate limits and score plausibility checks stay.
- 8.4 Handles: reserved and impersonation-prone names (admin, kiro, staff, official, look-alikes) blocked, a small profanity filter, a handle change cooldown, a report endpoint and a server-side ban list file.
- 8.5 The served site has a strict CSP (no inline script, no eval, only self and the wss endpoint); WebSocket upgrades check the Origin.
- 8.6 Leaderboard data persists in atomic JSON files with periodic backups on a mounted volume.
- 8.7 No code, prompt, path, folder or command field is accepted on any wire message, in either direction.

## 9. Delivery
- 9.1 A Docker recipe with a data volume and short deploy notes (env vars, volume, healthz, CSP, ban list). The user deploys; nothing is pushed or deployed from here.
