# ZGE-26 long-session stability

The browser ran the marked Verdant patrol stress workload for 30.00 minutes. Native AI, periodic movement, firing, officer animation, terrain and camera stayed enabled. The harness sampled the Chromium renderer using the DevTools Protocol.

The main renderer stayed visible. It recorded 107780 frame intervals and 7 browser long tasks. Headless WebGPU ran at 59.88 FPS on average. Its timing incorporates parallel repository and browser regression load.

Sampled JS heap ranged from 49.15 to 86.20 MB. The browser reported 1–1 live documents and 211–232 JS event listeners. The raw trace includes entity counts and the number of enemies with loaded skeletal models. Per-controller lifetime and garbage-collection attribution remain open.

The CDP heap moved from 57.84 MB at startup to 64.99 MB at the last sample and fell repeatedly between those times. Active actors ranged from 9–11. The native defeat count increased by 2.

Consecutive visit navigation recorded 6/6 entries in the same browser tab. The separate two-officer expedition exercised disconnect, reconnect and PHP restart mid-fight. Independent 30-minute guardian and two-officer stress cycles, per-controller lifetime attribution and broader leak qualification remain open.

[Sustained raw patrol results](evidence/zge26/long-patrol-0.json) · [World switches](evidence/zge26/world-switches.json) · [Reconnect evidence](evidence/zge26/forest-expedition.json)
