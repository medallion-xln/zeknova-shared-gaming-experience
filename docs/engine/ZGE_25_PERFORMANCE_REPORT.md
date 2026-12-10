# Sustained performance evidence

Reference environment was Apple M1 Pro and Playwright Chromium with Metal at 1280 × 800. Each completed sample used at least 60 seconds of live runtime after a six-second warmup. Each measured Chromium document was visible inside the headless session. One workload ran at a time. The authority scenario used a second officer context.

Display intervals use requestAnimationFrame. Main-frame and render-call timings measure JavaScript wall time and CPU submission overhead inside the runtime callbacks. Raw traces store long tasks and driver timing separately. GPU execution, garbage collection, and external contention were outside the measurement boundary. Browser heap measurements were coarse and renderer resource counters are estimates.

| Workload | Seconds | Display median ms | p95 ms | p99 ms | Worst ms | Frames over 25 ms | Effective FPS | Main-frame CPU p95 ms | Render CPU p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [empty](evidence/zge25/performance/00-empty.json) | 60.01 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 60.00 | 3.60 | 3.30 |
| [open](evidence/zge25/performance/01-open.json) | 60.00 | 16.70 | 16.80 | 16.80 | 16.80 | 0 | 60.00 | 4.20 | 3.60 |
| [combat](evidence/zge25/performance/02-combat.json) | 60.01 | 16.70 | 16.70 | 16.80 | 33.30 | 1 | 59.99 | 4.30 | 3.70 |
| [high-activity](evidence/zge25/performance/03-high-activity.json) | 60.01 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 60.00 | 3.90 | 3.20 |
| [dense](evidence/zge25/performance/04-dense.json) | 60.00 | 16.70 | 16.80 | 16.80 | 16.80 | 0 | 60.00 | 3.70 | 3.10 |
| [obstruction](evidence/zge25/performance/05-obstruction.json) | 60.01 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 60.00 | 3.80 | 3.20 |
| [guardian](evidence/zge25/performance/06-guardian.json) | 60.01 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 60.00 | 5.80 | 5.30 |
| [authority](evidence/zge25/performance/07-authority.json) | 60.01 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 60.00 | 3.60 | 3.40 |
| [open](evidence/zge25/performance/08-open.json) | 60.01 | 16.70 | 16.80 | 16.80 | 383.30 | 15 | 59.14 | 4.80 | 4.10 |
| [dense](evidence/zge25/performance/09-dense.json) | 60.01 | 16.70 | 16.70 | 16.80 | 16.80 | 0 | 60.00 | 3.70 | 3.10 |

The strict 16.67 ms display p95 gate failed. 0 of 10 completed trials met the limit.

The collected timings establish a display cadence and separately bound CPU-side submission cost. GPU optimization requires attribution beyond these traces. The empty baseline, high-activity and obstruction runs used explicit local fixtures. Open exploration and dense foliage were repeated at matched settings.

The repeated open trial recorded a 383.3 ms displayed-frame gap. The trace also contains browser long tasks and individual main-frame spikes. The timing hooks establish the stall and its scale. A sampled CPU or GPU trace is still needed to attribute it to a specific subsystem.

## Workload, memory and update observations

| Workload | Simulated actors | Heap change MB | Renderer bytes change MB | Officer CPU average ms/frame | Camera CPU average ms/frame | Native enemy update p95 ms | Browser long tasks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| empty | 0–0 | 0.00 | 0.00 | 0.059 | 0.032 | 0.00 | 0 |
| open | 10–11 | 0.00 | 0.01 | 0.064 | 0.029 | — | 0 |
| combat | 10–11 | 0.00 | 0.08 | 0.084 | 0.024 | 0.70 | 0 |
| high-activity | 15–15 | 0.00 | 0.45 | 0.063 | 0.023 | — | 0 |
| dense | 10–10 | 0.00 | 0.04 | 0.062 | 0.031 | — | 0 |
| obstruction | 10–10 | 0.00 | 0.02 | 0.064 | 0.030 | 0.70 | 0 |
| guardian | 1–1 | 0.00 | 0.02 | 0.071 | 0.024 | — | 0 |
| authority | 10–10 | 0.00 | 0.00 | — | — | — | 0 |
| open | 10–11 | 0.00 | 0.02 | 0.071 | 0.033 | — | 5 |
| dense | 10–10 | 0.00 | 0.02 | 0.062 | 0.031 | — | 0 |

Officer update includes the native locomotion update and skeletal presentation. Camera update includes obstruction queries. Enemy update p95 is available for retests that attached the native AI hook. Animation, physics and collision are only partly attributable within those timings. Fresh browser contexts per scenario limit memory observations to each run.

The combat workload was repeated after the close-range barrel-ray correction. Other workloads used the earlier ZGE-25 implementation. The first baseline attempts revealed an active Juggernaut reconciler that had to be disabled inside the empty fixture. [Workload diagnostics](evidence/zge25/performance/initial-workload-diagnostics.json)

[Aggregated samples](evidence/zge25/performance/summary.json)
