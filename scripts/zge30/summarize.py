# ZGE-30: compact summary of a certify-<rank>-<renderer>.json file.
import json, sys
d = json.load(open(sys.argv[1])); S = d['sections']
print('==', d['rank'], d.get('renderer'), 'installed', d.get('installed'), 'pageErrors', len(d['log']['pageErrors']), 'consoleErrors', len(d['log']['errors']), 'failure', d.get('failure'))
mv = S.get('movement', {})
if 'failure' in mv: print('movement FAIL', mv['failure'][:300])
for k, v in mv.items():
    if isinstance(v, dict): print(f"  {k:12s} h={v['maxHeightFrac']} hOpq={v.get('maxHeightFracOpaque')} aim={v['maxAimOverlap']} aimOpq={v.get('maxAimOverlapOpaque')} camHead={v.get('minCamHead')} mir={v.get('mirrored')} grd={v.get('guarded')} camD={v['minCamDist']} a={v['minAlpha']} lag={v['maxSlotLagM']} clr={v['minClearanceFromOfficerM']} rate={v['maxYawRate']} flips={v['rateSignFlips']} headErr={v['travelHeadingErrDegEnd']} modes={v['modes']}")
t = S.get('tracking', {})
if t: print('  tracking', json.dumps({k: {kk: vv for kk, vv in v.items() if kk != 'staged'} for k, v in t.items()}) if 'failure' not in t else t['failure'][:300])
for k in ('superHit', 'superKill', 'superNoTarget', 'superPeaceful', 'superCover', 'superDeathInterrupt'):
    v = S.get(k)
    if not v: continue
    if 'failure' in v or 'skipped' in v: print(' ', k, v); continue
    L = v['post']['cannon']['last'] or {}
    print(f"  {k}: h {v['h0']}->{v['h1']}->{v['h2']} behind={v.get('behindHealth')} alive={v.get('alive')} phases={v['phases']} beamFrames={v['beamFrames']} stray={v.get('strayVisibleFrames')} angle={v['beamMaxAngularChangeDeg']} originShift={v.get('beamMaxOriginShiftM')} lockDrift={v['lockedYawDriftDeg']} beamMs={v['beamVisibleMs']} total={v['totalMs']} vfxEnd={v['vfxInSceneAtEnd']}")
    print(f"     last: target={L.get('target')} cover={L.get('cover')}@{L.get('coverDistance')} len={L.get('length')} hits={[(h['type'], h['before'], h['after']) for h in L.get('hits', [])]} barrel={L.get('barrelErrorDeg')} yawErr={L.get('yawErrorDeg')} muzzleOff={L.get('muzzleFromCenter')} impact={L.get('impact', {}) and L['impact'].get('kind')}")
    print(f"     audio slots={v['post']['slots']} voices {v['pre']['voices']}->{v['post']['voices']} vfx={v['post']['vfx']} geo {v['pre']['geometries']}->{v['post']['geometries']} tex {v['pre']['textures']}->{v['post']['textures']} gauge={v['post'].get('gauge')}")
    if k == 'superDeathInterrupt': print('     respawn', v.get('respawn'), 'deathLog', v.get('deathLog'))
for k in ('superCaptainUnchanged', 'superNativeUnchanged', 'interior', 'superScreenshot'):
    if k in S: print(' ', k, json.dumps(S[k])[:400])
