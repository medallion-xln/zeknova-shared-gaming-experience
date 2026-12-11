// Software WebGL (CI's SwiftShader) compiles each new shader program on the
// page's main thread, one to two seconds apiece. Entering a new camera view
// can need a dozen at once, freezing the page while they compile. These
// helpers let a browser check wait until compilation has stopped, rather
// than racing it with a fixed timeout.
export async function countShaderCompiles(context) {
  await context.addInitScript(() => {
    globalThis.__zkShaderLinks = 0;
    for (const api of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) {
      const link = api?.prototype?.linkProgram;
      if (!link) continue;
      api.prototype.linkProgram = function (program) { globalThis.__zkShaderLinks++; return link.call(this, program); };
    }
  });
}

// Resolves once no shader program has been linked for `quietMs`. Fails if
// that does not happen within `capMs`.
export async function waitForRendererSettled(page, { quietMs = 5000, capMs = 240000 } = {}) {
  const started = Date.now();
  let last = await page.evaluate(() => globalThis.__zkShaderLinks ?? 0), since = Date.now();
  while (Date.now() - since < quietMs) {
    if (Date.now() - started > capMs) throw new Error(`renderer kept compiling shaders for ${capMs} ms`);
    await page.waitForTimeout(500);
    const now = await page.evaluate(() => globalThis.__zkShaderLinks ?? 0);
    if (now !== last) { last = now; since = Date.now(); }
  }
}
