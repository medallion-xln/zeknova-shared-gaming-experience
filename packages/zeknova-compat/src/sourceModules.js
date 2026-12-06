/** Legacy UMD contracts publish globals; complete each dependency before its consumer. */
export async function loadOrderedModules(paths, importModule) {
  const entries = [];
  for (const path of paths) entries.push([path, await importModule(path)]);
  return entries;
}
