# ZGE-22 combat performance

The reference target is a 16.67 ms frame interval at 60 Hz. Measurements use Chromium on an Apple M1 Pro running macOS 26.5.2, with a 1280 × 800 viewport. The tests intercept real world-render submissions and measure elapsed wall time between them. This includes main-thread scheduling. It is distinct from GPU execution time and display latency.

## Workloads

- The isolated choir garden samples 240 foreground intervals after 60 warm-up submissions during a live encounter. One browser renders during measurement. Two authenticated officers then play and one reconnects.
- The full campaign Forest sample uses staged mission 8 and its complete world, guardian model, vegetation, HUD and campaign projectile pool. It sets the third health band, then collects 600 intervals after 70 warm-up submissions without fast-forwarding the render loop.
- The historical world rebuild used 150 intervals at the Forest survey location. It recorded median 16.7 ms, p95 18.7 ms, p99 35.5 ms and worst 58.2 ms. Camera location, dynamics and workload differ from both combat measurements. These runs cannot establish that the historical worst frame was eliminated.

A separate diagnostic run while the software-rendered Studio test was active recorded p95 of 18.5 ms and one 659.6 ms interval in the correctly positioned campaign Forest. This was before the final camera-framing adjustment. The cause of the stall was not isolated. It is retained separately from the foreground reference run. [Concurrent diagnostic](./evidence/zge22/campaign-forest-concurrent.json)

## Budget controls and interpretation

The Forest simulation evaluates at 20 Hz with up to eight catch-up steps and discards long unattended gaps. Two instanced mesh batches render the score. The phase-three echo produces at most 40 simultaneous notes. Compact state contains the phrase, tick and transforms, allowing the client to reconstruct trajectories from the same score. Local campaign practice reuses the native mesh pool, caps active score shots at 48, emits at most three telegraphs per cast, and allows its shots to expire before recovery. The regional director caps its ambient pressure and samples potential routes when selecting a group or starting a cast.

The browser’s dodge measurement starts at Playwright’s keyboard command and ends after observation of canonical acceptance. It includes test scheduling, transport and server processing. There is one recorded sample per backend. Median input latency, controller latency, a display-to-photon budget, thermal stability, four-player performance and other hardware classes remain unmeasured. A near-60 Hz median alone cannot certify the frame-time budget.

## Measured intervals

All times are milliseconds. The final column is one keyboard-to-acknowledgement observation.

| Workload | Frames | Median | P95 | P99 | Worst | Dodge acknowledgement |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Forest garden · WebGPU | 240 | 16.7 | 17.6 | 18.4 | 20.3 | 44.1 |
| Forest garden · WebGL2 | 240 | 16.7 | 17.5 | 18.2 | 21.7 | 87.0 |
| Campaign Forest phase III · WebGPU | 600 | 16.6 | 19.3 | 26.2 | 34.2 | Separate window check |

The full arena had active shots in 256 of 600 measured frames and reached 26 concurrent native projectiles. 306 frames met the 16.67 ms budget. The run verified that the officer, guardian and encounter center were in the Forest biome and that X activated the native damage-immunity window.

The private co-op tests and arena benchmark ran locally. Other background activity can affect browser scheduling. The records are [WebGPU rehearsal](./evidence/zge22/forest-browser.json), [WebGL2 rehearsal](./evidence/zge22/forest-browser-webgl.json) and [full Forest arena](./evidence/zge22/campaign-forest-performance.json).
