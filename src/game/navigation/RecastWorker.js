import { createRecastMesh } from "./RecastMesh.js";

let mesh, generation;
self.onmessage = async ({ data }) => {
  if (data.type === "build") {
    try {
      const next = await createRecastMesh(data.surface);
      mesh?.dispose();
      mesh = next;
      generation = data.generation;
      self.postMessage({ type: "built", generation });
    } catch (error) {
      self.postMessage({ type: "error", generation: data.generation, message: error.message });
    }
  } else if (data.type === "route" && mesh && data.generation === generation) {
    let path = [];
    try {
      path = mesh.path(data.start, data.goal);
    } catch {}
    self.postMessage({ type: "route", generation, id: data.id, path });
  }
};
