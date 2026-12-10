import bpy, addon_utils
addon_utils.enable("blender_mcp", default_set=True, persistent=True)
def _go():
    try:
        bpy.context.scene.blendermcp_auto_start_server = True
        bpy.ops.blendermcp.start_server()
        print("ZGE27: blender mcp server start requested")
    except Exception as e:
        print("ZGE27: start failed", e); return 1.0
    return None
bpy.app.timers.register(_go, first_interval=2.0)
