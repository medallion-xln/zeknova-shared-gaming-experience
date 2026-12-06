const MOUSE_SENSITIVITY = .004;
const KEY_TURN_SPEED = 2.4;
const leftKeys = ['ArrowLeft', 'KeyJ'];
const rightKeys = ['ArrowRight', 'KeyL'];
const turnKeys = new Set([...leftKeys, ...rightKeys]);
const isHorizontalArrow = code => code === 'ArrowLeft' || code === 'ArrowRight';

export function bindShoulderLook(canvas, { enabled, onTurn, onAim = () => {}, onFire = () => {} }) {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const held = new Set();
  let drag;

  function stopDrag() {
    if (!drag) return;
    const { id } = drag;
    drag = undefined;
    if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    onAim(false);
  }

  function cancel() {
    stopDrag();
    held.clear();
  }

  canvas.addEventListener('contextmenu', event => {
    if (enabled()) event.preventDefault();
  }, options);
  canvas.addEventListener('pointerdown', event => {
    if (drag || !enabled() || (event.button !== 1 && event.button !== 2)) return;
    const {pointerId:id, clientX:x, clientY:y, button} = event;
    drag = { id, x, y, mask: button === 2 ? 2 : 4, buttons: event.buttons };
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture?.(id);
    onAim(button === 2);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, options);
  window.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!enabled() || !(event.buttons & drag.mask)) {
      stopDrag();
      return;
    }
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (dx || dy) onTurn(dx * MOUSE_SENSITIVITY, dy * MOUSE_SENSITIVITY);
    const firePressed = drag.mask === 2 && !(drag.buttons & 1) && (event.buttons & 1);
    drag.buttons = event.buttons;
    // Pointer Events report additional mouse buttons as pointermove while captured.
    if (firePressed) onFire(event.clientX, event.clientY);
  }, options);
  function endPointer(event) {
    if (drag?.id === event.pointerId) stopDrag();
  }
  window.addEventListener('pointerup', endPointer, options);
  window.addEventListener('pointercancel', endPointer, options);
  canvas.addEventListener('lostpointercapture', endPointer, options);
  window.addEventListener('blur', cancel, options);
  window.addEventListener('keydown', event => {
    if (!turnKeys.has(event.code) || !enabled() || event.altKey || event.ctrlKey || event.metaKey
      || event.target?.isContentEditable || event.target?.closest?.('input,textarea,select')) return;
    event.preventDefault();
    if (isHorizontalArrow(event.code)) event.stopImmediatePropagation();
    held.add(event.code);
  }, options);
  window.addEventListener('keyup', event => {
    held.delete(event.code);
    // The legacy movement handler aliases arrows to A/D. A turn key release
    // must leave either concurrently held strafe key alone.
    if (isHorizontalArrow(event.code)) event.stopImmediatePropagation();
  }, options);

  return {
    get active() { return Boolean(drag || held.size); },
    advance(dt) {
      if (!enabled()) { cancel(); return; }
      const direction = Number(rightKeys.some(key => held.has(key))) - Number(leftKeys.some(key => held.has(key)));
      if (direction) onTurn(direction * KEY_TURN_SPEED * dt, 0);
    },
    cancel,
    dispose() { controller.abort(); cancel(); },
  };
}
