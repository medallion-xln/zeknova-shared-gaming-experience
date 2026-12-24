# ZGE-26.1 long-session performance

Four independent runs reached at least 30 minutes. Each backend pair used the same native renderer, host, viewport and scripted route. The baseline pair completed before the final candidate pair started. Shorter supplemental QA jobs ran on the same host during parts of both pairs. A fixed input schedule reproduces the workload while native combat and spawn randomness vary the exact frames.

| Measure | WebGPU before → candidate | WebGL before → candidate |
| --- | ---: | ---: |
| Wall time | 1800.74 → 1800.81 s | 1801.24 → 1800.81 s |
| Animated frames | 104848.00 → 107348.00 | 98198.00 → 103171.00 |
| Typical window main-thread frame p95 | 6.90 → 4.70 ms | 6.70 → 4.40 ms |
| Tail window main-thread frame p95 | 12.10 → 8.20 ms | 11.90 → 8.90 ms |
| Tail window render-submission p95 | 8.40 → 7.00 ms | 9.40 → 7.70 ms |
| Tail window display gap p95 | 33.30 → 16.80 ms | 33.30 → 16.80 ms |
| Last six minutes, typical window frame p95 | 8.20 → 5.00 ms | 9.00 → 4.50 ms |
| Worst sampled main-thread frame | 255.50 → 162.00 ms | 10445.40 → 2318.00 ms |
| Officer animation CPU average | 0.21 → 0.24 ms/frame | 0.21 → 0.23 ms/frame |
| Enemy animation CPU average | 0.03 → 0.03 ms/frame | 0.03 → 0.02 ms/frame |
| Peak live scene skeletons | 178.00 → 176.00 | 178.00 → 178.00 |
| End renderer geometry count | 4262.00 → 1992.00 | 4019.00 → 1940.00 |
| End renderer texture count | 200.00 → 46.00 | 178.00 → 42.00 |
| End renderer bytes reported | 265.17 → 170.07 MiB | 196.16 → 162.17 MiB |
| Post-GC JS heap growth | 97.79 → 61.19 MiB | 87.49 → 50.00 MiB |
| Post-GC backing storage growth | 343.72 → 118.01 MiB | 282.24 → 105.10 MiB |
| Distinct transferred GLB URLs | 67.00 → 67.00 | 68.00 → 67.00 |
| Repeated transferred GLB URLs | 0.00 → 0.00 | 0.00 → 0.00 |
| GPU render p95 from optional 12 s timestamp probe | 1.90 → 2.88 ms (29 → 43 samples) | 5.86 → 5.99 ms (42 → 39 samples) |

CPU and display percentiles summarize the distribution of the per-window p95 readings after the first minute. These values differ from pooled every-frame quantiles. Animation CPU uses cumulative native officer, camera and enemy timers divided by tick count. Render submission is CPU time. The optional 12-second probe used native GPU timestamp queries from selected frames and exercised Verdant movement and firing without a staged guardian. GPU timestamps were disabled during the full soak to keep its instrumentation comparable.

Browser GC recovered transient allocations and the live skeleton counts stayed bounded in the measured routes. The reachable heap and backing storage still increased between the warm-start and final GC. The isolated lifecycle trial reduced repeat guardian resource growth with a disposal fix. Long-session leak and device budget certification remains open.

- [WebGPU baseline](soak-before-WebGPU.json) and [candidate](soak-final-WebGPU.json)
- [WebGL baseline](soak-before-WebGL.json) and [candidate](soak-final-WebGL.json)
- [GPU timing probes and performance summary](performance.json)
- [Repeated encounter disposal before](lifecycle-before-disposal.json) and [after](lifecycle-candidate.json)
- [Reachable animation mixers before](mixers-before-disposal.json) and [after](mixers-candidate.json)
- [Source fingerprints](source-snapshot.json)
