import { init, NavMeshQuery } from "recast-navigation";
import { generateSoloNavMesh } from "recast-navigation/generators";

const meshSettings = {
  cs: 0.5,
  ch: 0.2,
  walkableSlopeAngle: 42,
  walkableHeight: 8,
  walkableClimb: 2,
  walkableRadius: 2,
  minRegionArea: 8,
};

export async function createRecastMesh({ positions, indices }) {
  await init();
  const result = generateSoloNavMesh(positions, indices, meshSettings);
  if (!result.success) throw new Error(result.error);
  const { navMesh } = result;
  let query;
  try {
    query = new NavMeshQuery(navMesh, { maxNodes: 4096 });
  } catch (error) {
    navMesh.destroy();
    throw error;
  }

  return {
    path(start, goal) {
      const from = query.findNearestPoly(start, { halfExtents: { x: 2, y: 3, z: 2 } });
      const to = query.findNearestPoly(goal, { halfExtents: { x: 6, y: 4, z: 6 } });
      if (!from.success || !to.success || !from.nearestRef || !to.nearestRef) return [];
      const corridor = query.findPath(from.nearestRef, to.nearestRef, from.nearestPoint, to.nearestPoint);
      try {
        // Detour can report success with a partial corridor on the near side of a river.
        if (!corridor.success || !corridor.polys.size
          || corridor.polys.get(corridor.polys.size - 1) !== to.nearestRef) return [];
        const route = query.findStraightPath(from.nearestPoint, to.nearestPoint, corridor.polys);
        try {
          if (!route.success) return [];
          return Array.from({ length: route.straightPathCount }, (_, index) => {
            const i = index * 3;
            return { x: route.straightPath.get(i), y: route.straightPath.get(i + 1), z: route.straightPath.get(i + 2) };
          });
        } finally {
          route.straightPath.destroy();
          route.straightPathFlags.destroy();
          route.straightPathRefs.destroy();
        }
      } finally {
        corridor.polys.destroy();
      }
    },
    dispose() {
      query.destroy();
      navMesh.destroy();
    },
  };
}
