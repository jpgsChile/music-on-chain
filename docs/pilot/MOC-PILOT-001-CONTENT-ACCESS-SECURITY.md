# MOC-PILOT-001 — Seguridad de acceso al audio

| Field | Value |
|-------|-------|
| **Purpose** | Record how full audio is kept out of the public tree and how a short-lived capability is issued. |
| **Dependencies** | [Content delivery proposal](../payments/MOC-PAY-001B-CONTENT-DELIVERY.md) · [Purchase flow](./MOC-PILOT-001-PURCHASE-FLOW.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Test evidence](./MOC-PILOT-001-TEST-EVIDENCE.md) · [Five bands](./MOC-PILOT-001-FIVE-BAND-READINESS.md) |

<!-- doc-id: pilot/MOC-PILOT-001-CONTENT-ACCESS-SECURITY.md -->

Before this working tree, CLEAVER and SOU masters were files under `public/assets/` (`mirrors.wav`, `VENGEANCE.wav`, and the SOU wavs). `GatedAudioPlayer` received that URL. A client timer is not access control.

Now:

| Object | Location | Who can fetch it |
| --- | --- | --- |
| 12 second preview | `public/assets/**/*-preview.wav` | Anyone. The file is short. |
| Master | `storage/protected-audio/` | `GET /api/content/audio` after a capability |
| localStorage ownership | Browser | Does not select the master. Players pass `isOwned={false}`. |

The capability is an HMAC over `jti`, grant, order, actor, asset, and expiry. Default life is 60 seconds. Verification checks the actor, the asset id, expiry, and a revocation set. The token does not contain a filesystem path. `resolveProtectedFile` rejects `..` and absolute paths.

The route returns 503 when `MOC_CONTENT_URL_SECRET` is absent. That secret is not in the repository. A grant is not issued for an order that has not reached execution, simulated finality, and an economic match. Revocation or a failed plane withholds the file. A valid `Range` header returns 206. An unsatisfiable range returns 416. The secret is not copied into the body or the response headers.

`lib/domain/payments/pilot/pilot.http.test.ts` calls the route: authorized range of the protected master, another fan, another asset, expiry, revocation, a missing file, a tampered token, and a closed secret. A recognition plane that has not reached the three required states does not issue a capability.
