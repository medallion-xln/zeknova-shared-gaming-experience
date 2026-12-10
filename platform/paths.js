/** Resolve app links from the module location, including /zeknova/ installs. */
export const applicationBase = new URL('../', import.meta.url);
export function applicationPath(path, base = applicationBase) {
  const url = new URL(String(path).replace(/^\//, ''), base);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) throw new TypeError('Link must remain inside the application');
  return url.pathname + url.search + url.hash;
}
