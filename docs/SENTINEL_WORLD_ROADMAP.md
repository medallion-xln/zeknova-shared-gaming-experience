# Sentinel Grid • Persistent World Engine roadmap

**Phase 4 local pilot** · December 13, 2026

[Play Amber Ford and review verification steps](SENTINEL_FOREST.md#local-playtest). The next decision is whether solo and co-op playtesters can explain the outcome and their own contribution.

## The first playable milestone

**Build one complete political crisis at Amber Ford, the crossing between Mossreach and Sunvault.** A returning player should be able to see what changed, understand who needs help, make a choice in the field and come back later to see what that choice achieved.

The [current engine](SENTINEL_FOREST.md) already runs five economies, negotiates trade, assigns crossings, remembers officers and reviews regional ambitions. The biggest opportunity is giving players a direct role in those decisions while exploring ZekNova. Keep the Marine, SCOUT, construction, traversal, co-op and Guardian campaign at the center.

## Phase 4 • The Amber Ford crisis

### What the player experiences

After a dust storm interrupts glass production, Sunvault requests access to water at Amber Ford. Mossreach fears that increased traffic will damage the recovering canopy. SCOUT points to the ford, shows the evidence behind both requests and explains when the next frontier decision occurs. Only show this story when the simulation records those conditions.

| Player choice | Field objective | Proposed consequence |
| --- | --- | --- |
| Back Mossreach | Survey the damaged bank and restore a grove | Improve canopy recovery and support Mossreach’s next bid |
| Back Sunvault | Repair a pump and escort a water cart | Restore kiln water and support Sunvault’s next bid |
| Broker shared access | Inspect both banks and reconnect the sluice controls | Offer both councils a temporary water-sharing agreement. Each evaluates its own reserves and trust |
| Stay independent | Continue the campaign or observe the dispute | The normal council resolves the contest. Abstaining carries no personal penalty |

Give immediate feedback through the repaired site, a change in water flow and a SCOUT reaction. Mark the political result as pending until the council decides. A successful mission can improve a bid without guaranteeing victory. Explain a loss or rejected agreement using the actual deciding factors.

### Delivery order

| Order | Work | Ready when |
| --- | --- | --- |
| 1 | Record the cause, participants, stakes, decision time and result of each dispute on the existing server clock | The same saved world produces the same explanation during live play and offline replay |
| 2 | Add a short SCOUT return briefing, map marker and optional route to the ford | A new tester can identify the problem, consequences and next action within one minute |
| 3 | Ship the Mossreach branch first, including an immediate world change, saved contribution and next-council result | A player can disconnect after each objective and finish exactly once after returning |
| 4 | Add Sunvault, mediation and abstention. Support two officers choosing different sides | Every contribution is counted once, both players see one shared outcome, and each keeps their own reputation |
| 5 | Test a full offline resolution, restart and return using an isolated campaign | The crossing, visible scenery, council record and SCOUT recap agree before and after restart |

Use the existing five-minute steps, hourly councils and three-hour crossing decisions. Give a pending contribution an explicit destination council. If a deadline passes mid-mission, show the next eligible opportunity before the player commits more resources. Every route must work solo with starting traversal abilities. Later unlocks can open shortcuts.

## What follows

| Phase | Major addition | Release test |
| --- | --- | --- |
| **5 • Five regional campaigns** | Extend the tested crisis system to all four crossings. Give each civilization signature projects and visible changes in its home biome. | Each civilization can initiate a crisis and respond differently to a shortage, an ally and a rival. Players can distinguish outcomes in the landscape. |
| **6 • Player treaties and rivalries** | Let players propose terms, pledge assistance, renegotiate, withdraw and reconcile. Show the benefit, duration, obligations and breach conditions before acceptance. | Two officers with opposite standings can cooperate on the main campaign. One officer cannot commit another’s supplies or obligations. |
| **7 • The struggle for ZekNova** | Let a majority propose a temporary planetary policy. Other civilizations can form a coalition, negotiate exemptions or contest the next vote. Add political epilogues alongside the Guardian finale. | A dominant civilization can lose power. Every political outcome leaves the main campaign finishable and the world playable afterward. |
| **8 • More adaptive strategy** | Evaluate alternative council strategies against the current learner in identical saved scenarios. Let civilizations remember which bargains, concessions and recovery plans worked. | Promote a strategy only when it improves outcomes across multiple seeds while preserving varied behavior, recovery from setbacks and reproducible saves. |

### Distinct projects for Phase 5

| Civilization | Signature decision | Visible result |
| --- | --- | --- |
| Mossreach | Replant a damaged corridor or open a caravan path | A growing grove or a busy forest route |
| Sunvault | Spend scarce water on kilns or refill public cisterns | Active glassworks or restored reservoirs |
| Stormwatch | Use stored charge for local repairs or distant warnings | Rebuilt relay towers or a synchronized beacon chain |
| Stillwater | Publish meltwater charts or safeguard the next archive wing | Survey camps or expanded ice vaults |
| Reedhaven | Divert a surge through the marsh or prioritize ferry access | Returning wildlife or reopened river traffic |

## Reliability work alongside Phase 4

- **Player credit.** Current observations depend partly on client reports. Verify high-impact objectives against accepted campaign state and unique completion records before granting rewards or changing control. Keep automatic SCOUT work separate from officer choices.
- **Offline fairness.** NPCs may trade and contest influence during absences. Protect player buildings, inventories, completed missions and Guardian progress. Never apply a newly received action to a past vote.
- **Hosting.** Before a public pilot, run the worker on an always-on host with persistent storage. Monitor overdue worlds, failed writes and catch-up time. Restore a backup in an isolated environment before rollout.
- **Balance.** Compare at least 30 seeded 90-day simulations with and without player intervention. Track changes of leadership, longest majority, failed deals, time to repair rivalries and how often each choice changes an outcome. Investigate permanent monopolies and choices that never matter.
- **Rollout.** Start with disposable saves, then an opt-in co-op campaign. Keep a switch to pause new disputes while existing settlements continue their normal simulation. Test migration from the current version 4 checkpoint and recovery after an interrupted write.

**First decision point** — expand beyond Amber Ford only after a solo player and a co-op pair can explain what happened, how their actions mattered and what they can do next. Use the [existing offline verification workflow](SENTINEL_FOREST.md#verification) as the baseline.
