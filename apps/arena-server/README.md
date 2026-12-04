# @kiro-boss/arena-server

The server behind boss.flownie.com. One Node process serves the built site, its JSON API, the arena on `wss://boss.flownie.com/ws` and the read-only spectator channel on `wss://boss.flownie.com/watch`.

- **Shared online field.** Rooms `field-1`, `field-2`, ... hold at most 8 developers each. Every member gets a spirit color that is unique in the room (the requested one when free). The server relays presence (`field.state`) and activity pulses (`field.pulse`) and owns the room boss: it appears after 20 pulses with at least 2 members, has 30 HP per member (max 240), takes at most 40 damage per hit and 60 per member per second, and leaves after 90 s.
- **1v1 spirit duels.** `duel.request` invites a room member; the invite expires after 20 s. On acceptance the server runs the shared `DuelSim` at 60 Hz and streams `duel.state` at 10 Hz. `duel.bot` starts a duel against the Duel Champion Ghost at once. Disconnecting or forfeiting gives the win to the other side. Duels never touch Code or the leaderboard; player duels count toward the public duel record.
- **Leaderboard and seasons.** Code per 100 Kiro credits. Totals may only grow, by at most 20000 points and 2000 credits per submit, at most 50000 efficiency, and a handle is ranked from 10 credits. Boards: all-time, this season, today (UTC) and the archived seasons. The 1.0.0 board is archived as Preseason; Season 1 starts fresh.
- **Identity.** A handle is bound to the Ed25519 key that first signs the server's challenge for it. The extension can pair a browser key for the same handle with a one-time code and a signed delegation (7 days, revocable). Signed Phase B messages carry a nonce and a timestamp; replays and stale messages are refused. Reserved, look-alike and profane handles are refused; a key may change its handle once per 24 h.
- **Visibility.** Players are public by default and may switch to hidden; hidden and banned handles are left out of the online list, spectating, profiles and public boards.
- **Spectators.** `/watch` accepts only `watch.sub` and `watch.unsub` (lobby, a player, a duel). Each watched stream goes out at most twice a second as one packet, the same bytes to every viewer. Frames are capped at 256 bytes, 4 subscriptions and 4 frames a second per socket, 6 sockets per IP, 2000 in total. Player activity is relayed as categories only, 10 s late.
- **Wire safety.** Every frame is size-capped and checked by the protocol guard: exact keys per message, no code, prompt, path, folder, command, content or similar key at any depth. Invalid frames get `bad-message` and are never relayed.
- **Rate limits.** 20 messages per second per socket (burst 40), 4 pulses and 4 hits per second, one duel request per 5 s, one score submit per 10 s, 5 auth or pairing attempts per minute and 4 player sockets per IP, 60 API requests per minute and 6 reports per hour per IP. Three violations within 10 s close a player socket with 1008.

The full contract is in `.kiro/specs/phase-b/design.md`.

## Run

```powershell
pnpm --filter @kiro-boss/showcase build
pnpm --filter @kiro-boss/arena-server build
pnpm --filter @kiro-boss/arena-server start
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | HTTP and WebSocket port |
| `HOST` | all interfaces | Bind address |
| `STATIC_DIR` | `apps/showcase/dist` | Built site to serve |
| `DATA_DIR` | `./data` | Data files (below) |
| `TRUST_PROXY` | off | `1` takes the client IP from `X-Forwarded-For` |
| `ALLOWED_ORIGINS` | `https://boss.flownie.com` | Comma list of browser origins allowed on `/ws`, `/watch` and reports, besides the request's own host |
| `PUBLIC_WS_ORIGIN` | `wss://boss.flownie.com` | WebSocket origin named in the CSP `connect-src` |
| `ARENA_SEASON` | `1` | Season to run; a higher number archives the running season and starts a fresh one |
| `ARENA_SEASON_NAME` | `Season <n>` | Display name (letters, digits, spaces, up to 24) |
| `BACKUP_HOURS` | `6` | Hours between data backups; `0` turns them off |
| `BANS_FILE` | `<DATA_DIR>/bans.json` | Ban list file |

## Data

`DATA_DIR` holds `handles.json`, `leaderboard.json`, `profiles.json`, `reports.jsonl` and `backup/`. Writes are debounced (1 s), synced and atomic (temp file, then rename), and flushed on SIGINT and SIGTERM, so the leaderboard survives restarts as long as `DATA_DIR` is persistent. A broken file is moved aside as `<name>.broken-<time>` and the newest backup is loaded. A file in an older format is kept once as `<name>.pre-migration`. Backups go to `backup/<name>.<time>.bak`, 8 per file.

## Ban list

Create or edit `bans.json` in `DATA_DIR` (no restart needed; it is re-read within 10 s of a change):

```json
{ "handles": ["some-handle"], "keys": ["<base64 public key>"] }
```

Banned handles and keys cannot sign in or pair, their open sockets close with 4003, and they disappear from every public list. Reports from the site land in `reports.jsonl` as `{ handle, reason, at }`.

## HTTP

- `GET /healthz` answers `ok`.
- `GET /api/season`, `GET /api/board?scope=all|season|today|preseason`, `GET /api/profile/<handle>`, `POST /api/report`.
- Every response carries the site Content-Security-Policy (scripts only from this origin, no inline script, no eval, network only to this origin and `PUBLIC_WS_ORIGIN`), `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.

## Docker

The build context is the repository root. `Dockerfile.dockerignore` keeps dependencies, build output and git data out of it.

```powershell
docker build -f apps/arena-server/Dockerfile -t kiro-boss-arena .
docker volume create kiro-boss-data
docker run -d --name kiro-boss-arena --restart unless-stopped -p 8787:8787 -e TRUST_PROXY=1 -v kiro-boss-data:/data kiro-boss-arena
```

The image runs as the `node` user with only `server.mjs` and the site files, and checks `/healthz` every 30 s. Always mount a named volume (or a host folder) on `/data`: without one, Docker creates an anonymous volume that a recreated container does not get back. `docker stop` sends SIGTERM, which flushes pending writes. To update, build the new image, then stop, remove and start the container with the same volume.

## TLS

The server speaks plain HTTP and WebSocket. Terminate TLS at the reverse proxy for `boss.flownie.com`, forward `/ws` and `/watch` with the `Upgrade` and `Connection` headers and the original `Origin`, and set `TRUST_PROXY=1` so the per-IP limits see the real client address. HSTS belongs on the proxy.

## Tests

`pnpm exec vitest run apps/arena-server` starts servers on ephemeral ports with temp data folders and drives them with real WebSocket and HTTP clients.
