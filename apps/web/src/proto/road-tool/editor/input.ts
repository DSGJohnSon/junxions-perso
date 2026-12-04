import type { Stage } from '../render/stage';
import type { UiActions } from '../ui/state';
import type { Editor, Modifiers, ToolMode } from './editor';

/** Snap radius on screen, CSS pixels. */
const SNAP_PX = 14;
const WHEEL_ZOOM_STEP = 1.1;
const KEY_PAN_PX = 60;
const KEY_ZOOM_STEP = 1.2;

const MODE_KEYS: Record<string, ToolMode> = {
  d: 'straight',
  c: 'curve',
  s: 'continuous',
  b: 'bulldozer',
};

/**
 * Pointer and keyboard input of the road tool. Left button: current tool.
 * Right or middle drag: pan (a right click without drag cancels the drawing).
 * Wheel: zoom towards the cursor.
 */
export function attachInput(
  stage: Stage,
  editor: Editor,
  actions: UiActions,
  onViewChange: () => void,
): () => void {
  const canvas = stage.canvas;
  const rig = stage.rig;
  let pan: { id: number; x: number; y: number; moved: number; button: number } | null = null;
  let toolPointer: number | null = null;
  let lastClient: { x: number; y: number } | null = null;
  let mods: Modifiers = { alt: false, shift: false };

  const radius = () => SNAP_PX * stage.metresPerPixel();
  const modsOf = (e: { altKey: boolean; shiftKey: boolean }): Modifiers => ({
    alt: e.altKey,
    shift: e.shiftKey,
  });

  const replayMove = () => {
    if (!lastClient) return;
    const p = stage.groundAt(lastClient.x, lastClient.y);
    if (p) editor.pointerMove(p, mods, radius());
  };

  const onPointerDown = (e: PointerEvent) => {
    canvas.focus({ preventScroll: true });
    mods = modsOf(e);
    if (e.button === 1 || e.button === 2) {
      if (pan) return;
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, button: e.button };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('is-panning');
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    const p = stage.groundAt(e.clientX, e.clientY);
    if (!p) return;
    toolPointer = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    editor.pointerDown(p, mods, radius());
  };

  const onPointerMove = (e: PointerEvent) => {
    lastClient = { x: e.clientX, y: e.clientY };
    mods = modsOf(e);
    if (pan && e.pointerId === pan.id) {
      const dx = e.clientX - pan.x;
      const dy = e.clientY - pan.y;
      pan.moved += Math.abs(dx) + Math.abs(dy);
      pan.x = e.clientX;
      pan.y = e.clientY;
      rig.panByPixels(dx, dy);
      onViewChange();
      return;
    }
    const p = stage.groundAt(e.clientX, e.clientY);
    if (p) editor.pointerMove(p, mods, radius());
  };

  const onPointerUp = (e: PointerEvent) => {
    mods = modsOf(e);
    if (pan && e.pointerId === pan.id) {
      if (pan.button === 2 && pan.moved < 5) editor.cancel();
      pan = null;
      canvas.classList.remove('is-panning');
      return;
    }
    if (e.pointerId !== toolPointer) return;
    toolPointer = null;
    const p = stage.groundAt(e.clientX, e.clientY);
    if (p) editor.pointerUp(p, mods, radius());
  };

  const onPointerCancel = (e: PointerEvent) => {
    if (pan && e.pointerId === pan.id) {
      pan = null;
      canvas.classList.remove('is-panning');
    }
    if (e.pointerId === toolPointer) toolPointer = null;
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    zoomAt(e.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP, ndcX, ndcY);
  };

  const zoomAt = (factor: number, ndcX: number, ndcY: number) => {
    rig.zoomAt(factor, ndcX, ndcY);
    replayMove();
    onViewChange();
  };

  const isTyping = (el: EventTarget | null) =>
    el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    if (e.key === 'Alt' || e.key === 'Shift') {
      if (e.key === 'Alt') e.preventDefault();
      mods = modsOf(e);
      replayMove();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) actions.undo();
      else if (k === 'y' || (k === 'z' && e.shiftKey)) actions.redo();
      else return;
      e.preventDefault();
      return;
    }
    if (e.altKey) return;
    const key = e.key.toLowerCase();
    const mode = MODE_KEYS[key];
    if (mode) {
      actions.setMode(mode);
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'Escape':
        editor.cancel();
        break;
      case '1':
      case '2':
      case '3':
        actions.setLanes(Number(e.key));
        break;
      case 'ArrowLeft':
        rig.panByPixels(KEY_PAN_PX, 0);
        onViewChange();
        break;
      case 'ArrowRight':
        rig.panByPixels(-KEY_PAN_PX, 0);
        onViewChange();
        break;
      case 'ArrowUp':
        rig.panByPixels(0, KEY_PAN_PX);
        onViewChange();
        break;
      case 'ArrowDown':
        rig.panByPixels(0, -KEY_PAN_PX);
        onViewChange();
        break;
      case '+':
      case '=':
        zoomAt(KEY_ZOOM_STEP, 0, 0);
        break;
      case '-':
      case '_':
        zoomAt(1 / KEY_ZOOM_STEP, 0, 0);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'Alt' || e.key === 'Shift') {
      if (e.key === 'Alt') e.preventDefault();
      mods = modsOf(e);
      replayMove();
    }
  };

  const onContextMenu = (e: Event) => e.preventDefault();

  canvas.tabIndex = 0;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
