# ZGE-21 security threat model

Untrusted: browser code, input vectors and sequences, network order/delivery, other session principals, submitted teams, final gameplay results. Trusted for the slice: local PHP process, its session store, server clock, private checkpoint directory and versioned layout. Host administrators/filesystem writers are outside this threat boundary. Demo enrollment itself is not account authentication.

|Attack|Control|Evidence / limit|
|---|---|---|
|Forged final pose / teleport / dt / speed|Strict intent allowlist; normalized direction, server time credit, acceleration/collision integrator|HTTP unknown fields and direction=999 rejection; deterministic speed/time/bounds/collision tests|
|Spoofed player ID|No client player ID; random PHP-session principal|Extra player field rejected; same-email separate session gets new principal|
|Stolen grant / cross-session|Session hash and token hash checked under world lock|B using A's grant rejects without changing checkpoint|
|Cross-world input / stale epoch|World derived from session team; persisted epoch checked|HTTP 403/409 and unchanged-state assertions|
|Combat, construction, inventory or mission forgery|Unsupported in this slice; no legacy record import|Unsupported intent tests; NOT protection of legacy room/save endpoints|
|Replay / changed duplicate|Durable sequence, last 32 normalized digests|Identical retry is read-only; conflicting/evicted replay rejects|
|Duplicate rewards / reconnect|Objective and participant reward flags commit atomically|Repeated calibration packet, grant renewal, browser reload and PHP restart tests|
|Concurrent objective claims|Single stable flock and transactional candidate|Actual multiworker HTTP conflict produces one winner|
|Malformed/oversized request|8 KiB body bound, depth/type and field allowlists|HTTP malformed JSON/list/oversized tests|
|Cross-site request|Same-origin check, JSON content type plus custom header, no CORS|Wrong-origin/header tests; cookies/grants still require normal browser/session protection|
|Stale/partial replica updates|Epoch binding, contiguous revisions, atomic replica commits|Injected stale/duplicate/gap/malformed-delta tests|
|Slow/disconnected client|Four pending intents, no offline prediction queue, bounded backoff/timeout|Lost-ack and browser offline/jitter checks|
|Write/process failure|fsync pending then atomic rename under stable lock|Real process restart; corrupt-store and lock contention tests; power-cut/physical disk failure untested|

Rejection means canonical checkpoint bytes unchanged. A join/renewal is an authorized world mutation (version increment and grant rotation), not a rejected gameplay input. Session state/lock files are outside the canonical-state byte comparison.

Residual risks: local demo Sybil principals and world creation can exhaust local disk/capacity; no global rate limiter/account ACL, automated garbage collection, TLS deployment, production auth refresh, distributed lock, OS power-cut certification or adversarial stress capacity is supplied. A malicious client can still attack the legacy client-authored campaign APIs if otherwise authorized; the isolated authority checkpoint is inaccessible through them. Production activation is explicitly blocked by environment/loopback checks, not merely a hidden UI.
