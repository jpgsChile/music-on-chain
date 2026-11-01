# Privy root cause

| Field | Value |
|-------|-------|
| **Purpose** | Record the reproduced Privy failure and the local recovery that does not authorize a new origin. |
| **Dependencies** | [Privy integration](./MOC-PILOT-002A-PRIVY-INTEGRATION.md) · [002B-PRE operations](./MOC-PILOT-002B-PRE-OPERATIONS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-30 |
| **Related Documents** | [Hub](../README.md) · [Auth evidence](./MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md) · [CTO decision](./MOC-PILOT-002B-CTO-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md -->

## What was reproduced

On `http://127.0.0.1:3461/` the product rendered and the nav button **Conectar** opened the Music On Chain selector (`ConnectArtist`, modal variant). The selector copy **Usar cuenta** and **Email o redes** is ours. The bottom label **Un momento…** is `t.auth.loading` and is shown only while `usePrivy().ready` is false. It is not Privy’s spinner.

In this session Privy became ready. The bottom label changed to **Conectar cuenta**. Choosing **Email o redes** called `login()` and Privy rendered its own dialog. Choosing Google then requested `POST https://auth.privy.io/api/v1/oauth/init`.

| Request | HTTP | Meaning |
| --- | --- | --- |
| `GET /api/v1/apps/[id]` | 200 | App config loaded. The id is not recorded here. |
| Embedded wallet iframe | opaque | Frame host `auth.privy.io`. |
| `POST /api/v1/oauth/init` | 403 | Login rejected. |

The Privy dialog then showed its own English error: “Something went wrong / Try again later / Try again”. No console error was captured on the fresh load. No cookie, token, or authorization header was read.

## Cause

The public app config `allowed_domains` is:

- `http://localhost:3000`
- `http://localhost:3010`
- `https://music-on-chain.vercel.app`
- `https://moc-hackathon-rc.vercel.app`

`http://127.0.0.1:3461` and `http://localhost:3461` are absent. The same app id is loaded in this worktree. Its value was not printed. The app also allows production hosts, so this cycle does not treat it as a confirmed development-only app.

`localhost:3000` would pass the allowlist. The running server is port 3461. Both `127.0.0.1` and `localhost` on that port fail the same check. React Strict Mode did not keep `ready` false. Wagmi did not block Privy from becoming ready. C-BIND/1 was not called, because no session was created.

## What the code now does

`assessPrivyBrowserOrigin` refuses `login()` when the current origin is missing from `allowed_domains`. If the public config cannot be read, login stays closed and the selector offers **Reintentar**. The selector stays open with a user-facing message and **Cancelar**. If `ready` stays false for eight seconds, the same recovery replaces the indefinite **Un momento…** label. Neither path creates an ActorRef or skips the server session.

## Closure recheck

On 2026-10-30 the same development app allowed `http://127.0.0.1:3461` and `http://localhost:3461`. The server secret now matches that App ID. See [auth evidence](./MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md). No second Privy app was created.
