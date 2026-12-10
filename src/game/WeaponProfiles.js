/**
 * ZGE-27: single source for officer weapon ranges (metres).
 *
 * Consumed by the combat runtime (assets/index-02987539.js zkWeaponProfiles,
 * mirrored in the reconstructed combat segment) for target acquisition and by
 * OfficerPresentation for crosshair lock feedback, so the reticle can only turn
 * red at a distance the weapon will actually engage.
 */
export const WEAPON_RANGES = Object.freeze({ voidsting: 38, singularity: 42, thunderclaw: 44 });

export function weaponRange(id) {
  return WEAPON_RANGES[id] ?? WEAPON_RANGES.voidsting;
}
