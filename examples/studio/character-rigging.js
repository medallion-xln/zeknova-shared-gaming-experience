import * as T from '../../assets/vendor/three.module.min.js';
import { clone } from '../../assets/vendor/SkeletonUtils.js';
import { AssetService } from '../../packages/assets/src/AssetService.js';
import { createThreeGLTFLoaderType } from '../../packages/assets/src/threeAssetService.js';
import { createCharacterMotion } from '../../src/game/animation/CharacterMotion.js';
import { rotationClip } from '../../src/game/animation/MotionClips.js';
import { createOfficerGrounding } from '../../src/game/animation/OfficerGrounding.js';
import { bindPose } from '../../src/game/animation/PoseLayer.js';

const inventoryUrl = new URL('../../docs/engine/evidence/zge26-rigging/character-inventory.json', import.meta.url);
const rootUrl = new URL('../../', import.meta.url);

export function mountCharacterRigging({ host, projectId }) {
  const panel = document.createElement('details');
  panel.className = 'character-rigging';
  panel.innerHTML = '<summary>Character rigging</summary>'
    + '<label>Character <select aria-label="Rig character"></select></label>'
    + '<p data-rig-status role="status"></p>'
    + '<p data-rig-coverage></p>'
    + '<label>Clip <select aria-label="Rig base clip"></select></label>'
    + '<label>Transition to <select aria-label="Rig cue clip"></select></label>'
    + '<label>View <select aria-label="Rig view"><option value="three-quarter">Three-quarter</option><option value="front">Front</option><option value="side">Side</option><option value="rear">Rear</option></select></label>'
    + '<label>Playback speed <input type="range" aria-label="Rig playback speed" min="0.25" max="2" step="0.25" value="1"></label>'
    + '<div class="rig-controls"><button type="button">Play transition</button>'
    + '<label><input type="checkbox" checked> Skeleton</label>'
    + '<label><input type="checkbox" data-rig-guides> Sockets, feet and collider</label>'
    + '<label><input type="checkbox"> Compare raw playback</label></div>'
    + '<canvas aria-label="Character animation preview" width="480" height="320"></canvas>'
    + '<label>Joint or pivot <select aria-label="Rig joint"></select></label>'
    + '<output></output><p data-rig-detail></p>';
  host.append(panel);
  let inventory, renderer, loader, service, lease, original, candidate, rawMixer, motion, rawClips = [];
  let left, right, camera, frameId = 0, lastTime, disposed = false, request = 0;
  let contactPreview;
  const [character, base, cue, view, joint] = panel.querySelectorAll('select');
  const [speed, skeletonToggle, guidesToggle, comparisonToggle] = panel.querySelectorAll('input');
  const [button] = panel.querySelectorAll('button');
  const status = panel.querySelector('[data-rig-status]');
  const detail = panel.querySelector('[data-rig-detail]');
  const coverage = panel.querySelector('[data-rig-coverage]');
  const rotation = panel.querySelector('output');
  const canvas = panel.querySelector('canvas');
  const panelKey = () => 'zge26-rig-preview:' + (projectId() ?? 'default');
  const graphics = new Map();
  const containers = new Set();
  let dimensions = '';
  const viewPositions = {
    'three-quarter': [2.2, 1.25, 3.6], front: [0, .45, 3.6], side: [3.6, .45, 0], rear: [0, .45, -3.6],
  };
  function replaceOptions(select, options) {
    select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
  }
  function saved() {
    try { return JSON.parse(localStorage.getItem(panelKey()) ?? '{}'); }
    catch { return {}; }
  }
  function remember() {
    try {
      localStorage.setItem(panelKey(), JSON.stringify({
        character: character.value, base: base.value, cue: cue.value,
        skeleton: skeletonToggle.checked, compare: comparisonToggle.checked,
        guides: guidesToggle.checked, view: view.value, speed: speed.value, joint: joint.value,
      }));
    } catch {}
  }
  function viewport() {
    if (renderer) return;
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setClearColor(0x131a24);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    camera = new T.PerspectiveCamera(36, 1, .01, 500);
    const createScene = () => {
      const scene = new T.Scene();
      scene.add(new T.HemisphereLight(0xe2efff, 0x536074, 2.8));
      const key = new T.DirectionalLight(0xffe4c1, 2.4);
      key.position.set(3, 5, 4);
      scene.add(key);
      return scene;
    };
    left = createScene();
    right = createScene();
    loader = createThreeGLTFLoaderType({ getRenderer: () => renderer });
    service = new AssetService({ baseURL: rootUrl.href });
    service.register('gltf', loader.type);
  }
  function releaseModel() {
    motion?.dispose();
    rawMixer?.stopAllAction();
    if (original && rawMixer) rawMixer.uncacheRoot(original);
    for (const helper of graphics.keys()) {
      helper.removeFromParent();
      if (helper.dispose) helper.dispose();
      else { helper.geometry.dispose(); helper.material.dispose(); }
    }
    graphics.clear();
    contactPreview?.pose.restore();
    contactPreview = null;
    const skeletons = new Set();
    for (const model of [original, candidate]) {
      model?.traverse(node => { if (node.isSkinnedMesh) skeletons.add(node.skeleton); });
      model?.removeFromParent();
    }
    for (const skeleton of skeletons) skeleton.dispose();
    original = candidate = rawMixer = motion = null;
    rawClips = [];
    lease?.release();
    lease = null;
  }
  function viewModel(model, scene) {
    model.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(model, true);
    if (box.isEmpty()) throw new Error('This asset has no visible geometry');
    const size = box.getSize(new T.Vector3());
    const scale = 1.6 / Math.max(size.x, size.y, size.z, .01);
    const center = box.getCenter(new T.Vector3());
    const group = new T.Group();
    const centering = new T.Group();
    centering.position.copy(center).negate();
    centering.add(model);
    group.add(centering);
    group.scale.setScalar(scale);
    scene.add(group);
    containers.add(group);
    return { group, ground: (box.min.y - center.y) * scale, height: size.y * scale };
  }
  // Model containers include the normalization transform. Remove them with
  // the model so repeated previews retain a bounded number of scene nodes.
  function detachContainers() {
    for (const stage of containers) stage.removeFromParent();
    containers.clear();
  }
  function rawPlay(name) {
    const clip = rawClips.find(item => item.name === name);
    if (!clip || !rawMixer) return;
    rawMixer.stopAllAction();
    rawMixer.clipAction(clip).reset().play();
    rawMixer.update(0);
  }
  function loop(time) {
    if (disposed || !panel.open || !renderer) return;
    const dt = lastTime === undefined ? 0 : Math.min((time - lastTime) / 1000, .05);
    lastTime = time;
    const step = dt * Number(speed.value);
    contactPreview?.pose.restore();
    motion?.update(step);
    const compare = comparisonToggle.checked;
    if (compare) rawMixer?.update(step);
    for (const [helper, kind] of graphics) helper.visible = kind === 'skeleton' ? skeletonToggle.checked : guidesToggle.checked;
    if (contactPreview) {
      const { grounding, origin, forward, markers } = contactPreview;
      const supported = /walk|run|idle/i.test(base.value) && !motion?.state.cue;
      const feet = grounding.update({ dt, actorPosition: origin, forward, sampleGround: () => origin.y,
        grounded: supported, moving: /walk|run/i.test(base.value) });
      for (const [index, marker] of markers.entries()) {
        marker.visible = Boolean(guidesToggle.checked && feet[index]?.planted);
        if (marker.visible) marker.position.set(...feet[index].target);
      }
      canvas.dataset.plantedFeet = String(feet.filter(foot => foot.planted).length);
    } else delete canvas.dataset.plantedFeet;
    const bone = candidate?.getObjectByName(joint.value);
    const value = bone ? 'Local XYZ · ' + [bone.rotation.x, bone.rotation.y, bone.rotation.z]
      .map(value => (value * 180 / Math.PI).toFixed(1) + '°').join(' / ') : '';
    if (rotation.textContent !== value) rotation.textContent = value;
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    const size = `${width}×${height}`;
    if (size !== dimensions) { renderer.setSize(width, height, false); dimensions = size; }
    const split = compare ? Math.floor(width / 2) : width;
    renderer.setScissorTest(true);
    const render = (scene, x, w) => {
      renderer.setViewport(x, 0, w, height);
      renderer.setScissor(x, 0, w, height);
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    render(right, compare ? split : 0, compare ? width - split : width);
    if (compare) render(left, 0, split);
    frameId = requestAnimationFrame(loop);
  }
  function setView() {
    camera?.position.set(...viewPositions[view.value]);
    camera?.lookAt(0, 0, 0);
  }
  function addGuides(model, stage, record, scene) {
    const axes = (name, size) => {
      const attachment = model.getObjectByName(name);
      if (!attachment) return;
      // Match the normalized preview size even for centimetre-scale joint nodes.
      const scale = attachment.getWorldScale(new T.Vector3()).length() / Math.sqrt(3);
      if (scale <= 0) return;
      const axis = new T.AxesHelper(size / scale);
      axis.visible = false;
      attachment.add(axis);
      graphics.set(axis, 'guide');
    };
    if (record.category === 'officer') {
      for (const name of ['RightHand', 'LeftHand', 'LeftFoot', 'RightFoot']) axes(name, .11);
      const { heightMeters, colliderRadiusMeters } = inventory.officerBounds;
      const scale = stage.height / heightMeters;
      const radius = colliderRadiusMeters * scale;
      const capsule = new T.Mesh(new T.CapsuleGeometry(radius, stage.height - 2 * radius, 5, 10),
        new T.MeshBasicMaterial({ color: 0x73c7cd, wireframe: true, transparent: true, opacity: .4 }));
      capsule.position.y = stage.ground + stage.height / 2;
      capsule.visible = false;
      scene.add(capsule);
      graphics.set(capsule, 'guide');
    }
    for (const name of ['ZGE muzzle', 'ZGE support grip', 'ZGE barrel base']) axes(name, .13);
  }
  function previewContacts(stage) {
    const pose = bindPose(candidate);
    const grounding = createOfficerGrounding(candidate, pose);
    if (!grounding) return;
    const markers = [0x52e9d4, 0xffbc74].map(color => {
      const marker = new T.Mesh(new T.SphereGeometry(.024, 8, 6), new T.MeshBasicMaterial({ color, depthTest: false }));
      marker.visible = false;
      right.add(marker);
      graphics.set(marker, 'contact');
      return marker;
    });
    contactPreview = { pose, grounding, markers, origin: new T.Vector3(0, stage.ground, 0), forward: new T.Vector3(0, 0, 1) };
  }
  async function loadAnimations(record, model, token) {
    const clips = [...model.animations];
    const unavailable = [];
    for (const companion of record.companionClips ?? []) {
      if (token !== request) break;
      if (clips.some(clip => clip.name === companion.name)) continue;
      let animationLease;
      try {
        animationLease = await service.acquire(companion.path, { type: 'gltf', owner: 'studio-rig-clip', retries: 0 });
        const source = animationLease.value.animations.find(clip => clip.name === companion.name);
        const clip = rotationClip(source);
        if (!(clip?.duration > 0 && clip.duration < 30 && clip.tracks.length && clip.tracks.every(track =>
          track.validate() && T.PropertyBinding.findNode(model.scene, T.PropertyBinding.parseTrackName(track.name).nodeName)))) {
          throw new Error('Clip does not bind to this rig');
        }
        clips.push(clip);
      } catch {
        unavailable.push(companion.action ?? companion.name);
      } finally {
        animationLease?.release();
      }
    }
    return { clips, unavailable };
  }
  async function select(record, preferences = {}) {
    const token = ++request;
    detachContainers();
    releaseModel();
    replaceOptions(base, []);
    replaceOptions(cue, []);
    replaceOptions(joint, []);
    status.textContent = record.name + ' · ' + record.rigStatus.replaceAll('_', ' ').toLowerCase();
    const gaps = record.actionsWithoutExactFileId ?? [];
    detail.textContent = [record.remediation, gaps.length && `Missing authored actions · ${gaps.join(', ')}`].filter(Boolean).join(' ');
    if (!record.model) {
      status.textContent += ' · procedural runtime representation';
      button.disabled = true;
      return;
    }
    let acquired;
    try { acquired = await service.acquire(record.model, { type: 'gltf', owner: 'studio-rig-inspector', retries: 0 }); }
    catch (error) { if (token !== request) return; throw error; }
    const { clips, unavailable } = await loadAnimations(record, acquired.value, token);
    if (disposed || token !== request) {
      acquired.release();
      return;
    }
    lease = acquired;
    try {
      original = clone(lease.value.scene);
      candidate = clone(lease.value.scene);
      for (const model of [original, candidate]) model.traverse(node => {
        if (node.isSkinnedMesh) node.frustumCulled = false;
      });
      setView();
      rawClips = clips;
      const safety = ['officer', 'support', 'enemy', 'npc', 'network'].includes(record.category);
      const layeredClips = safety ? clips.map(rotationClip).filter(clip => clip.tracks.length) : clips;
      const names = layeredClips.map(clip => [clip.name, clip.name]);
      replaceOptions(base, names);
      replaceOptions(cue, names);
      if (names.some(([name]) => name === preferences.base)) base.value = preferences.base;
      if (names.some(([name]) => name === preferences.cue)) cue.value = preferences.cue;
      else cue.selectedIndex = Math.min(1, names.length - 1);
      button.disabled = !names.length;
      if (names.length) {
        rawMixer = new T.AnimationMixer(original);
        rawPlay(base.value);
        motion = createCharacterMotion(candidate, layeredClips);
        motion.setBase(base.value);
        motion.update(0);
      }
      const before = viewModel(original, left);
      const after = viewModel(candidate, right);
      if (record.category === 'officer') previewContacts(after);
      const joints = [];
      const animated = new Set(layeredClips.flatMap(clip =>
        clip.tracks.map(track => T.PropertyBinding.parseTrackName(track.name).nodeName)));
      candidate.traverse(node => {
        if (node.isBone || animated.has(node.name)) {
          const chain = [];
          for (let part = node; part && part !== candidate; part = part.parent) chain.unshift(part.name || '(unnamed)');
          joints.push([node.name, chain.join(' / ')]);
        }
      });
      replaceOptions(joint, joints);
      if (joints.some(([name]) => name === preferences.joint)) joint.value = preferences.joint;
      for (const [model, stage, scene] of [[original, before, left], [candidate, after, right]]) {
        addGuides(model, stage, record, scene);
        if (!joints.length) continue;
        const helper = new T.SkeletonHelper(model);
        if (helper.bones.length) {
          scene.add(helper);
          graphics.set(helper, 'skeleton');
        } else helper.dispose();
      }
      status.textContent += ' · ' + joints.length + ' joints or animated pivots · ' + lease.value.animations.length + ' embedded clips';
      if (names.length > lease.value.animations.length) status.textContent += ` · ${names.length - lease.value.animations.length} companion clips`;
      if (unavailable.length) status.textContent += ' · Incompatible companions · ' + unavailable.join(', ');
      const asset = Object.values(inventory.assets).find(item => item.path === record.model);
      if (asset?.warnings?.length) status.textContent += ' · ' + asset.warnings.join(', ');
      if (comparisonToggle.checked) status.textContent += ' · raw left / layered right';
    } catch (error) {
      detachContainers();
      releaseModel();
      throw error;
    }
  }
  async function safely(task) {
    try { await task(); }
    catch (error) { if (!disposed) status.textContent = error.message; }
  }
  panel.ontoggle = () => {
    if (!panel.open) {
      cancelAnimationFrame(frameId);
      ++request;
      detachContainers();
      releaseModel();
      lastTime = undefined;
      return;
    }
    void safely(async () => {
      viewport();
      if (!inventory) {
        const response = await fetch(inventoryUrl);
        if (!response.ok) throw new Error('Character inventory could not load');
        inventory = await response.json();
      }
      if (disposed || !panel.open) return;
      const preferences = saved();
      replaceOptions(character, inventory.characters.map(item => [item.id, item.name]));
      const gaps = inventory.characters.filter(record => record.actionsWithoutExactFileId?.length).length;
      coverage.textContent = `${inventory.characters.length} roster entries · ${gaps} with authored action gaps`;
      const preferred = inventory.characters.find(item => item.id === preferences.character) ?? inventory.characters[0];
      character.value = preferred.id;
      skeletonToggle.checked = preferences.skeleton ?? true;
      comparisonToggle.checked = preferences.compare ?? false;
      guidesToggle.checked = preferences.guides ?? false;
      view.value = viewPositions[preferences.view] ? preferences.view : 'three-quarter';
      speed.value = preferences.speed ?? '1';
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(loop);
      await select(preferred, preferences);
    });
  };
  character.onchange = () => void safely(async () => {
    await select(inventory.characters.find(item => item.id === character.value));
    remember();
  });
  base.onchange = () => { motion?.setBase(base.value); rawPlay(base.value); remember(); };
  cue.onchange = remember;
  joint.onchange = remember;
  view.onchange = () => { setView(); remember(); };
  speed.onchange = remember;
  skeletonToggle.onchange = remember;
  guidesToggle.onchange = remember;
  comparisonToggle.onchange = remember;
  button.onclick = () => { motion?.playCue(cue.value); if (comparisonToggle.checked) rawPlay(cue.value); };
  return { dispose() {
    disposed = true;
    ++request;
    cancelAnimationFrame(frameId);
    detachContainers();
    releaseModel();
    service?.dispose();
    loader?.dispose();
    renderer?.dispose();
  } };
}
