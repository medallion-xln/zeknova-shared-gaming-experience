# ZGE-34 unassisted campaign protocol

The human session is scheduled separately. The owner selected **Use the checklist later**. Record an automated run and a human session separately, even when they use the same candidate and route.

## Start a fresh session

1. Use the isolated candidate and its input manifest. Record the browser, rendering backend, operating system, input device, candidate digest, and start time. Use a dedicated browser profile and an empty local save directory.
2. Open the ordinary game entry with `?game=zeknova`. Enlist a new officer, launch, and complete the field training shown on screen before beginning patrol. Use the HUD and guide as the player sees them.
3. Use movement, normal travel, harvesting, mining, construction, combat, save, reload, and extraction through the public game controls. Keep recovery costs, default combat tuning, and campaign readiness active. Leave demo, boss, survey, QA, and Sentinel diagnostics flags out of this session. Avoid developer tools, world edits, invented progression, resource injection, health restoration, and manual encounter starts.
4. Capture breaks and crashes with their elapsed time. Resume the same authenticated save through the title screen. Log play time and downtime separately.

From the isolated candidate directory, start a local server with a separate save directory. Keep that directory and browser profile for the entire checklist.

```sh
zge34_playtest_data=$(mktemp -d /tmp/zeknova-zge34-playtest.XXXXXXXX)
ZEKNOVA_ENV=local ZEKNOVA_DATA_DIR="$zge34_playtest_data" php -S 127.0.0.1:8790 -t .
```

Open [the ordinary game entry](http://127.0.0.1:8790/?game=zeknova). Record start and end times with each saved run. Keep personal identifiers and browser session cookies out of evidence.

## Campaign scorecard

At each mission, record the required buildings and utilities, displayed material costs, time spent gathering and traveling, first readiness status, encounter time, phase changes, retries, deaths, reward, and grade. Write down the first point where the objectives, wayfinding, or counterplay are unclear. Use the displayed mission order and readiness triggers.

| Order | Mission | Guardian | Human result |
|---:|---|---|---|
| 1 | Grid | Sunscar Colossus | Pending |
| 2 | Water | Mire Siren | Pending |
| 3 | Tower One | Stormback | Pending |
| 4 | Habitat | Ancient Thornwarden | Pending |
| 5 | Governance | Obsidian Demon Knight | Pending |
| 6 | Population | Insect King | Pending |
| 7 | Research | Archive Shade | Pending |
| 8 | Culture | Serephina | Pending |
| 9 | Supply Route | Drowned Tremor | Pending |
| 10 | Stronghold | Max | Pending |
| 11 | Advanced Research | Sentinel Prime | Pending |
| 12 | Tower Ring | White Screecher | Pending |

## Recovery and observations

- Complete field training by walking, gathering supplies, mining iron, placing the first Solar Grid, and connecting Water Works. Record time until the player can do each task without coaching.
- At a naturally occurring outage, record what stopped working, whether the HUD identifies the dependency, the route to repair, any resource shortfall, and whether the previous Guardian reward persists. If the scenario never occurs, record it as unobserved and use the separate staged reliability results.
- Save and reopen after the first Guardian, after a mid-campaign session, and after campaign completion. Verify the same campaign cursor, rank, infrastructure condition, and single reward per encounter. If a natural death occurs, record the cost, extraction site, and whether an outage or reward changed.
- At campaign completion, capture the final HUD and saved campaign after reopening. Repeat one cleared-area visit and verify the game respects settled encounters.
- Obtain separate player feedback on onboarding, controls, travel, economy, telegraphs, combat difficulty, and recovery. Ask what the player would try without coaching and what the game actually communicated. Attach observations before assigning a quality rating.

## Matched combat follow-up

On separate practice saves, replay the same Guardian with the same seed where supported, rank, equipment, and starting resources. Run stationary fire, mobile combat, evasion-heavy combat, verified weak-point hits, and a weapon and ability combination. Record avoidance, completion time, telegraph avoidance, survival, infrastructure protection, observed damage attribution, and grade. Repeat any roll or firing drill confounded by phase differences. A completed encounter with gameplay telemetry is required to credit a grade. A scoring-function fixture gives arithmetic coverage only.

## ZGE-34 results recorded so far

The Chromium automation used ordinary movement and interaction input, reached the 10-meter training milestone, harvested twice, and opened the construction HUD. Read-only scene information guided the driver. This lane stopped during field training at 0/12 Guardians. The historical assisted sequence remains the separate 12/12 evidence. [Browser evidence](evidence/zge34/isolated-chromium-webgl-initial.json) · [ZGE-32 assisted run](ZGE_32_CAMPAIGN_PLAYTHROUGH.md)

Human session findings are pending. Keep a single row per attempted mission with observed durations, costs, deaths and retries, blocked routes, unclear objectives, and direct feedback. Record unfinished metrics as pending or unobserved.
