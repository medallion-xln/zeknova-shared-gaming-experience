#!/usr/bin/env python3
"""ZGE-27-SCC commit series builder (read-only on the repository).

Reconstructs, for every file this milestone touched, the version that existed
before it ("L0", i.e. after ZGE-19..26 and the ZGE-27-CR work), then emits one
patch per logical commit and verifies that applying the series to L0 rebuilds
the current working tree byte for byte. Nothing is staged or committed.

Outputs:
  docs/engine/zge27-scc-release/patches/*.patch      text patches, in order
  docs/engine/zge27-scc-release/STAGED_FILE_MANIFEST.json
  artifacts/zge27/scc-release/snapshots/L0/...       pre-milestone versions (local)
"""
import hashlib, json, os, shutil, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'docs/engine/zge27-scc-release')
SNAP = os.path.join(ROOT, 'artifacts/zge27/scc-release/snapshots')
BASELINE = os.path.join(ROOT, 'artifacts/zge27/baseline')


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def sha(text):
    return hashlib.sha256(text.encode('utf-8') if isinstance(text, str) else text).hexdigest()


def undo(text, pairs, label):
    """Reverse edits: each (current, previous) must occur exactly once."""
    for current, previous in pairs:
        n = text.count(current)
        if n != 1:
            raise SystemExit(f'{label}: expected one occurrence, found {n}: {current[:80]!r}')
        text = text.replace(current, previous)
    return text


def cut_tail(text, marker, label):
    i = text.find(marker)
    if i < 0:
        raise SystemExit(f'{label}: marker missing: {marker[:60]!r}')
    return text[:i]


# ------------------------------------------------------------------ L0 builders
def l0_officer_scale(cur):
    return cut_tail(cur, '\n/**\n * Sprint applies to forward and sideways input.', 'OfficerScale') + ('' if cur.endswith('\n') else '')


def l0_character_motion(cur):
    return undo(cur, [(
        """    update(delta, { advancePlayback = true, playbackRate = 1 } = {}) {
      if (disposed || !Number.isFinite(delta) || delta < 0) return;
      advanceFade(delta);
      const rate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
      mixer.update(advancePlayback ? delta * rate : 0);""",
        """    update(delta, { advancePlayback = true } = {}) {
      if (disposed || !Number.isFinite(delta) || delta < 0) return;
      advanceFade(delta);
      mixer.update(advancePlayback ? delta : 0);""")], 'CharacterMotion')


def l0_authority_game(cur):
    return undo(cur, [
        ("import { createShoulderCamera } from '../game/ShoulderCamera.js';\nimport { canSprint } from '../game/OfficerScale.js';", "import { createShoulderCamera } from '../game/ShoulderCamera.js';"),
        ("const sprint = active && canSprint(c) && (direction.x !== 0 || direction.z !== 0);", "const sprint = active && c.sprint && (direction.x !== 0 || direction.z !== 0);"),
        ("createRemoteOfficerMotion(anchor, capsule, { walkSpeed: Number(layout?.speed) || undefined })", "createRemoteOfficerMotion(anchor, capsule)"),
    ], 'AuthorityGame')


def l0_remote_motion(cur):
    return undo(cur, [
        ("import { OFFICER_HEIGHT, OFFICER_WALK_SPEED } from '../game/OfficerScale.js';", "import { OFFICER_HEIGHT } from '../game/OfficerScale.js';"),
        ("/** walkSpeed is the authority layout's normal speed; stride and sprint state are relative to it. */\nexport function createRemoteOfficerMotion(anchor, capsule, { walkSpeed = OFFICER_WALK_SPEED } = {}) {", "export function createRemoteOfficerMotion(anchor, capsule) {"),
        ("""  let lease, motion, disposed = false, shotRemaining = 0, shotYaw = 0, state = 'idle';
  // The server publishes a player's velocity only when its inputs arrive. If that player
  // drops off the network the last velocity persists, so motion is also gated on the
  // replicated position actually changing.
  let lastX = null, lastZ = null, stillFor = 0;""", "  let lease, motion, disposed = false, shotRemaining = 0, shotYaw = 0, state = 'idle';"),
        ("""      const down = player.hp === 0;
      const x = Number(player.x ?? 0), z = Number(player.z ?? 0);
      stillFor = lastX !== null && Math.hypot(x - lastX, z - lastZ) < 1e-4 ? stillFor + dt : 0;
      lastX = x; lastZ = z;
      const stale = stillFor > .35;
      const speed = stale ? 0 : Math.hypot(player.vx ?? 0, player.vz ?? 0);
      const moving = !down && speed > .12;""", """      const down = player.hp === 0;
      const moving = !down && Math.hypot(player.vx ?? 0, player.vz ?? 0) > .12;"""),
        ("""      // Match stride to accepted replica speed so a sprinting teammate does not slide.
      motion?.update(dt, { advancePlayback: moving, playbackRate: Math.max(.28, Math.min(1.65, speed / walkSpeed)) });
      state = down ? 'down' : firing ? 'fire' : moving ? (speed > walkSpeed * 1.2 ? 'sprint' : 'walk') : 'idle';""", """      motion?.update(dt, { advancePlayback: moving });
      state = down ? 'down' : firing ? 'fire' : moving ? 'walk' : 'idle';"""),
        ("    get status() { return { rigged: Boolean(motion), state, cycle: motion?.state.phase ?? null, staleVelocity: stillFor > .35 }; },", "    get status() { return { rigged: Boolean(motion), state, cycle: motion?.state.phase ?? null }; },"),
    ], 'RemoteOfficerMotion')


def l0_main(cur):
    return undo(cur, [("""    if (globalThis.ZekNovaGame?.buildings && new URLSearchParams(location.search).get('buildingModels') !== '0') {
      // Blender-built construction models; the procedural set remains the fallback (?buildingModels=0).
      const { installBuildingModels } = await import('./game/construction/BuildingModels.js');
      installBuildingModels(globalThis.ZekNovaGame);
    }
""", "")], 'main')


RANGE_PAIRS = [
    ("import { WEAPON_RANGES } from '../src/game/WeaponProfiles.js';\n", ''),
    ('damage:3,range:WEAPON_RANGES.voidsting,', 'damage:3,range:38,'),
    ('damage:5,range:WEAPON_RANGES.singularity,', 'damage:5,range:42,'),
    ('damage:7,range:WEAPON_RANGES.thunderclaw,', 'damage:7,range:44,'),
]


def l0_ranges(cur, label):
    return undo(cur, RANGE_PAIRS, label)


def l0_provenance(cur):
    data = json.loads(cur)
    c = data['compatibility']
    before = c.pop('beforeZge27')
    c['sha256'], c['shippingSha256'] = before['source'], before['shipping']
    sentence = ' ZGE-27 replaces the inline officer weapon ranges with an import of src/game/WeaponProfiles.js (values unchanged: 38/42/44 m).'
    if sentence not in data['policy']:
        raise SystemExit('provenance: ZGE-27 policy sentence missing')
    data['policy'] = data['policy'].replace(sentence, '')
    return json.dumps(data, indent=2) + '\n'


RPD_BLOCK = ("""// ZGE-27-SCC.2: forget objects that left the scene. Restoring their original
    // flags on dispose is meaningless once they are gone, and a strong Map entry kept
    // every removed mesh (effects, projectiles, buildings) and its geometry alive.
    for(const object of this.original.keys()){if(!object?.isObject3D)continue;let node=object;while(node&&node!==scene)node=node.parent;if(!node)this.original.delete(object)}
    """, '')


def head_version(rel):
    return subprocess.run(['git', '-C', ROOT, 'show', f'HEAD:{rel}'], check=True, capture_output=True, text=True).stdout


def l0_authority_test(cur):
    return cut_tail(cur, "\ntest('ZGE-27: the server owns sprint speed", 'authority.test')


CSS_NEW = """.officer-aim {position:fixed;left:50%;top:50%;width:7px;height:7px;border:1px solid white;border-radius:100%;box-shadow:0 0 6px #020708;pointer-events:none;z-index:1700;transform:translate(-50%,-50%);transition:width .08s,height .08s,border-color .08s;}
.officer-aim.locked {width:15px;height:15px;border:2px solid #ff4d4d;box-shadow:0 0 8px #ff4d4d,0 0 6px #020708;}"""
CSS_OLD = """.officer-aim {position:fixed;left:50%;top:50%;width:7px;height:7px;border:1px solid white;border-radius:100%;box-shadow:0 0 6px #020708;pointer-events:none;z-index:1700;}"""

OP_AIM_OLD_BLOCK = """  game.findHostileWeaponTarget=function(range){
    if(!aim)return nativeTarget.call(this,range);
    const forward=heading(),cameraOrigin=this.camera.position;
    let best=null,closest=range;
    for(const e of this.enemies){
      const u=e.userData;
      if(!e.visible||u.health<=0||u.hostile===false||u.guardian||(u.enemyType==='burrower'&&u.roleState!=='emerged'))continue;
      targetVector.copy(e.position);targetVector.y+=u.isMissionBoss?2.2:1.3;targetVector.sub(cameraOrigin);
      const depth=targetVector.dot(forward);
      if(depth<0||depth>=closest)continue;
      const radius=u.isMissionBoss?Number(u.collisionRadius??3.4):Math.min(1.65,Number(u.collisionRadius??.7)+.3);
      if(targetVector.lengthSq()-depth*depth<radius*radius){best=e;closest=depth;}
    }
    return best;
  };"""


def op_baseline_to_l0(baseline):
    """Reverse the original (pre-ZGE-27) aim-assist fix on the baseline backup."""
    start = baseline.index('  // Body extents are measured once per model; skinned bounds are costly per frame.')
    end = baseline.index('  game.officerMuzzle=()=>{')
    text = baseline[:start] + OP_AIM_OLD_BLOCK + '\n' + baseline[end:]
    return undo(text, [
        ("import { createShoulderCamera } from './ShoulderCamera.js';\nimport { isHostileTarget, pickAimTarget } from './AimAssist.js';", "import { createShoulderCamera } from './ShoulderCamera.js';"),
        ("const viewDirection=new Vector3();", "const viewDirection=new Vector3(),targetVector=new Vector3();"),
        ("const BUILD_AXIS_OFFSET = 32;\n// Mirrors zkWeaponProfiles ranges in the combat segment; used for reticle feedback only.\nconst WEAPON_RANGE = { voidsting: 38, singularity: 42, thunderclaw: 44 };", "const BUILD_AXIS_OFFSET = 32;"),
        ("""    // Reticle turns hot whenever a shot fired now would lock and land.
    cursor.classList.toggle('locked',aim&&!!aimCandidate(WEAPON_RANGE[game.weaponState?.equipped]??38,began));
""", ""),
    ], 'OfficerPresentation baseline->L0')


SPRINT_OP = [
    ("  OFFICER_GRAVITY, OFFICER_HEIGHT, OFFICER_JUMP_SPEED, OFFICER_MUZZLE_HEIGHT, OFFICER_RADIUS,\n} from './OfficerScale.js';",
     "  OFFICER_GRAVITY, OFFICER_HEIGHT, OFFICER_JUMP_SPEED, OFFICER_MUZZLE_HEIGHT, OFFICER_RADIUS, canSprint,\n} from './OfficerScale.js';"),
    ("    const movement=nativeUpdate.call(this,dt,terrain,forward,enabled,traverse);\n",
     """    // The native step owns speed and stamina; hide Shift from it while backpedalling.
    const sprintHeld=this.controls.sprint;
    if(sprintHeld&&!canSprint(this.controls))this.controls.sprint=false;
    let movement;
    try{movement=nativeUpdate.call(this,dt,terrain,forward,enabled,traverse);}
    finally{this.controls.sprint=sprintHeld;}
"""),
]


def forward(text, pairs, label):
    for previous, current in pairs:
        if text.count(previous) != 1:
            raise SystemExit(f'{label}: forward edit anchor missing: {previous[:60]!r}')
        text = text.replace(previous, current)
    return text


# ------------------------------------------------------------------ main
def main():
    files = {}
    cur = {p: read(p) for p in [
        'src/game/OfficerScale.js', 'src/game/animation/CharacterMotion.js', 'src/multiplayer/AuthorityGame.js',
        'src/multiplayer/RemoteOfficerMotion.js', 'src/main.js', 'assets/index-02987539.js',
        'src/runtime-reconstructed/compat/segments/05-legacy-bridge-and-combat.js',
        'src/runtime-reconstructed/provenance.json', 'tests/authority.test.mjs', 'assets/experience.css',
        'src/game/RenderPerformanceDirector.js', 'src/game/RenderModelRegistry.js',
        'src/game/OfficerPresentation.js', 'src/game/AimAssist.js', 'tests/aim-assist.test.mjs',
        'artifacts/runtime-reconstruction/index-reconstructed.js']}
    base_op = open(os.path.join(BASELINE, 'src/game/OfficerPresentation.js'), encoding='utf-8').read()
    base_aim = open(os.path.join(BASELINE, 'src/game/AimAssist.js'), encoding='utf-8').read()
    base_test = open(os.path.join(BASELINE, 'tests/aim-assist.test.mjs'), encoding='utf-8').read()
    base_sums = dict(line.split()[::-1] for line in open(os.path.join(BASELINE, 'SHA256SUMS')))
    for rel, text in [('src/game/OfficerPresentation.js', base_op), ('src/game/AimAssist.js', base_aim), ('tests/aim-assist.test.mjs', base_test)]:
        assert sha(text) == base_sums[rel], f'baseline copy corrupted: {rel}'

    # L0: pre-milestone versions
    L0 = {
        'src/game/OfficerScale.js': l0_officer_scale(cur['src/game/OfficerScale.js']),
        'src/game/animation/CharacterMotion.js': l0_character_motion(cur['src/game/animation/CharacterMotion.js']),
        'src/multiplayer/AuthorityGame.js': l0_authority_game(cur['src/multiplayer/AuthorityGame.js']),
        'src/multiplayer/RemoteOfficerMotion.js': l0_remote_motion(cur['src/multiplayer/RemoteOfficerMotion.js']),
        'src/main.js': l0_main(cur['src/main.js']),
        'assets/index-02987539.js': l0_ranges(cur['assets/index-02987539.js'], 'bundle'),
        'src/runtime-reconstructed/compat/segments/05-legacy-bridge-and-combat.js': l0_ranges(cur['src/runtime-reconstructed/compat/segments/05-legacy-bridge-and-combat.js'], 'segment05'),
        'src/runtime-reconstructed/provenance.json': l0_provenance(cur['src/runtime-reconstructed/provenance.json']),
        'tests/authority.test.mjs': l0_authority_test(cur['tests/authority.test.mjs']),
        'assets/experience.css': undo(cur['assets/experience.css'], [(CSS_NEW, CSS_OLD)], 'css'),
        'src/game/OfficerPresentation.js': op_baseline_to_l0(base_op),
        'src/game/RenderPerformanceDirector.js': undo(cur['src/game/RenderPerformanceDirector.js'], [RPD_BLOCK], 'RenderPerformanceDirector'),
    }
    head_rmr = head_version('src/game/RenderModelRegistry.js')
    L0['src/game/RenderModelRegistry.js'] = head_rmr  # unchanged since HEAD; listed so the base check covers it
    # Candidate artifact is derived: concatenation of segments (only segment 05 differs).
    build = json.loads(read('src/runtime-reconstructed/runtime-build.json'))
    segs = [L0[s] if s in L0 else read(s) for s in build['compatibility']['segments']]
    L0[build['compatibility']['output']] = ''.join(segs)
    if ''.join(read(s) for s in build['compatibility']['segments']) != cur[build['compatibility']['output']]:
        raise SystemExit('current candidate artifact is not the concatenation of current segments')

    # Hash gates: pre-milestone provenance must describe the pre-milestone bundle/candidate.
    prov0 = json.loads(L0['src/runtime-reconstructed/provenance.json'])['compatibility']
    assert sha(L0['assets/index-02987539.js']) == prov0['shippingSha256'], 'L0 bundle does not match pre-milestone shipping hash'
    assert sha(L0[build['compatibility']['output']]) == prov0['sha256'], 'L0 candidate does not match pre-milestone source hash'

    # Intermediate layers for files touched by more than one commit.
    op_A0 = base_op
    op_sprint = forward(op_A0, SPRINT_OP, 'OfficerPresentation sprint')
    commits = [
        ('A0-aim-assist', 'Aim assist: body-edge cone, lock retention and centred reticle', {
            'src/game/AimAssist.js': (None, base_aim), 'tests/aim-assist.test.mjs': (None, base_test),
            'src/game/OfficerPresentation.js': (L0['src/game/OfficerPresentation.js'], op_A0),
            'assets/experience.css': (L0['assets/experience.css'], cur['assets/experience.css'])}),
        ('C1-sprint', 'ZGE-27-SCC: Shift sprint without backpedal sprint, speed-matched remote stride, stale-velocity guard', {
            'src/game/OfficerScale.js': (L0['src/game/OfficerScale.js'], cur['src/game/OfficerScale.js']),
            'src/game/animation/CharacterMotion.js': (L0['src/game/animation/CharacterMotion.js'], cur['src/game/animation/CharacterMotion.js']),
            'src/multiplayer/AuthorityGame.js': (L0['src/multiplayer/AuthorityGame.js'], cur['src/multiplayer/AuthorityGame.js']),
            'src/multiplayer/RemoteOfficerMotion.js': (L0['src/multiplayer/RemoteOfficerMotion.js'], cur['src/multiplayer/RemoteOfficerMotion.js']),
            'src/game/OfficerPresentation.js': (op_A0, op_sprint)}),
        ('C2-construction', 'ZGE-27-SCC: Blender-built construction buildings with collision, LOD and persistence-safe swap', {
            'src/game/construction/BuildingModels.js': (None, read('src/game/construction/BuildingModels.js')),
            'src/game/construction/buildingGeometry.js': (None, read('src/game/construction/buildingGeometry.js')),
            'src/main.js': (L0['src/main.js'], cur['src/main.js']),
            'assets/source-art/buildings/zge27_kit.py': (None, read('assets/source-art/buildings/zge27_kit.py')),
            'assets/source-art/buildings/zge27_designs.py': (None, read('assets/source-art/buildings/zge27_designs.py')),
            'assets/source-art/buildings/export-report.json': (None, read('assets/source-art/buildings/export-report.json')),
            'assets/source-art/buildings/export_all.py': (None, read('assets/source-art/buildings/export_all.py')),
            'assets/source-art/buildings/EXPORT_PINS.json': (None, read('assets/source-art/buildings/EXPORT_PINS.json'))}),
        ('C3-aiming', 'ZGE-27-SCC: line of fire (terrain, buildings, trunks), single-source weapon ranges, lineage re-pin', {
            'src/game/WeaponProfiles.js': (None, read('src/game/WeaponProfiles.js')),
            'src/game/AimAssist.js': (base_aim, cur['src/game/AimAssist.js']),
            'src/game/OfficerPresentation.js': (op_sprint, cur['src/game/OfficerPresentation.js']),
            'assets/index-02987539.js': (L0['assets/index-02987539.js'], cur['assets/index-02987539.js']),
            'src/runtime-reconstructed/compat/segments/05-legacy-bridge-and-combat.js': (L0['src/runtime-reconstructed/compat/segments/05-legacy-bridge-and-combat.js'], cur['src/runtime-reconstructed/compat/segments/05-legacy-bridge-and-combat.js']),
            build['compatibility']['output']: (L0[build['compatibility']['output']], cur[build['compatibility']['output']]),
            'src/runtime-reconstructed/provenance.json': (L0['src/runtime-reconstructed/provenance.json'], cur['src/runtime-reconstructed/provenance.json'])}),
        ('C4-stability', 'ZGE-27-SCC: release despawned actors from render registries (heap and GPU retention fix)', {
            'src/game/RenderPerformanceDirector.js': (L0['src/game/RenderPerformanceDirector.js'], cur['src/game/RenderPerformanceDirector.js']),
            'src/game/RenderModelRegistry.js': (head_rmr, cur['src/game/RenderModelRegistry.js'])}),
        ('C5-tests', 'ZGE-27-SCC: aim, cover, construction, sprint, render-lifecycle and server sprint-exploit tests', {
            'tests/aim-assist.test.mjs': (base_test, cur['tests/aim-assist.test.mjs']),
            'tests/zge27-construction-sprint.test.mjs': (None, read('tests/zge27-construction-sprint.test.mjs')),
            'tests/zge27-render-lifecycle.test.mjs': (None, read('tests/zge27-render-lifecycle.test.mjs')),
            'tests/authority.test.mjs': (L0['tests/authority.test.mjs'], cur['tests/authority.test.mjs'])}),
    ]
    docs = ['docs/engine/ZGE_27_INDEX.md', 'docs/engine/ZGE_27_SCC_SPRINT_CONSTRUCTION_COMBAT.md', 'docs/engine/ZGE_27_SCC_BUILDING_MANIFEST.json']
    if os.path.exists(os.path.join(ROOT, 'docs/engine/ZGE_27_SCC_RELEASE_CLOSURE.md')):
        docs.append('docs/engine/ZGE_27_SCC_RELEASE_CLOSURE.md')
    for d in ['docs/engine/evidence/zge27-scc', 'scripts/zge27-scc-probes']:
        for name in sorted(os.listdir(os.path.join(ROOT, d))):
            p = os.path.join(d, name)
            if os.path.isfile(os.path.join(ROOT, p)) and not name.endswith('.png'):
                docs.append(p)
    commits.append(('C6-docs', 'ZGE-27-SCC: reports, building manifest, evidence and reproducible probes', {p: (None, read(p)) for p in docs}))
    binaries = sorted(['assets/models/buildings/' + n for n in os.listdir(os.path.join(ROOT, 'assets/models/buildings')) if n.endswith('.glb')]
                      + ['assets/source-art/buildings/zeknova-buildings-zge27.blend']
                      + ['docs/engine/evidence/zge27-scc/' + n for n in os.listdir(os.path.join(ROOT, 'docs/engine/evidence/zge27-scc')) if n.endswith('.png')])

    # Write snapshots and patches; verify the series in a scratch repository.
    shutil.rmtree(os.path.join(SNAP, 'L0'), ignore_errors=True)
    for rel, text in L0.items():
        path = os.path.join(SNAP, 'L0', rel); os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, 'w', encoding='utf-8').write(text)
    patch_dir = os.path.join(OUT, 'patches'); shutil.rmtree(patch_dir, ignore_errors=True); os.makedirs(patch_dir)
    scratch = tempfile.mkdtemp(prefix='zge27-scc-series-')
    git = lambda *a: subprocess.run(['git', '-C', scratch, *a], check=True, capture_output=True, text=True).stdout
    git('init', '-q'); git('config', 'user.email', 'series@example.invalid'); git('config', 'user.name', 'series')
    for rel, text in L0.items():
        path = os.path.join(scratch, rel); os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'w', encoding='utf-8').write(text)
    git('add', '-A'); git('commit', '-qm', 'L0 (pre ZGE-27-SCC)')
    manifest = {'schema': 'zge27-scc.staged-manifest.v1', 'head': subprocess.run(['git', '-C', ROOT, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip(),
                'prerequisite': 'A commit containing the ZGE-19..26 and ZGE-27-CR working tree, with the L0 versions of the shared files listed below (artifacts/zge27/scc-release/snapshots/L0).',
                'sharedFilesL0': {rel: sha(text) for rel, text in sorted(L0.items())}, 'commits': [], 'binaries': {}}
    for index, (name, subject, changes) in enumerate(commits, 1):
        for rel, (before, after) in changes.items():
            path = os.path.join(scratch, rel); os.makedirs(os.path.dirname(path), exist_ok=True)
            current = open(path, encoding='utf-8').read() if os.path.exists(path) else None
            if current != before:
                raise SystemExit(f'{name}: {rel} does not match the expected starting state')
            open(path, 'w', encoding='utf-8').write(after)
        git('add', '-A')
        patch = git('diff', '--cached', '--full-index')
        open(os.path.join(patch_dir, f'{index:02d}-{name}.patch'), 'w', encoding='utf-8').write(patch)
        git('commit', '-qm', subject)
        manifest['commits'].append({'order': index, 'id': name, 'subject': subject, 'patch': f'patches/{index:02d}-{name}.patch',
                                    'patchSha256': sha(patch), 'files': {rel: {'kind': 'add' if before is None else 'modify', 'finalSha256': sha(after)} for rel, (before, after) in changes.items()}})
    for rel in binaries:
        data = open(os.path.join(ROOT, rel), 'rb').read()
        manifest['binaries'][rel] = {'sha256': sha(data), 'bytes': len(data), 'commit': 'C6-docs' if rel.endswith('.png') else 'C2-construction'}
    # Replay check: apply every patch to a fresh L0 tree and compare with the working tree.
    replay = tempfile.mkdtemp(prefix='zge27-scc-replay-')
    rgit = lambda *a: subprocess.run(['git', '-C', replay, *a], check=True, capture_output=True, text=True)
    rgit('init', '-q')
    for rel, text in L0.items():
        path = os.path.join(replay, rel); os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'w', encoding='utf-8').write(text)
    for c in manifest['commits']:
        rgit('apply', '--whitespace=nowarn', os.path.join(OUT, c['patch']))
    mismatches = []
    for c in manifest['commits']:
        for rel, info in c['files'].items():
            if sha(open(os.path.join(replay, rel), encoding='utf-8').read()) != sha(read(rel)):
                mismatches.append(rel)
    manifest['replayVerified'] = not mismatches
    manifest['replayMismatches'] = sorted(set(mismatches))
    json.dump(manifest, open(os.path.join(OUT, 'STAGED_FILE_MANIFEST.json'), 'w'), indent=2)
    print(json.dumps({'commits': [(c['id'], len(c['files'])) for c in manifest['commits']], 'binaries': len(binaries),
                      'replayVerified': manifest['replayVerified'], 'mismatches': manifest['replayMismatches']}, indent=1))
    shutil.rmtree(scratch); shutil.rmtree(replay)


if __name__ == '__main__':
    main()
