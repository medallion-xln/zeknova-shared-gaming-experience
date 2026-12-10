import { gameEntity, validateGameProject, VOXEL_LIMIT, VOXEL_SIZE, VOXEL_TYPE, isVoxel } from '../../src/authoring/GameProject.js';
import { createTerrain3DHeightmap } from '../../src/authoring/Terrain3DHeightmap.js';

export function createVoxelTools({ state, refresh, editable, send, status, anchor }) {
  const tools = document.createElement('span');
  tools.className = 'voxel-tools';
  const mode = document.createElement('select');
  mode.setAttribute('aria-label', 'Voxel tool');
  for (const [value, label] of [['','Voxel tools'],['add','Place voxel'],['paint','Paint voxel'],['erase','Erase voxel']]) mode.add(new Option(label, value));
  const color = document.createElement('input');
  color.type = 'color';
  color.value = '#a77a55';
  color.setAttribute('aria-label', 'Voxel color');
  color.hidden = true;
  const help = document.createElement('span');
  help.textContent = '2 m grid';
  help.hidden = true;
  tools.append(mode, color, help);
  anchor.append(tools);
  const selectMode = () => {
    color.hidden = !['add','paint'].includes(mode.value);
    help.hidden = !mode.value;
    send('voxel-tool', { mode: mode.value });
  };
  mode.addEventListener('change', selectMode);
  return {
    open(enabled) {
      tools.hidden = !enabled;
      mode.value = '';
      selectMode();
    },
    reset() { mode.value = ''; selectMode(); },
    sync: selectMode,
    apply({ action, id, position }) {
      if (action !== mode.value) return;
      editable();
      if (action === 'add') {
        if (!Array.isArray(position) || position.length !== 3 || position.some((value, index) => !Number.isFinite(value) || Math.abs(value) > (index === 1 ? 60 : 88))) {
          throw new Error('Place voxels inside the playable world.');
        }
        const voxels = state.scene.entities().filter(isVoxel);
        if (voxels.some(entity => entity.components.transform.position.every((value, index) => Math.abs(value - position[index]) < .01))) return;
        if (voxels.length >= VOXEL_LIMIT) throw new Error(`This world allows up to ${VOXEL_LIMIT} voxel blocks.`);
        const cell = gameEntity({ name: 'Voxel block', kind: 'prop', type: VOXEL_TYPE, position, scale: [VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE], color: color.value });
        state.selection = state.scene.createEntity({ name: cell.name, components: cell.components }).id;
        state.selections = new Set([state.selection]);
        status('Voxel placed. Save the world to retain it.');
      } else {
        const entity = state.scene.findEntity(id);
        if (!entity || !isVoxel(entity) || entity.components.editor?.locked) return;
        if (action === 'paint') {
          state.scene.setComponent(id, 'zeknova', { ...entity.components.zeknova, color: color.value });
          status('Voxel painted.');
        } else if (action === 'erase') {
          state.scene.deleteEntity(id);
          status('Voxel erased.');
        }
      }
      refresh();
    },
  };
}

export function createTerrain3DTool({ ready, project, open, status, anchor }) {
  const button = document.createElement('button');
  button.textContent = 'Terrain3D heightmap';
  button.type = 'button';
  anchor.after(button);
  button.onclick = () => {
    if (!ready()) return status('Wait for the live world viewport.', true);
    const value = project();
    const current = value.metadata.game.terrain3d;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Import Terrain3D heightmap');
    const form = document.createElement('form');
    form.className = 'terrain3d-import';
    const title = document.createElement('h2');
    title.textContent = 'Terrain3D heightmap';
    const guidance = document.createElement('p');
    guidance.textContent = 'Choose a Terrain3D height export in .r16 or .raw format. Enter the exported dimensions and height range. X maps to east and Z maps to south.';
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = '.r16,.raw,application/octet-stream';
    file.setAttribute('aria-label', 'Terrain3D R16 file');
    file.required = true;
    const fields = [
      ['width','Width',current?.width ?? 256,2,513,1],
      ['height','Height',current?.height ?? 256,2,513,1],
      ['originX','Origin X (m)',current?.origin[0] ?? -128,-320,320,'any'],
      ['originZ','Origin Z (m)',current?.origin[1] ?? -128,-320,320,'any'],
      ['spacing','Vertex spacing (m)',current?.spacing ?? 1,.25,8,'any'],
      ['minHeight','Minimum height (m)',current?.minHeight ?? 0,-80,80,'any'],
      ['maxHeight','Maximum height (m)',current?.maxHeight ?? 20,-80,80,'any'],
    ];
    const inputs = {};
    form.append(title, guidance, file);
    for (const [key, name, initial, min, max, step] of fields) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      Object.assign(input, { type: 'number', value: initial, min, max, step, required: true });
      inputs[key] = input;
      label.append(name, input);
      form.append(label);
    }
    const feedback = document.createElement('p');
    feedback.setAttribute('role','status');
    const apply = document.createElement('button');
    apply.textContent = 'Apply heightmap';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove heightmap';
    remove.hidden = !current;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.onclick = () => dialog.close();
    form.onsubmit = async event => {
      event.preventDefault();
      try {
        apply.disabled = true;
        const settings = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key,input.valueAsNumber]));
        const { originX, originZ, ...metadata } = settings;
        const heightmapFile = file.files[0];
        if (heightmapFile.size !== metadata.width * metadata.height * 2) throw new Error('R16 file size does not match its dimensions.');
        value.metadata.game.terrain3d = createTerrain3DHeightmap(new Uint8Array(await heightmapFile.arrayBuffer()), { ...metadata, origin: [originX, originZ] });
        await open(validateGameProject(value));
        dialog.close();
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        apply.disabled = false;
      }
    };
    remove.onclick = async () => {
      try {
        delete value.metadata.game.terrain3d;
        await open(value);
        dialog.close();
      } catch (error) {
        feedback.textContent = error.message;
      }
    };
    form.append(feedback, apply, remove, cancel);
    dialog.append(form);
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.showModal();
  };
  return button;
}
