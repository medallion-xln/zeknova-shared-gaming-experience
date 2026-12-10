# ZGE-26 performance investigation

The original ZGE-25 open-terrain sample recorded a 383.3 ms presented-frame gap, a 283 ms browser long task, and individual native frame work up to 124.4 ms. The long task lacked a call stack. The largest driver command included a deliberate movement hold and also overlapped activity in the browser. These observations identify a time window. The subsystem responsible remains unresolved. [Original trace](evidence/zge25/performance/08-open.json)

The reproduction used the same Verdant Highlands survey entry, default officer, 1280 × 800 viewport, Metal WebGPU, a visible headless Chromium document, six seconds of warmup and 65-second matched trials. Each run recorded rAF cadence, main callback and renderer submission timing, browser long tasks and long-frame script attribution, resource fetches, input driver timing, CPU samples, actor count and memory. Reported cadence was approximately 60 Hz. Browser intervals were quantized at approximately 0.1 ms. GPU execution times were unavailable.

| Trial | Wall s | Display p95 ms | Display p99 ms | Worst display ms | Main CPU p95 ms | Render CPU p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [1](evidence/zge26/open-reproduction-0.json) | 65.00 | 16.70 | 16.80 | 33.30 | 5.70 | 4.70 |
| [2](evidence/zge26/open-reproduction-1.json) | 65.00 | 16.80 | 16.80 | 33.40 | 6.10 | 5.10 |
| [Final 1](evidence/zge26/open-final-0.json) | 65.00 | 16.70 | 16.80 | 16.80 | 4.40 | 3.60 |

The strict 16.67 ms displayed p95 gate stays in force. These profiles reproduced short missed frames. The original 383.3 ms hitch remains unattributed, and its mitigation gate remains open. [CPU sample analysis](evidence/zge26/profile-analysis.json)

The concurrent 30-minute stress sample had p95 16.70 ms, p99 16.80 ms and worst interval 916.60 ms. Its longest browser long task was 84 ms and its longest hooked native frame was 48.60 ms. Browser regressions and test suites ran alongside it. The significantly longer displayed gap remains open for browser or system-level tracing. [Long raw trace](evidence/zge26/long-patrol-0.json)

In the approximate CPU alignment for the largest gap, V8 idle was the dominant sampled state and the Long Tasks API recorded zero overlapping entries. This narrows the investigation to work outside a single continuously executing JavaScript callback. The original outlier and this later sample still need compositor, OS scheduling and GPU attribution. [Timeline correlation](evidence/zge26/profile-analysis.json)
