# ZekNova Effekseer combat effects

Impact, explosion and Guardian effects use AndrewFM's CC0 contributions to Effekseer. The game selects their size, rate and tint through the runtime. The source archive contains the editable projects and textures. [Contributor and examples](https://effekseer.github.io/en/contributes/AndrewFM01/index.html) · [CC0 terms and distribution](https://effekseer.github.io/en/contribute.html#new)

| Game asset | AndrewFM project | Effect SHA-256 |
| --- | --- | --- |
| `impact.efk` | `hit_eff.efkproj` | `6ff44906eb9df9408e4a6848724da9c15dc0b4cf0c6a762ec517d5bac0bedeca` |
| `explosion.efk` | `boss_death.efkproj` | `21f42167e65ce640b8622e339bbe946e5bbaa649a9848bf9ddc4b92997781144` |
| `guardian.efk` | `actionLines_shockwave.efkproj` | `8afc0a5011bbc6c8285c5ab979cd3eaef8692b1e9763baef27916c1d6762a2f2` |

[Source archive](https://effekseer.github.io/contributes/AndrewFM01.zip), SHA-256 `da93677b441b527bc4b0cb4e87cf600d333714b49447997bf4ec6c26084e2038`. The runtime assets were exported with `EffekseerCore.Binary.Exporter` from Effekseer 1.80.8 using magnification 1. The runtime resolves dependencies from the adjacent `Texture` directory.

ZekNova draws these supplementary particles through a transparent WebGL 2 canvas aligned to the game camera. The canvas has its own depth buffer, so the supplemental particles can appear over intervening scenery. The main renderer still draws the combat cues and Guardian telegraphs with scene depth. Safe mode, Studio edit mode, a reduced-motion preference, and the `effekseer=0` query parameter bypass the overlay.
