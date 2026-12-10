# Terrain3D landscapes and voxel tools

## Play the refined stage drafts

Run `npm run dev` and open World Library from the platform home page. Choose **Open in Studio** on a world below, then choose **Play ZekNova** to start an isolated playtest of its saved draft. The direct Studio route is `/examples/studio/?world=<world-id>`. Add `&renderer=webgl` to select hardware WebGL on a supported browser.

| World | Studio draft | Terrain and approach markers |
| --- | ---: | --- |
| Ancient Convergence | 7 | Weathered ridges and ochre-capped processional stones |
| Ashfall Meridian | 6 | Softened terrace breaks and copper-capped kiln brick |
| Eclipse Basin | 6 | Rounded basin flanks and turquoise tide markers |
| Shattered Frontier | 6 | Directional relief along fault escarpments and amber survey cairns |
| Verdant Reclamation | 7 | A second pass over the existing sculpt and lichen-colored stone markers |

Each draft has one three-block marker per biome on the dry shoulder of a Guardian approach. The roads, waterlines, build plots, and Guardian entry points retain their original layouts. Regular play and pinned multiplayer worlds use published revision 5.

## Import a landscape

Use Terrain3D inside Godot to edit the height field. Export the **Height** map as `.r16` or `.raw`. Record the exported dimensions and the minimum and maximum heights printed by the Terrain3D importer. In Studio, choose **Terrain3D heightmap**, select that file, and enter its dimensions, height range, origin, and vertex spacing. Rows increase along Z and columns increase along X. A 256 × 256 export centered in ZekNova typically uses origin X = -128, origin Z = -128 and one meter per sample.

Apply the heightmap to preview it, then choose **Save**. The map travels with the project JSON and survives reopen, export, and playtest. **Remove heightmap** returns the world to its source terrain and can be saved as another edit. Imported edges blend across the outer three samples. Keep roads and water levels compatible with the world layout. Studio imports the height field, while the browser uses ZekNova's terrain materials and water surfaces. Supported inputs contain 2–513 samples per side.

The Verdant bake smooths slopes, adds subtle relief to unstructured terrain, and refines terrace edges. The mask preserves waterways, approach roads, authored resource paths, and the world edge. The export is 256 × 256, one meter per sample, with a normalized range of -2 to 18 meters. [Terrain3D import and export guide](https://github.com/TokisanGames/Terrain3D/blob/v1.0.2-stable/doc/docs/import_export.md)

## Build with voxels

The **Voxel tool** selector is in the Studio viewport. **Place voxel** snaps a 2 m block to terrain or attaches it to the clicked face of an existing block. **Paint voxel** applies the selected color. **Erase voxel** removes a block. Press Escape to return to ordinary selection. The toolbar and keyboard undo and redo controls apply to voxel edits. A project can contain up to 512 authored voxels.

Use the standard inspector to adjust a block's transform after placement. Grounded voxels follow the landscape. Solid voxels participate in the native terrain obstacle query used by the officer and navigation. This makes them suitable for barriers, structures, and cover footprints in an authored scene. The heightmap remains the walking surface and supports no excavated caves. Studio playtests use their own save state.

## Regenerate a stage heightmap

Install [Godot 4.4.1](https://github.com/godotengine/godot/releases/tag/4.4.1-stable) and download [Terrain3D v1.0.2](https://github.com/TokisanGames/Terrain3D/releases/tag/v1.0.2-stable). Create a scratch Godot project using the Compatibility renderer and place the release's `addons/terrain_3d` directory inside it. From the ZekNova project directory, provide the scratch project as the output directory.

```sh
node scripts/terrain3d/prepare-landscape.mjs games/zeknova/worlds/zeknova-verdant-reclamation.world.php /path/to/godot-project 6 --stage
cp scripts/terrain3d/bake-landscape.gd /path/to/godot-project/
godot --headless --path /path/to/godot-project --editor --import
godot --headless --path /path/to/godot-project -s res://bake-landscape.gd
```

The project imports the selected landscape into Terrain3D, applies its world-specific slope and relief settings, and writes `refined.r16` through the native Terrain3D exporter. Supply the world record and revision 5 for the other four stages. The exports are in `assets/terrain3d/` with the suffix `-stage.r16`. Use the height range printed by the exporter when importing. Reproducing Verdant's original revision 6 bake uses revision 5 and omits `--stage`.

Run the authoring regression and browser smoke with:

```sh
node --test tests/terrain3d-voxel.test.mjs
node scripts/terrain3d/studio-smoke.mjs
node scripts/terrain3d/draft-smoke.mjs
```
