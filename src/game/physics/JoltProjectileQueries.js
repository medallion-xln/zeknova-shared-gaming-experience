const MAX_BODIES = 512;
const MAX_SWEEP_SHAPES = 16;
const LAYER = 0;
let runtime;

export async function loadJoltProjectileQueries() {
  runtime ??= import("../../../node_modules/jolt-physics/dist/jolt-physics.wasm.js")
    .then(({ default: initJolt }) => initJolt())
    .catch((error) => { runtime = undefined; throw error; });
  return new JoltProjectileQueries(await runtime);
}

// The game supplies kinematic poses. Jolt owns the spatial index and computes
// the first contact of each swept sphere against those shapes.
export class JoltProjectileQueries {
  constructor(jolt) {
    this.jolt = jolt;
    const layers = new jolt.ObjectLayerPairFilterTable(1);
    layers.EnableCollision(LAYER, LAYER);
    const broadPhase = new jolt.BroadPhaseLayerInterfaceTable(1, 1);
    const layer = new jolt.BroadPhaseLayer(0);
    broadPhase.MapObjectToBroadPhaseLayer(LAYER, layer);
    jolt.destroy(layer);
    const settings = new jolt.JoltSettings();
    settings.mMaxBodies = MAX_BODIES;
    settings.mMaxBodyPairs = MAX_BODIES;
    settings.mMaxContactConstraints = MAX_BODIES;
    settings.mObjectLayerPairFilter = layers;
    settings.mBroadPhaseLayerInterface = broadPhase;
    settings.mObjectVsBroadPhaseLayerFilter = new jolt.ObjectVsBroadPhaseLayerFilterTable(broadPhase, 1, layers, 1);
    // JoltInterface takes ownership of the three layer interfaces.
    this.engine = new jolt.JoltInterface(settings);
    jolt.destroy(settings);
    const physics = this.engine.GetPhysicsSystem();
    this.bodies = physics.GetBodyInterface();
    this.query = physics.GetNarrowPhaseQuery();
    this.broadPhaseFilter = new jolt.BroadPhaseLayerFilter();
    this.layerFilter = new jolt.ObjectLayerFilter();
    this.bodyFilter = new jolt.BodyFilter();
    this.shapeFilter = new jolt.ShapeFilter();
    this.castSettings = new jolt.ShapeCastSettings();
    this.castSettings.mReturnDeepestPoint = true;
    this.collector = new jolt.CastShapeAllHitCollisionCollector();
    this.position = new jolt.RVec3(0, 0, 0);
    this.origin = new jolt.RVec3(0, 0, 0);
    this.rotation = new jolt.Quat(0, 0, 0, 1);
    this.direction = new jolt.Vec3(0, 0, 0);
    this.scale = new jolt.Vec3(1, 1, 1);
    this.transform = new jolt.RMat44();
    this.transform.SetRotation(jolt.Mat44.prototype.sIdentity());
    this.transform.SetTranslation(this.position);
    this.entries = new Map();
    this.byNativeId = new Map();
    this.sweepShapes = new Map();
    this.sweeps = 0;
  }

  removeBody(body) {
    const entry = this.entries.get(body);
    if (!entry) return;
    this.bodies.RemoveBody(entry.id);
    this.bodies.DestroyBody(entry.id);
    this.entries.delete(body);
    this.byNativeId.delete(entry.key);
  }

  sync(bodies) {
    const present = new Set();
    for (const body of bodies) {
      if (body.tier === "T4") continue;
      const { kind, radius, halfHeight } = body.shape;
      if (kind !== "capsule" || !Number.isFinite(radius) || radius <= 0
        || !Number.isFinite(halfHeight) || halfHeight <= 0
        || ![body.position.x, body.position.y, body.position.z].every(Number.isFinite)) return false;
      present.add(body);
      if (present.size > MAX_BODIES) return false;
    }
    for (const body of this.entries.keys()) if (!present.has(body)) this.removeBody(body);
    const { jolt } = this;
    for (const body of present) {
      const { x, y, z } = body.position;
      let entry = this.entries.get(body);
      if (!entry) {
        this.position.Set(x, y, z);
        const shape = new jolt.CapsuleShape(body.shape.halfHeight, body.shape.radius);
        const settings = new jolt.BodyCreationSettings(shape, this.position, this.rotation, jolt.EMotionType_Kinematic, LAYER);
        // The creation settings and body hold references to the shape.
        let nativeBody;
        try {
          nativeBody = this.bodies.CreateBody(settings);
        } finally {
          jolt.destroy(settings);
        }
        if (!jolt.getPointer(nativeBody)) return false;
        const id = nativeBody.GetID();
        this.bodies.AddBody(id, jolt.EActivation_DontActivate);
        const key = id.GetIndexAndSequenceNumber();
        entry = { id, key, x, y, z };
        this.entries.set(body, entry);
        this.byNativeId.set(key, body);
      } else if (entry.x !== x || entry.y !== y || entry.z !== z) {
        this.position.Set(x, y, z);
        this.bodies.SetPosition(entry.id, this.position, jolt.EActivation_DontActivate);
        Object.assign(entry, { x, y, z });
      }
    }
    return true;
  }

  sweep(start, end, radius, filter) {
    if (!Number.isFinite(radius) || radius <= 0 || ![
      start.x, start.y, start.z, end.x, end.y, end.z,
    ].every(Number.isFinite)) return null;
    const { jolt } = this;
    let shape = this.sweepShapes.get(radius);
    if (!shape) {
      if (this.sweepShapes.size >= MAX_SWEEP_SHAPES) {
        const [oldRadius, oldShape] = this.sweepShapes.entries().next().value;
        this.sweepShapes.delete(oldRadius);
        jolt.destroy(oldShape);
      }
      shape = new jolt.SphereShape(radius);
      this.sweepShapes.set(radius, shape);
    }
    const dx = end.x - start.x, dy = end.y - start.y, dz = end.z - start.z;
    this.direction.Set(dx, dy, dz);
    this.position.Set(start.x, start.y, start.z);
    this.transform.SetTranslation(this.position);
    const cast = new jolt.RShapeCast(shape, this.scale, this.transform, this.direction);
    this.collector.Reset();
    try {
      this.query.CastShape(cast, this.castSettings, this.origin, this.collector,
        this.broadPhaseFilter, this.layerFilter, this.bodyFilter, this.shapeFilter);
      this.sweeps++;
      const hits = [];
      const results = this.collector.mHits;
      for (let i = 0; i < results.size(); i++) {
        const result = results.at(i);
        const body = this.byNativeId.get(result.mBodyID2.GetIndexAndSequenceNumber());
        if (!body || !filter(body)) continue;
        const fraction = Math.min(1, Math.max(0, result.mFraction));
        const axis = result.mPenetrationAxis;
        const x = axis.GetX(), y = axis.GetY(), z = axis.GetZ();
        const length = Math.hypot(x, y, z) || 1;
        hits.push({
          body, fraction,
          point: { x: start.x + dx * fraction, y: start.y + dy * fraction, z: start.z + dz * fraction },
          normal: { x: -x / length, y: -y / length, z: -z / length },
        });
      }
      return hits.sort((a, b) => a.fraction - b.fraction || a.body.id.localeCompare(b.body.id));
    } finally {
      jolt.destroy(cast);
    }
  }

  dispose() {
    if (!this.engine) return;
    for (const body of this.entries.keys()) this.removeBody(body);
    for (const shape of this.sweepShapes.values()) this.jolt.destroy(shape);
    this.sweepShapes.clear();
    for (const object of [this.collector, this.castSettings, this.shapeFilter, this.bodyFilter,
      this.layerFilter, this.broadPhaseFilter, this.transform, this.scale, this.direction,
      this.rotation, this.origin, this.position, this.engine]) this.jolt.destroy(object);
    this.engine = null;
  }
}
