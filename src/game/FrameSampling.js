/** Frame-time evidence excludes paused/background tabs and retains real stalls. */
export function activeFrameDuration(previous, now, { hidden = false, paused = false } = {}) {
  if (hidden || paused || previous === null || !Number.isFinite(previous) || !Number.isFinite(now) || now < previous) return null;
  return now - previous;
}
