# ZekNova field and encounter audio

The gameplay loop still decides when an action succeeds. The officer and SCOUT animate and play their cues from these events. A chop lands 145 ms into the gesture, a mineral scan at 105 ms. Automatic harvesting leaves the officer free to aim. Visual debris uses one pool of 64 fragments and respects reduced motion.

The campaign mixer plays local files. It needs no account tokens or generation services during play. The music slider controls the streamed music, paired loops, skirmish pulse and victory phrases. The voice slider controls SCOUT. Headphone 3D sound enables HRTF on priority positional voices.

## Guardian score

The two local stems of each encounter share a tempo and start on the same Web Audio clock. Incoming attacks, injury and later phases raise the rhythmic layer. Breaking a guard reduces it. White Screecher streams a longer recording through a filter and gain controlled by the same intensity curve. Its two local stems cover a missing or stalled stream. The original ZekNova Awakens track covers encounters while stems load.

| Guardian | Track | Instrument or gesture |
| --- | --- | --- |
| Sunscar Colossus | Brass at High Noon | Low horn calls and uneven accents |
| Mire Siren | Under the Reeds | Sliding high voice in triple time |
| Stormback | Five Beats of Thunder | Electric arpeggio in five |
| Ancient Thornwarden | Heartwood | Short hollow wooden strikes |
| Obsidian Demon Knight | Obsidian Forge | Quick dissonant metallic attacks |
| Insect King | The Hive Stirs | Buzzing clusters in triple time |
| Archive Shade | Glass Memory | Sparse glass harmonics |
| Serephina | Chorus of the Canopy | Swelling stacked voices |
| Drowned Tremor | Below the Waterline | Slow, bending low tones |
| Max | Max’s Music Box | Repeating music box phrase |
| Sentinel Prime | The Last Circuit | Syncopated electronic sequence |
| White Screecher | Cry of the Frozen Reach | Orchestral recording with a local ice theme as backup |

## Sources

- Creative Claw generated the unedited SCOUT victory call in `assets/audio/performance/scout.victory.mp3` using ElevenLabs Sound v2, asset `df0877d7-69f5-4126-a17c-4073aa5f0ca2`.
- Suno generated [Cry of the Frozen Reach](https://suno.com/song/8b24d433-7a73-4e95-9837-dcdf74d916bf) on a Free account. The local file is `assets/audio/performance/white-screecher.mp3`. The [alternate arrangement](https://suno.com/song/604c2446-6ee5-452c-af7d-f99433aa7876) is a preview only. Commercial release rights have not been verified.
- The remaining performance bank uses seeded synthesis. Rebuild from the project root with `uv run --with numpy --with scipy scripts/audio/render-performance.py` and FFmpeg with libmp3lame installed. The generator leaves the two imported files alone. The older v1 bank has its own manifest and generator.

## Checks

Run `node --test tests/performance-audio.test.mjs tests/audio-mix.test.mjs tests/music-director.test.mjs` for catalog, score and mixing checks. Run `node scripts/audio/performance-browser.mjs` to use a disposable campaign and measure decoded audio from the live browser. The browser check needs Chromium, Playwright and PHP.
