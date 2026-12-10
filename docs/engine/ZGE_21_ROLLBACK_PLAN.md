# ZGE-21 rollback plan

No deployment, live database migration, push, merge, hosted activation or existing-save conversion is part of this milestone. Ordinary launch remains legacy by default.

1. Stop `npm run dev:authority` (Ctrl-C). Its process group shuts down local PHP workers; every accepted batch already has a checkpoint. The manual directory survives restart.
2. Use the ordinary game route without `authority=1`, through the existing normal development server. Default/prod `ZEKNOVA_AUTHORITY_ENABLED` is unset; the authority endpoint returns 404 before opening a session or data store. The client adapter is dynamically imported only by the explicit opt-in.
3. Reload the page to restore campaign timers and controls. The adapter changes the live legacy instance and stops its timers; in-page switching back is not supported. Disposing the adapter stops its own request timer/controller, releases deck geometry/materials, removes its panel and restores overridden methods. Full-page reload remains the supported legacy-runtime lifecycle boundary.
4. Preserve `.local/zge21/manual/` if investigating a checkpoint. Do not copy calibration files into legacy data or merge rewards into campaign saves. To start a fresh local world, stop PHP and explicitly archive/move that isolated manual directory; this task does not delete user worlds automatically.
5. For code removal, review the additive `src/main.js` authority hooks, the new `api/authority*`, `src/multiplayer/Authority*`, `scripts/zge21-*`, tests and the separate ZGE-21 workflow. Remove only ZGE-21 changes. Do not revert/reset the dirty worktree or remove pre-existing improvement files. `evidence/zge21/baseline-worktree.txt` records the starting status.

Corrupt or unsupported checkpoints fail closed. Recovery is an operator action using a known-good isolated backup; there is no automatic reset that could repeat rewards. Atomic rename plus file fsync covers process restart, not guaranteed recovery from filesystem/power failure. Do not enable this feature on production hosting; a separate authorized production readiness milestone must first address the documented identity, terrain, gameplay and infrastructure gaps.
