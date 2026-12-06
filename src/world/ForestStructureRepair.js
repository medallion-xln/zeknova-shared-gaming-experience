/** Restore the recorded maximum, with a fallback for legacy 100-health subjects. */
export function forestStructureHealthAfterRepair(health, maxHealth) {
  const maximum = Number(maxHealth);
  if (Number.isFinite(maximum) && maximum > 0) return maximum;
  const current = Number(health);
  return Number.isFinite(current) ? Math.max(100, current) : 100;
}
