extends SceneTree

const SIZE := 256

func _initialize() -> void:
    bake.call_deferred()

func bake() -> void:
    var base := FileAccess.get_file_as_bytes("res://base.f32")
    var mask := FileAccess.get_file_as_bytes("res://sculpt-mask.f32")
    if base.size() != SIZE * SIZE * 4 or mask.size() != base.size():
        push_error("Run prepare-landscape.mjs before the Terrain3D bake.")
        quit(1)
        return
    var height_image := Image.create_from_data(SIZE, SIZE, false, Image.FORMAT_RF, base)
    var weights := mask.to_float32_array()
    var terrain := Terrain3D.new()
    terrain.region_size = SIZE
    root.add_child(terrain)
    terrain.data.import_images([height_image, null, null], Vector3.ZERO)
    if terrain.data.get_region_count() != 1:
        push_error("Terrain3D did not import the complete 256 m tile.")
        terrain.free()
        quit(1)
        return

    # These three passes act in Terrain3D data space. The mask preserves
    # streams, build plots, Guardian approaches and the world edge.
    var heights := base.to_float32_array()
    var profile: Dictionary = {}
    if FileAccess.file_exists("res://sculpt-profile.json"):
        profile = JSON.parse_string(FileAccess.get_file_as_string("res://sculpt-profile.json"))
    var grain := FastNoiseLite.new()
    grain.seed = int(profile.get("seed", 291))
    grain.frequency = float(profile.get("frequency", 0.055))
    var aspect := float(profile.get("aspect", 1.0))
    var relief := float(profile.get("relief", 0.42))
    var smoothing := float(profile.get("smoothing", 0.72))
    var terrace := float(profile.get("terrace", 0.7))
    var bench := float(profile.get("bench", 0.16))
    var changed := 0
    for z in range(1, SIZE - 1):
        for x in range(1, SIZE - 1):
            var at := z * SIZE + x
            var weight: float = weights[at]
            if weight <= 0.001:
                continue
            var current: float = heights[at]
            var neighbor_average: float = (heights[at - 1] + heights[at + 1] + heights[at - SIZE] + heights[at + SIZE]) * 0.25
            var terraces: float = clampf(round(current / terrace) * terrace - current, -bench, bench)
            var variation := (
                (neighbor_average - current) * smoothing
                + grain.get_noise_2d(x * aspect, z / aspect) * relief
                + terraces
            )
            terrain.data.set_height(Vector3(x, 0, z), current + variation * weight)
            changed += 1
    terrain.data.calc_height_range(true)
    var error := terrain.data.export_image("res://refined.r16", Terrain3DRegion.TYPE_HEIGHT)
    print("ZekNova Terrain3D bake: ", changed, " edited samples, result ", error_string(error))
    terrain.free()
    quit(error)
