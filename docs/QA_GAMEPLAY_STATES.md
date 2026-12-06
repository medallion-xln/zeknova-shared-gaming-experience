# ZekNova gameplay QA states

These deterministic states are available only on `localhost`, `127.0.0.1`, or `::1`. They never write campaign progress, rewards, resources, or rank changes to the shared save.

Use `?demo=1&mission=N` to begin mission `N` with all earlier missions complete. Use `?demo=1&boss=N` to begin the corresponding boss battle with the mission's first four objectives complete.

If a copied QA URL contains both parameters, `boss=N` takes priority. Extra leading question marks are normalized as well, although the canonical links below use a single `?`.

| # | Rank | Biome | Mission state | Boss state |
|---:|---|---|---|---|
| 1 | Ensign | Desert | [Bring the lights online](http://127.0.0.1:8790/?demo=1&mission=1) | [The Sunscar Colossus](http://127.0.0.1:8790/?demo=1&boss=1) |
| 2 | Ensign | Wetlands | [Water for ZekNova](http://127.0.0.1:8790/?demo=1&mission=2) | [The Mire Siren](http://127.0.0.1:8790/?demo=1&boss=2) |
| 3 | Ensign | Highlands | [Connect the planet](http://127.0.0.1:8790/?demo=1&mission=3) | [The Stormback](http://127.0.0.1:8790/?demo=1&boss=3) |
| 4 | Ensign | Forest | [Shield the settlements](http://127.0.0.1:8790/?demo=1&mission=4) | [The Ancient Thornwarden](http://127.0.0.1:8790/?demo=1&boss=4) |
| 5 | Lieutenant | Desert | [A planetary home](http://127.0.0.1:8790/?demo=1&mission=5) | [The Obsidian Demon Knight](http://127.0.0.1:8790/?demo=1&boss=5) |
| 6 | Lieutenant | Wetlands | [Regional government](http://127.0.0.1:8790/?demo=1&mission=6) | [The Insect King](http://127.0.0.1:8790/?demo=1&boss=6) |
| 7 | Lieutenant | Arctic | [Planetary healthcare](http://127.0.0.1:8790/?demo=1&mission=7) | [The Archive Shade](http://127.0.0.1:8790/?demo=1&boss=7) |
| 8 | Lieutenant | Forest | [Education for ZekNova](http://127.0.0.1:8790/?demo=1&mission=8) | [Serephina — The Harmony Goddess](http://127.0.0.1:8790/?demo=1&boss=8) |
| 9 | Captain | Wetlands | [Transit and supply](http://127.0.0.1:8790/?demo=1&mission=9) | [The Drowned Tremor](http://127.0.0.1:8790/?demo=1&boss=9) |
| 10 | Captain | Forest | [Commerce and trade](http://127.0.0.1:8790/?demo=1&mission=10) | [Max - The Guardian of The Orphanage](http://127.0.0.1:8790/?demo=1&boss=10) |
| 11 | Captain | Highlands | [Fortune 500 ZekNova](http://127.0.0.1:8790/?demo=1&mission=11) | [Sentinel Prime](http://127.0.0.1:8790/?demo=1&boss=11) |
| 12 | Captain | Arctic | [The ZekNova Exchange](http://127.0.0.1:8790/?demo=1&mission=12) | [The White Screecher](http://127.0.0.1:8790/?demo=1&boss=12) |

Equivalent aliases are available as `?demo=1&state=mission-N` and `?demo=1&state=boss-N`.

Every state provides stable resources, full health and stamina, the campaign-appropriate rank, a compact on-screen QA label, and a machine-readable snapshot in `[data-qa-gameplay-state]`. In the console, `ZekNovaGameplayState.snapshot()` returns the same current state.

Boss states keep player damage enabled. This makes them suitable for measuring encounter performance, effects, pathfinding, hit detection, health UI, and cleanup behavior rather than merely displaying the boss model.
