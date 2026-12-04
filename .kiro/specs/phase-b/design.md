# Design: phase B

The contract lives in `packages/protocol/src/online/` (`account.ts`, `account-guards.ts`, `handle-rules.ts`, `watch.ts`, `public-api.ts`, plus additions to `messages.ts`, `client-guards.ts`, `server-guards.ts`). The server side lives in `apps/arena-server`. Every guard runs `hasForbiddenKey`, every message has an exact key allow-list, and every value is an enum, a pattern or a bounded number, so no free text travels.

## Starting point
- Before Phase B the leaderboard already survived a clean restart: `leaderboard.json` and `handles.json` in `DATA_DIR`, debounced 1 s, written atomically (temp file, rename), flushed on SIGINT/SIGTERM. Gaps: a crash lost up to 1 s, a broken file loaded as an empty board and was then overwritten by the next submit, there were no backups, and a container run without a named volume lost the anonymous `/data` volume on recreate.
- Phase B adds fsync before rename, moves a broken file aside (`<name>.broken-<time>`) and loads the newest backup, keeps a one-time `<name>.pre-migration` copy before a format upgrade, and copies every data file into `DATA_DIR/backup/` every `BACKUP_HOURS` (8 kept).

## Compatibility with 1.0.0 clients
- Existing server messages keep their exact keys; new data travels in new message types, which 1.0.0 guards drop silently.
- `auth` v1 stays valid. Its signature covers the server's per-socket challenge, which is single-use and goes stale `AUTH_CHALLENGE_MS` (60 s) after `hello`.
- New error reasons go only to clients that used v2 auth or a Phase B message; 1.0.0 clients get `LEGACY_REASON` (banned and stale become `auth-failed`, handle-rejected and handle-cooldown become `handle-taken`).
- `board.get` without `scope` answers the 1.0.0 `board` message with the current season.

## Player channel `/ws` additions
Client messages:
- `auth` v2: `{ v: 2, handle, publicKey, signature, color, nonce, ts }`, signature over `authPayloadV2(serverNonce, nonce, ts, handle)` = `kiro-boss-auth:v2:<serverNonce>:<nonce>:<ts>:<handle>`.
- `field.pulse` gains optional `test: 'pass' | 'fail'`; `score.submit` gains optional `bosses` (cumulative local bosses cut, at most +50 per submit); `board.get` gains optional `scope` (`all`, `season`, `today`, `preseason`).
- `visibility.set { visibility: 'public' | 'hidden' }` (owner or delegate).
- `pair.begin {}`, `pair.grant { pairCode, nonce, ts, signature }`, `pair.list {}`, `pair.revoke { id | 'all' }` (owner only).
- `pair.claim { pairCode, publicKey, nonce, ts, signature }` (any socket, no auth needed).

Server messages:
- `account { handle, role: 'owner' | 'delegate', visibility }` after `welcome` and after every visibility change (to all sockets of the handle).
- `pair.code { pairCode, expiresAt }`, `pair.granted { pairCode, expiresAt }`, `pair.ok { handle, expiresAt }`, `pair.linked { delegate }`, `pair.delegates { delegates }` with `DelegateInfo { id, createdAt (hour), expiresAt }`.
- `board.scope { scope, season: SeasonInfo, entries, you }`.
- New error reasons: `banned`, `handle-rejected`, `handle-cooldown`, `replayed`, `stale`, `pair-invalid`, `not-allowed`, `revoked`.

## Replay protection
- Every signed Phase B message carries a client `nonce` (`CLIENT_NONCE_PATTERN`, base64url, 22 to 64 chars) and `ts` (ms). The server rejects `|now - ts| > SIGNED_SKEW_MS` (120 s) as `stale` and a nonce seen inside the window as `replayed`. A nonce is remembered only after its signature verified, and forgotten once its timestamp could no longer pass.

## Pairing
1. The extension (owner key, signed in) sends `pair.begin`; the server answers `pair.code` (8 symbols from `PAIR_CODE_ALPHABET`, shown `XXXX-XXXX`, valid `PAIR_CODE_TTL_MS` = 5 min, one live code per handle). The code is inactive.
2. The extension signs `delegationPayload(handle, pairCode, expiresAt, nonce, ts)` = `kiro-boss-delegate:v1:<handle>:<pairCode>:<expiresAt>:<nonce>:<ts>` with its key and sends `pair.grant`. The server verifies it against the handle's owner key and answers `pair.granted`; only now the extension shows the code.
3. The browser (its own non-extractable WebCrypto key) opens `/ws`, signs `pairClaimPayload(pairCode, publicKey, nonce, ts)` = `kiro-boss-pair:v1:<pairCode>:<publicKey>:<nonce>:<ts>` and sends `pair.claim`. On success the code is spent, the browser key becomes a delegate for `DELEGATION_TTL_MS` (7 days, at most 3 per handle, oldest dropped), the browser gets `pair.ok` and the owner's sockets get `pair.linked`.
4. The browser then signs in normally (`auth` v2) with the same handle and its own key; `account.role` is `delegate`.
- Unknown, expired, ungranted or used codes all answer `pair-invalid` (no oracle). A claim with a bad signature does not spend the code. Claims share the per-IP auth rate limit.
- `pair.revoke` removes one delegate or all; their open sockets get `error revoked` and close with 4001. Delegates cannot pair, revoke or submit scores (`not-allowed`).

## Handles
- `handleProblem(handle)` (shared, so forms can check early): `invalid` (pattern), `lookalike` (any non-ASCII), `reserved` (skeleton contains admin, staff, official, moderator, support, flownie, kiro, system, security, openvsx, duelchampion; or a part is exactly root, owner, mod, server, bot, ghost and similar), `profanity` (a small ROT13-encoded list). The skeleton folds digits and `l` to letters, `rn` to `m`, drops separators and collapses repeats.
- The rules apply to every auth, also handles bound before Phase B (Season 1 starts fresh, so a rename costs nothing).
- A key may move to a new handle once per `HANDLE_CHANGE_COOLDOWN_MS` (24 h); the old handle stays reserved for the same period, then another key may take it and its live totals and profile are dropped.
- Ban list: `DATA_DIR/bans.json` (or `BANS_FILE`), `{ "handles": [...], "keys": [...] }`, re-read when its mtime changes (checked every 10 s). Banned handles and keys cannot sign in or pair; open sockets get `banned` and close with 4003; they vanish from every public surface.
- Reports: `POST /api/report { handle, reason }` with `reason` from `REPORT_REASONS`, Origin of the site required, at most `reportsPerHour` per IP, appended to `DATA_DIR/reports.jsonl` as `{ handle, reason, at (hour) }`. The answer is the same whether the handle exists.

## Spectator channel `/watch`
- Viewer frames: exactly `{ t: 'watch.sub' | 'watch.unsub', key }`, `key` = `lobby`, `player:<handle>` or `duel:<duelId>`. Anything else (other type, extra key, bad JSON, binary) closes with 1008; frames over `WATCH_MAX_BYTES` (256) close with 1009; more than `WATCH_MAX_SUBS` (4) subscriptions or more than 4 frames a second (burst 8) close with 1008. 6 sockets per IP (429), 2000 in total (503).
- Packets: `watch.lobby { online: OnlinePlayer[] (≤ 100), total, boardRev }`, `watch.player { key, handle, color, seed, state, rank, events: WatchPulse[] (≤ 16) }`, `watch.duel { key, duelId, seed, weapons, sides, frames: DuelSnapshot[] (≤ 8), result }`, `watch.gone { key, reason: 'unavailable' | 'ended' }`. `OnlinePlayer { handle, color, state: 'working' | 'resting' | 'duel', rank (season, public handles) | null, duelId | null }`; `duelId` is set only for duels that may be watched. `WatchPulse { category, test: 'pass' | 'fail' | null }`.
- A subscribe gets the current packet at once (cached, built once per change). Every 500 ms (`WATCH_HZ` 2) the hub builds at most one packet per changed stream, serializes it once and sends the same text to every viewer. Producers buffer nothing for streams nobody watches.
- Player streams release pulses `PUBLIC_ACTIVITY_DELAY_MS` (10 s) after they happened and carry no timestamps. The seed is random per online session of the handle; the viewer builds its field from seed and pulses.
- Duel streams carry the exact `duel.state` snapshots the players get (10 Hz, batched), then the result and `watch.gone ended`. A duel with a hidden or banned player is not watchable; the Duel Champion Ghost side is always fine.
- `boardRev` changes whenever a board may look different; the site refetches `/api/board` then.

## HTTP API (JSON, `Cache-Control: no-cache`, 60 requests per minute per IP)
- `GET /api/season` → `SeasonList { current, archived }` (newest first; Preseason has id 0).
- `GET /api/board?scope=all|season|today|preseason` → `PublicBoard { scope, season, day, entries ≤ 50 }`; ranks count public handles only; `updatedAt` floored to the hour. The body is cached per scope until the board changes.
- `GET /api/profile/<handle>` → `PublicProfile { handle, color, state (incl. offline), all, season: { rank, points, efficiency }, bosses (room + local), duels { won, lost, drawn }, since (day) }`, or 404 `{ error: 'not-found' }` for unknown, hidden and banned alike.
- `POST /api/report` as above. `GET /healthz` → `ok`.

## Seasons
- `leaderboard.json` v2: `{ season, all, current, day: { date, totals }, archive: [{ season, totals }] }`. All-time keeps the cumulative totals as submitted (unchanged plausibility rules); each accepted submit adds its delta to the season and the UTC day. The season total must also pass the efficiency cap.
- The 1.0.0 file becomes the Preseason archive (frozen) and the all-time totals; Season 1 starts empty. `ARENA_SEASON` above the stored season archives it and starts the next one.

## Site security
- CSP: `default-src 'none'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' <PUBLIC_WS_ORIGIN>; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, plus `nosniff` and `no-referrer`, on every response.
- WebSocket upgrades on `/ws` and `/watch` (and report POSTs) need an Origin equal to this host or listed in `ALLOWED_ORIGINS`; requests without Origin (the extension host) pass, because no web page can send one without it.

## Client part (built by the client step)
- Showcase: an "Online now" list and spectator view (subscribe `lobby`, then `player:<h>` or `duel:<id>`; guard every packet with `isWatchServerMessage`), duel playback from `frames`, leaderboard tabs and a profile view from the HTTP API (guards `isPublicBoard`, `isPublicProfile`, `isSeasonList`), a pairing form (`pair.claim` then `auth` v2), a visibility switch, a report action, and the Open VSX link from one shared constant.
- Extension: `auth` v2, `account` handling, visibility switch, pairing UI (`pair.begin` → sign `pair.grant` → show the code; list and revoke delegates), `score.submit.bosses`, `field.pulse.test`.

## Client part as built
- Site pages are hash routes on the one page (`#watch/<handle>`, `#duel/<id>`, `#board[/<scope>]`, `#u/<handle>`), so the static server needs no rewrites and the demo stays the default. While spectating, the renderer draws the spectator world instead of the demo; the demo HUD hides.
- Spectator field: a `GameEngine(seed)` whose single hero is the player's spirit (color and `@handle`); each pulse becomes an unscored event of its category (and test outcome), spread over the packet period. Same seed and pulses, same field. Duel spectating mirrors the frames with `createRemoteDuel` and never sends input; both sides keep their own color and label.
- Signed timestamps use the server clock offset from `hello` on both clients, so a skewed local clock does not read as `stale`.
- The site's browser key wrapper lives in `key-pair.ts` (no DOM), so Node tests sign with the same code as the page.
- The extension host answers `pair.code` with `pair.grant` itself; the webview only sees `pair.granted` and never handles a signature. Bosses cut are counted per window from the oldest view (`boss-tally.ts`) and sent cumulative, at most +50 above the last submit.

## Unverified
- Behind the real TLS proxy: whether it forwards `Origin` and `Host` unchanged. `ALLOWED_ORIGINS` defaults to `https://boss.flownie.com`, so a rewritten `Host` still passes.
