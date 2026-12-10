import { Quaternion, Vector3 } from '../../../assets/vendor/three.module.min.js';

export const SEREPHINA_PHASE_CUES = Object.freeze(['Resonance', 'Rising Chorus', 'Full Canticle']);

export function serephinaClips(clips) {
  const resonance = clips.find(clip => clip.name === SEREPHINA_PHASE_CUES[0]);
  if (!resonance) throw new Error('Serephina is missing the Resonance clip');
  const localX = new Vector3(1, 0, 0);
  const localZ = new Vector3(0, 0, 1);
  const authored = new Quaternion(), flourish = new Quaternion(), turn = new Quaternion();
  const variants = [
    { name: SEREPHINA_PHASE_CUES[1], pace: .90, arm: -.16, forearm: .28, head: .10 },
    { name: SEREPHINA_PHASE_CUES[2], pace: 1.08, arm: .23, forearm: -.31, head: -.13 },
  ];
  const extra = variants.map(({ name, pace, arm, forearm, head }) => {
    const clip = resonance.clone();
    clip.name = name;
    const accents = { 'ArmL.quaternion': arm, 'ForearmL.quaternion': forearm, 'Head.quaternion': head };
    for (const track of clip.tracks) {
      const amplitude = accents[track.name];
      if (amplitude && track.getValueSize() === 4) {
        for (let frame = 0; frame < track.times.length; frame++) {
          const phase = track.times[frame] / resonance.duration;
          const strength = Math.sin(Math.PI * phase) ** 2;
          const index = frame * 4;
          authored.fromArray(track.values, index);
          flourish.setFromAxisAngle(localX, amplitude * strength);
          turn.setFromAxisAngle(localZ, amplitude * .30 * strength * Math.sin(2 * Math.PI * phase));
          authored.multiply(flourish).multiply(turn).normalize().toArray(track.values, index);
        }
      }
      track.scale(pace);
    }
    clip.duration = resonance.duration * pace;
    return clip;
  });
  // Preserve the staff-hand and lower-body keys across all three cast phrases.
  return [...clips, ...extra];
}
