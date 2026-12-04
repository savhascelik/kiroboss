# @kiro-boss/arena-server

The server behind boss.flownie.com. One Node process serves the built showcase over HTTP and the arena on `wss://boss.flownie.com/ws`.

- **Shared online field.** Rooms `field-1`, `field-2`, ... hold at most 8 developers each. Every member gets a spirit color that is unique in the room (the requested one when free). The server relays presence (`field.state`) and activity pulses (`field.pulse`) and owns the room boss: it appears after 20 pulses with at least 2 members, has 30 HP per member (max 240), takes at most 40 damage per hit and 60 per member per second, and leaves after 90 s.
- **1v1 spirit duels.** `duel.request` invites a room member; the invite expires after 20 s. On acceptance the server runs the shared `DuelSim` at 60 Hz and streams `duel.state` at 10 Hz. `duel.bot` starts a duel against the Duel Champion Ghost at once. Disconnecting or forfeiting gives the win to the other side. Duels never touch Code or the leaderboard.
- **Efficiency leaderboard.** Code per 100 Kiro credits from cumulative totals. Totals may only grow, by at most 20000 points and 2000 credits per submit, at most 50000 efficiency, and a handle is ranked from 10 credits.
- **Identity.** A handle is bound to the first Ed25519 public key that signs the server's nonce for it. Later claims with another key get `handle-taken`.
- **Wire safety.** Every frame is capped at 2048 bytes and checked by the protocol guard: exact keys per message, no code, prompt, path, file, content or similar key at any depth. Invalid frames get `bad-message` and are never relayed.
- **Rate limits.** 20 messages per second per socket (burst 40), 4 pulses and 4 hits per second, one duel request per 5 s, one score submit per 10 s, 5 auth attempts per minute and 4 sockets per IP. Three violations within 10 s close the socket with code 1008.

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
| `STATIC_DIR` | `apps/showcase/dist` | Built showcase to serve |
| `DATA_DIR` | `./data` | `handles.json` and `leaderboard.json` |
| `TRUST_PROXY` | off | `1` takes the client IP from `X-Forwarded-For` |

`GET /healthz` answers `ok`. Static files are served with the same Content-Security-Policy as the showcase.

## Docker

The build context is the repository root. `Dockerfile.dockerignore` keeps dependencies, build output and git data out of it.

```powershell
docker build -f apps/arena-server/Dockerfile -t kiro-boss-arena .
docker run -d -p 8787:8787 -v kiro-boss-data:/data kiro-boss-arena
```

The image runs as the `node` user with only `server.mjs` and the showcase files. Data persists in the `/data` volume.

## TLS

The server speaks plain HTTP and WebSocket. Terminate TLS at the reverse proxy for `boss.flownie.com`, forward `/ws` with the `Upgrade` and `Connection` headers, and set `TRUST_PROXY=1` so the per-IP limits see the real client address.

## Tests

`pnpm exec vitest run apps/arena-server` starts servers on ephemeral ports with temp data folders and drives them with real WebSocket clients.
