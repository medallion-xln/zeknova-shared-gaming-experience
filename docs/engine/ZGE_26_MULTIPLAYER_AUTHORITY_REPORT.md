# ZGE-26 multiplayer authority

The local World Library offers **Co-op Forest expedition** when PHP authority and the persistent co-op flag are enabled. The launch command is `npm run dev:authority -- --persistent-coop`. Two independently authenticated officers select the same team, published release and shared run name.

The server identifies a run by team, base world and run name. The first join pins its revision and verified digest in the durable checkpoint. Later joins verify the published digest. Input and sync requests must match the pinned revision. Opening a different release under the same run name is rejected. The archive release remains eligible for an independently named run.

The existing PHP Forest score owns officer movement, cooldowns, hit validation, guardian health, all three phases and completion. Accepted shots become visible to the other officer through replicated tracers. The original input transaction commits the completed objective and awards once to participants with accepted hits. Each participant receives 100 credits, 25 timber and 15 iron in the expedition ledger. Failed rounds can retry. A completed run stays sealed, including through a simultaneous retry.

6/6 named world releases passed the browser expedition. Each passing pair disconnected and reconnected, restarted PHP during combat, and confirmed reward balances after fresh authentication. Their traces record the legacy endpoint write counts.

| Run release | Browser outcome | Evidence |
| --- | --- | --- |
| zeknova r0 | PASS | [Trace](evidence/zge26/forest-expedition-zeknova.json) |
| zeknova-verdant-reclamation r5 | PASS | [Trace](evidence/zge26/forest-expedition.json) |
| zeknova-shattered-frontier r5 | PASS | [Trace](evidence/zge26/forest-expedition-zeknova-shattered-frontier.json) |
| zeknova-ashfall-meridian r5 | PASS | [Trace](evidence/zge26/forest-expedition-zeknova-ashfall-meridian.json) |
| zeknova-ancient-convergence r5 | PASS | [Trace](evidence/zge26/forest-expedition-zeknova-ancient-convergence.json) |
| zeknova-eclipse-basin r5 | PASS | [Trace](evidence/zge26/forest-expedition-zeknova-eclipse-basin.json) |

The Forest expedition uses the bounded Choir Garden scene. Its world release identifies the durable run. Shared harvesting, construction, ordinary enemies and the remaining mission guardians still use legacy gameplay ownership or are outside this expedition. Full campaign authority remains a release blocker.

The locally held campaign checkpoints use the existing exclusive lock, atomic rename and request sequence receipts. Tokens remain bound to the authenticated session. Officer persistence uses stable run-scoped identity and issues a new token on rejoin. The real HTTP tests cover default and production gate behavior, other-team access, stale revision, invalid movement and fire data, completion and reward claim rejection, token mismatch and replay conflicts.

[Two-officer browser evidence](evidence/zge26/forest-expedition.json) · [Verdant browser recording](evidence/zge26/forest-expedition.webm) · [Pinned revision rejection](evidence/zge26/archived-run-browser.json) · [Automated test results](evidence/zge26/automated-tests.json)
