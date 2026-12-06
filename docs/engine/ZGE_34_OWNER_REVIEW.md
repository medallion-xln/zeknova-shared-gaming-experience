# ZGE-34 owner review

**Decision — accept the scoped changes for source review and keep the isolated build available for playtesting.** Public campaign multiplayer and authentic Sentinel qualification remain gated.

## Canonical candidate

Rechecked all 1,576 hashed review inputs against the ZGE-34 inventory. Every input and the recorded Git HEAD matched. In a temporary copy, both proposed patches reversed to their recorded preimages and reapplied to their recorded postimages. The two-officer archive regression, persistence and network recovery suites, runtime lineage checks, and all 479 campaign lifecycle assertions passed on the current checkout. [Review receipt](evidence/zge34/candidate-owner-review.json)

| Change for source review | Decision |
|---|---|
| Team score archive correction | Review the exact archive patch independently of the surrounding working-tree edits. The normal two-officer reset preserved the team best at 400 and cleared the active score to zero. [Patch](evidence/zge34/team-archive-fix.patch) |
| Eight-Guardian softlock regression | Review the test-only patch with its separate rollback. The historical cursor selects the defeated Tower One Guardian. The current cursor advances to Governance. [Patch](evidence/zge34/campaign-softlock-regression.patch) |
| Release runtime | Use the shipping compatibility bundle as the first reviewed reference. Keep the reconstructed RB-1 build in its own parity lane. Both have verified local hashes and browser evidence. Release packaging needs a reviewed commit and an inventory of the bytes served by that exact build. [Reproduction receipt](ZGE_34_REPRODUCTION.md) |

## Multiplayer review

The archive correction is ready for source review. **Campaign world-generation fencing is the first multiplayer release gate.** The save path checks personal revisions, while team reset updates the shared save and room in separate steps. Those checks cover different boundaries. The passing archive and Forest expedition tests do not establish previous-generation rejection across the ordinary campaign. [Save revision check](../../api/save.php#L55) · [Shared and room reset](../../api/reset.php#L117) · [Two-officer Forest evidence](evidence/zge34/forest-coop/forest-expedition.json)

| Order | Proposed change | Acceptance evidence |
|---|---|---|
| 1 | Use a single server-issued generation for both campaign persistence and room state. Publish reset and its archive through one recoverable boundary. Scope write receipts to the generation. | After an ordinary two-officer reset and reconnect, both projections agree on the generation and active score. In-flight writes resolve to a committed prior generation or are refused. Restart recovers the same committed generation and only one archive for the reset. |
| 2 | Update the supported clients to fetch the current generation on reconnect, retire old queued world writes, and retain authorized personal records. Keep migration of older save formats explicit. | Two independently authenticated officers reconnect with one current shared world. The UI explains the reset and offers an explicit recovery path for queued local progress. Legacy saves open under the reviewed compatibility policy. |
| 3 | Move campaign rewards and shared combat outcomes into server-owned receipts in a separately reviewed slice. Keep the existing Forest expedition as evidence for its own mode. | A campaign encounter completes through normal play with two officers, then survives restart and retry with one canonical outcome, one reward per eligible officer, and consistent scores. |

The human campaign checklist remains deferred at the owner's request. Sentinel stays at read-only R0. Authentic capture still requires a reviewed runtime binding, matched noninterference, and attributable incumbent execution. [Human checklist](ZGE_34_UNASSISTED_PLAYTEST.md) · [R0 qualification review](ZGE_34_SENTINEL_R0_REVIEW.md)
