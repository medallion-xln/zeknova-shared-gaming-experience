# Runtime frame intervals

Apple M1 Pro, Playwright Chromium, Metal and the native WebGPU renderer. The game ran at a 1280 × 800 CSS viewport with device scale factor 1. The survey first travels to the selected biome and then selects its survey camera. Each scene records 102 main-camera rendering calls. Discarding the leading warm-up gives 89 frame intervals. Quantiles use nearest rank. UI capture, image encoding and guardian health staging occur outside that interval window.

| World | Biome | Median ms | p95 ms | Worst ms | Renderer-reported memory MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| Verdant Reclamation | forest | 16.70 | 17.60 | 43.50 | 125.9 |
| Verdant Reclamation | desert | 16.60 | 17.40 | 18.00 | 126.0 |
| Verdant Reclamation | highlands | 16.70 | 17.40 | 17.80 | 126.1 |
| Verdant Reclamation | arctic | 16.70 | 17.80 | 36.30 | 126.2 |
| Verdant Reclamation | wetlands | 16.70 | 18.00 | 37.50 | 126.7 |
| Shattered Frontier | forest | 16.70 | 17.80 | 41.90 | 125.3 |
| Shattered Frontier | desert | 16.60 | 17.70 | 18.30 | 125.3 |
| Shattered Frontier | highlands | 16.70 | 17.80 | 37.30 | 125.3 |
| Shattered Frontier | arctic | 16.70 | 18.00 | 57.70 | 125.9 |
| Shattered Frontier | wetlands | 16.60 | 17.90 | 38.40 | 126.4 |
| Ashfall Meridian | forest | 16.70 | 18.50 | 46.70 | 130.7 |
| Ashfall Meridian | desert | 16.80 | 17.90 | 18.20 | 130.7 |
| Ashfall Meridian | highlands | 16.70 | 17.90 | 19.20 | 130.7 |
| Ashfall Meridian | arctic | 16.70 | 18.10 | 35.40 | 130.8 |
| Ashfall Meridian | wetlands | 16.50 | 18.10 | 38.40 | 131.3 |
| Ancient Convergence | forest | 16.70 | 17.60 | 17.80 | 125.2 |
| Ancient Convergence | desert | 16.70 | 17.70 | 19.60 | 125.2 |
| Ancient Convergence | highlands | 16.70 | 17.80 | 34.50 | 125.3 |
| Ancient Convergence | arctic | 16.60 | 18.00 | 35.00 | 125.9 |
| Ancient Convergence | wetlands | 16.60 | 17.90 | 34.20 | 126.4 |
| Eclipse Basin | forest | 16.60 | 17.70 | 18.10 | 130.1 |
| Eclipse Basin | desert | 16.60 | 17.90 | 18.60 | 130.2 |
| Eclipse Basin | highlands | 16.60 | 17.70 | 38.40 | 130.2 |
| Eclipse Basin | arctic | 16.60 | 18.00 | 38.10 | 130.9 |
| Eclipse Basin | wetlands | 16.70 | 17.80 | 39.70 | 130.9 |

**60 FPS tail gate — FAIL.** 0 of 25 scenes met p95 ≤ 16.67 ms over 2225 measured intervals.

| World | Slowest sampled biome by p95 | p95 ms |
| --- | --- | ---: |
| Verdant Reclamation | wetlands | 18.00 |
| Shattered Frontier | arctic | 18.00 |
| Ashfall Meridian | forest | 18.50 |
| Ancient Convergence | arctic | 18.00 |
| Eclipse Basin | arctic | 18.00 |

ZGE-22 measured a 19.3 ms p95 for its full Forest combat scenario. These survey samples exercise different workloads. They establish absolute frame-time performance in the five variations. A like-for-like regression comparison and sustained combat/streaming profiles remain open. Memory values are reported by Three.js and exclude the browser process heap and untracked GPU driver allocations.
