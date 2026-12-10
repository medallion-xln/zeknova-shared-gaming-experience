# Reconstructed ZekNova runtime source

> **This directory is the only source of the legacy runtime bundles.**
> `assets/index-02987539.js` and `assets/model-runtime-c96327ba.js` are generated from it.
> To change the runtime: **edit the segments, run `npm run runtime:build`**, and commit the
> source and the regenerated bundles together. Never edit the bundles by hand; `npm run check`
> (the first step of `npm test`) runs `npm run runtime:check`, which fails when a bundle
> differs from its source.
>
> | Source | Generated |
> |---|---|
> | `compat/segments/01-…08-*.js`, concatenated in `runtime-build.json` order | `assets/index-02987539.js` |
> | `model/model-runtime.js`, verbatim | `assets/model-runtime-c96327ba.js` |
>
> Before item 2 (perf/2-single-runtime-source), every runtime fix was written three times: in
> the shipping bundle, in the segments, and in a reviewed candidate under
> `artifacts/runtime-reconstruction/`. That candidate copy is gone, and the shipping bundles are
> now build output. `provenance.json` keeps the earlier hashes (`beforePerf2`).

This directory is the maintainable, repository-owned source lineage recovered
from the frozen compatibility runtime.

The compatibility source is split at stable capability boundaries. Individual
segments intentionally preserve lexical scope across boundaries; their ordered
manifest is the entrypoint. This keeps the recovered implementation lossless
while allowing later, separately certified refactors into standalone modules.

`model/model-runtime.js` is the complete readable model subsystem with all 20
public exports. It supersedes the legacy partial `assets/model-runtime.js` as a
source owner.

Run `npm run runtime:reconstruct:verify` to regenerate both bundles and verify
reviewed lineage, public contracts, authority constraints, tamper detection and
unchanged live bindings. Use `npm run verify:reproducible` for independent builds.


## ZGE-18A provenance and candidate policy (historical)

This section describes the policy before item 2, when the candidates were separate files.

`provenance.json` identifies A: untouched shipping references selected by `Game.js`, B: ordered
reconstructed sources, C: historical committed artifact digests at f91da08, and D: generated
reviewed candidates. The model candidate reproduces shipping bytes exactly. Compatibility has
an explicit candidate-only correction to the final staged RB-1 HQ wait, in addition to the
three reconciled historical differences. It is not silently promoted into the launch path.

Candidates live under `artifacts/` for comparison. Their relative imports are deployment-relative:
interpret them at the manifest's `deploymentPath` under `assets/`, never execute them in place
from `artifacts/runtime-reconstruction/`. The model source is emitted verbatim; no URL rewriting
or independent decoder construction is introduced. Integrity verification validates source,
candidate and shipping hashes, while mutation tests exercise rejection of tampered files.

`runtime:reconstruct:verify` builds once and verifies provenance/contracts; the separate
`verify:reproducible` command builds twice in independent installations.
