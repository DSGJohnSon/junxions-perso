import type { CameraRig } from './camera-rig';

const WHEEL_ZOOM_STEP = 1.1;
const KEY_PAN_PX = 60;
const KEY_ZOOM_STEP = 1.2;

/**
 * Mouse and keyboard camera controls: drag to pan, wheel to zoom towards the
 * cursor, arrow keys to pan, +/- to zoom. Returns a function removing the listeners.
 */
export function attachCameraControls(
  canvas: HTMLCanvasElement,
  rig: CameraRig,
  onChange: () => void,
): () => void {
  let dragPointer: number | null = null;
  let lastX = 0;
  let lastY = 0;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || dragPointer !== null) return;
    dragPointer = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-dragging');
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerId !== dragPointer) return;
    rig.panByPixels(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX;
    lastY = e.clientY;
    onChange();
  };

  const endDrag = (e: PointerEvent) => {
    if (e.pointerId !== dragPointer) return;
    dragPointer = null;
    canvas.classList.remove('is-dragging');
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    rig.zoomAt(e.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP, ndcX, ndcY);
    onChange();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
    switch (e.key) {
      case 'ArrowLeft':
        rig.panByPixels(KEY_PAN_PX, 0);
        break;
      case 'ArrowRight':
        rig.panByPixels(-KEY_PAN_PX, 0);
        break;
      case 'ArrowUp':
        rig.panByPixels(0, KEY_PAN_PX);
        break;
      case 'ArrowDown':
        rig.panByPixels(0, -KEY_PAN_PX);
        break;
      case '+':
      case '=':
        rig.zoomAt(KEY_ZOOM_STEP, 0, 0);
        break;
      case '-':
      case '_':
        rig.zoomAt(1 / KEY_ZOOM_STEP, 0, 0);
        break;
      default:
        return;
    }
    e.preventDefault();
    onChange();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);

  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', endDrag);
    canvas.removeEventListener('pointercancel', endDrag);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
  };
}
