import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, weld, reorder, prune, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const doc = await io.read(process.argv[2]);
await doc.transform(dedup(),weld(),quantize({quantizePosition:14,quantizeNormal:8,quantizeColor:8}),prune({keepAttributes:true}),reorder({encoder:MeshoptEncoder}));
doc.createExtension(EXTMeshoptCompression).setRequired(true);
await io.write('assets/models/environment/zek-world/planet-kit.glb',doc);
