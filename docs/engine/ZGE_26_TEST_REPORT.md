# ZGE-26 test report

**Release verdict — PARTIAL.** The revision-pinned Forest expedition passed independent browser recovery. Full earned campaigns, wider authority, broad interior and stability gates remain open.

| Gate | Status | Evidence |
| --- | --- | --- |
| Existing six worlds | PASS | 6/6 game and Studio reopen checks |
| Canonical and variant earned campaigns | OPEN | Full earned campaign count is 0/6 |
| Twelve guardian progression routes | PARTIAL | 12/12 staged registrations and an independently earned Forest expedition |
| Server-authoritative mission completion | PARTIAL | Server owned only for the expedition and calibration scopes |
| Shared cooperative combat | PASS for expedition | Two officers with three agreeing guardian phases and resolved health |
| Persistent variant campaign recovery | PARTIAL | 6/6 pinned Forest expeditions passed recovery. Full campaigns remain open. |
| Team, world and save isolation | PASS | Six-world scope tests and zero legacy expedition writes |
| Exactly-once reward settlement | PASS for expedition | Shared completion, simultaneous retry, restart, and reauthentication |
| Published interior collision | PARTIAL | 3/3 ranks traversed a published Sun Gate. Further interiors and authoritative movement remain open. |
| Officer gameplay regression | PASS for sampled actions | 3/3 rank rows passed every supplemental check |
| Enemy archetype regression | PASS for core combat | Native Juggernaut defeat and five earlier certified roles. Additional state coverage is open. |
| Long-session stability | PARTIAL | One 30-minute mixed patrol run completed |
| 383.3 ms hitch diagnosis | OPEN | The same-length spikes have yet to recur with stack attribution |
| Strict displayed p95 | FAIL | 60 Hz pacing at observed timer precision regularly exceeded 16.67 ms |
| Engine, SDK and Studio | PASS | See the test command results |
| Canonical and variant revision integrity | PASS | SHA-256 checks and historical revision reads |
| Production deployment | LOCAL ONLY | Production authorization is outside this milestone |

The scoped roadmap estimate is 53% using equal weight per row and half credit for partial or explicitly limited passes. It measures this report's evidence coverage.

The reports describe the scope of native gameplay controls, staged guardian checks, isolated fixtures and recovered server checkpoints. Earlier ZGE-25 results supply comparison data. The separate World Library launch confirms that the co-op flag is off by default and the original visit behavior remains available.

[Automated results](evidence/zge26/automated-tests.json) · [Campaign](ZGE_26_CAMPAIGN_INTEGRATION_REPORT.md) · [Authority](ZGE_26_MULTIPLAYER_AUTHORITY_REPORT.md) · [Persistence](ZGE_26_WORLD_PERSISTENCE_REPORT.md) · [Performance](ZGE_26_PERFORMANCE_ROOT_CAUSE.md) · [Stability](ZGE_26_LONG_SESSION_STABILITY.md)
