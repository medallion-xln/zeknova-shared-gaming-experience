function towards(value, target, dt, rate) {
  return value + (target - value) * (1 - Math.exp(-dt * rate));
}

export function poseJuggernaut(pose, cue, native, impact, dt) {
  const preparing = native === 'telegraph' || native === 'brace';
  const committed = native === 'charge' || native === 'slam';
  cue.brace = towards(cue.brace ?? 0, Number(preparing), dt, 8);
  cue.drive = towards(cue.drive ?? 0, Number(committed), dt, 11);
  cue.recover = towards(cue.recover ?? 0, Number(native === 'recover'), dt, 4.5);
  const { brace, drive, recover } = cue;
  pose.rotate('Spine02', .12 * brace + .18 * drive + .08 * recover);
  pose.rotate('Spine', .07 * drive + .19 * impact);
  pose.rotate('Head', -.15 * brace - .1 * drive);
  pose.rotate('LeftArm', -.22 * brace - .25 * drive - .31 * impact, 0, -.10 * brace);
  pose.rotate('RightArm', -.22 * brace - .25 * drive - .31 * impact, 0, .10 * brace);
  pose.rotate('LeftLeg', .24 * brace + .12 * recover);
  pose.rotate('RightLeg', .24 * brace + .12 * recover);
}

export function poseBurrower(pose, cue, native, impact, dt) {
  cue.rise = towards(cue.rise ?? 0, Number(native === 'emerged'), dt, native === 'emerged' ? 8 : 5.5);
  pose.rotate('Spine', -.13 * cue.rise + .14 * impact);
  pose.rotate('Jaw', .32 * impact);
  pose.rotate('Tail', -.2 * cue.rise - .19 * impact);
  pose.rotate('LeftForeArm', -.28 * impact, 0, -.10 * cue.rise);
  pose.rotate('RightForeArm', -.28 * impact, 0, .10 * cue.rise);
}
