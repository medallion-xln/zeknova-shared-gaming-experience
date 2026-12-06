// Bind once, before creating the officer or recovering pending writes.
// Never update the binding on heartbeat or conflict: a new generation needs a new world.
export async function bindWorldGeneration(team) {
  const fetchWorld = window.fetch.bind(window);
  const response = await fetchWorld('./api/save.php?team=' + encodeURIComponent(team), {cache:'no-store'});
  if (!response.ok) throw Error('Cannot load the shared world generation.');
  // The loopback static launcher has no team store or PHP writes.
  if (response.headers.get('X-ZekNova-Storage') === 'browser-only' &&
      ['localhost','127.0.0.1','[::1]'].includes(location.hostname)) return;
  const {generation} = await response.json();
  if (!/^[a-f0-9]{32}$/.test(generation ?? '')) throw Error('The server requires a compatible shared-world release.');
  globalThis.ZekNovaWorldGeneration = generation;
  window.fetch = async (resource, options = {}) => {
    const url = new URL(resource instanceof Request ? resource.url : resource, location.href);
    if (url.origin !== location.origin || !/\/api\/(save|reset|multiplayer|progression|ai-advisor)\.php$/.test(url.pathname))
      return fetchWorld(resource, options);
    const headers = new Headers(options.headers ?? (resource instanceof Request ? resource.headers : undefined));
    headers.set('X-ZekNova-Generation', generation);
    const result = await fetchWorld(resource, {...options, headers});
    if (result.status === 412) {
      // Drop this runtime, including its input queues, before the next handshake.
      location.reload();
    }
    return result;
  };
}
