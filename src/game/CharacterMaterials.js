// The older scanned rigs export their entire colour atlas as a white emission
// mask with glTF's default metalness of one. Preserve authored emissive inlays
// and metallic/roughness maps, and let the scanned suit respond to scene light.
export function lightScannedMaterial(material) {
  if (material?.name !== 'Material_1' || !material.map || !material.emissiveMap ||
      material.emissiveMap.source !== material.map.source || material.metalnessMap ||
      material.roughnessMap || material.metalness !== 1) return;
  material.emissiveIntensity = .08;
  material.metalness = .16;
  material.roughness = .58;
  material.specularColor?.setRGB(1,1,1);
}
