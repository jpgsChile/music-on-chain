# Security review

| Field | Value |
|-------|-------|
| **Purpose** | Record the 002B findings that stay closed and the origin mismatch that blocks login. |
| **Dependencies** | [Root cause](./MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md) · [Content access](./MOC-PILOT-001-CONTENT-ACCESS-SECURITY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-30 |
| **Related Documents** | [Hub](../README.md) · [CTO decision](./MOC-PILOT-002B-CTO-DECISION.md) · [Signer](./MOC-PILOT-002A-SIGNER-AND-TREASURY.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-SECURITY-REVIEW.md -->

## Findings

| Severity | Item | Status |
| --- | --- | --- |
| High | Login from an origin absent in `allowed_domains` reaches Privy’s generic error | Open until the human origin edit. The client now refuses `login()` first. |
| Medium | The configured app allowlist already contains production hosts | Open. Do not add local origins until the app is confirmed as non-production. |
| Medium | USDC proxy admin can change the implementation | Unchanged from 002A. Single public source. |
| Low | `ready === false` could leave **Un momento…** on screen | Mitigated by an eight-second recovery with retry and cancel. |

No new critical finding. No key was generated. No secret, cookie, or token was written into this review.

## Content

Masters stay under `storage/protected-audio/`. Previews stay separate. Capability URLs keep their short TTL. `masterAccessFromBrowserMark` stays false. A pending or testnet order does not grant playback and does not recognize revenue. `localStorage` does not grant rights. This cycle did not change those rules.
