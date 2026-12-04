import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import '../../styles.css';
import '../../ui/ui.css';
import './road-tool.css';

import { effect } from '@preact/signals';
import { render } from 'preact';

import { locale } from '../../i18n';
import { Editor, type ToolMode } from './editor/editor';
import { attachInput } from './editor/input';
import { frameAt, sampled } from './geom/curve';
import { demoLayout, initialLayout, MAP_HALF, stressLayout } from './geom/demo';
import { computeNetworkGeom } from './geom/junctions';
import type { RoadKind } from './geom/road-types';
import { analyseService } from './geom/service';
import type { Guide } from './geom/snap';
import type { Vec2 } from './geom/v';
import { initProtoLocale, tp, type ProtoKey } from './i18n';
import { NetworkView } from './render/network-view';
import { Overlay } from './render/overlay';
import { Stage } from './render/stage';
import { App } from './ui/App';
import { ui, type UiActions } from './ui/state';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const uiRoot = document.querySelector<HTMLElement>('#ui');
if (!canvas || !uiRoot) throw new Error('Missing #scene canvas or #ui root');

initProtoLocale();
const stopLangSync = effect(() => {
  document.documentElement.lang = locale.value;
});

const hash = new URLSearchParams(window.location.hash.slice(1));
const stage = new Stage(canvas, MAP_HALF);
const view = new NetworkView();
const overlay = new Overlay();
stage.add(view.group, overlay.group);

const FRESH_MS = 650;
/** Duration of the stretch when a road is placed. */
const STRETCH_MS = 150;
let syncQueued = false;
const editor = new Editor(
  hash.get('demo') === 'stress'
    ? stressLayout()
    : hash.has('demo')
      ? demoLayout()
      : initialLayout(),
  () => queueSync(),
  () => performance.now(),
);

function queueSync(): void {
  if (syncQueued) return;
  syncQueued = true;
  queueMicrotask(sync);
}

/** Rebuilds the meshes and the UI state from the editor. */
function sync(): void {
  syncQueued = false;
  const pv = editor.preview;
  const layout = pv ? pv.result.layout : editor.layout;
  const geom = computeNetworkGeom(layout);
  const service = analyseService(layout, geom, pv ? pv.result.newEdges : undefined);
  const doze = editor.bulldoze;
  view.update(geom, service, {
    provisional: pv ? pv.result.newEdges : new Set(),
    invalid: pv?.violation != null,
    fresh: editor.fresh ? editor.fresh.edges : new Set(),
    doomedEdges: doze ? doze.edges : new Set(),
    doomedParts: doze ? doze.parts : [],
    reveal: revealProgress(),
  });
  const guides: Guide[] = editor.snap ? [...editor.snap.guides] : [];
  overlay.update(guides, doze?.rect ?? null);

  ui.mode.value = editor.mode;
  ui.canUndo.value = editor.canUndo;
  ui.canRedo.value = editor.canRedo;
  ui.phase.value = editor.phase;
  updateLabel();
  stage.invalidate();
}

/** Places the length/cost/hint label on the road being drawn (or near the snap point). */
function updateLabel(): void {
  const pv = editor.preview;
  const snap = editor.snap;
  let at: Vec2 | null = null;
  let measure: string | null = null;
  let error: string | null = null;
  if (pv) {
    const sm = sampled(pv.curve);
    at = frameAt(sm, sm.length / 2).p;
    measure = tp('label.measure', { len: Math.round(pv.length), cost: pv.cost });
    if (pv.violation) {
      error = tp(`error.${pv.violation.code}` as ProtoKey);
      at = pv.violation.at;
    }
  } else if (snap && snap.hint.key !== 'free') {
    at = snap.p;
  }
  let hint: string | null = null;
  if (snap && snap.hint.key !== 'free') {
    hint = tp(`hint.${snap.hint.key}` as ProtoKey, { n: snap.hint.value ?? 0 });
  }
  if (!at || (!measure && !hint && !error)) {
    ui.label.value = null;
    return;
  }
  const s = stage.project(at);
  // Keep the label on screen (it is centred on x and drawn above y).
  const margin = 160;
  const x = Math.min(window.innerWidth - margin, Math.max(margin, s.x));
  const y = Math.min(window.innerHeight - 20, Math.max(60, s.y));
  ui.label.value = { x, y, measure, hint, error };
}

function revealProgress(): number {
  const fresh = editor.fresh;
  if (!fresh) return 1;
  const k = Math.min(1, (performance.now() - fresh.at) / STRETCH_MS);
  // Ease out: fast start, soft landing.
  return 1 - (1 - k) * (1 - k) * (1 - k);
}

// Placement animation: the road stretches out (150 ms), then its markings fade
// from provisional yellow to white.
let stretching = false;
stage.onFrame = () => {
  const fresh = editor.fresh;
  if (!fresh) return false;
  const elapsed = performance.now() - fresh.at;
  if (elapsed < STRETCH_MS + 20) {
    stretching = true;
    sync();
  } else if (stretching) {
    stretching = false;
    sync();
  }
  const k = elapsed / FRESH_MS;
  view.setFreshProgress(k);
  if (k >= 1) {
    editor.fresh = null;
    view.setFreshProgress(1);
    return true;
  }
  return true;
};

const actions: UiActions = {
  setMode: (mode: ToolMode) => editor.setMode(mode),
  setKind: (kind: RoadKind) => {
    ui.kind.value = kind;
    editor.setRoadType({ kind, lanes: ui.lanes.value });
  },
  setLanes: (lanes: number) => {
    ui.lanes.value = lanes;
    editor.setRoadType({ kind: ui.kind.value, lanes });
  },
  undo: () => editor.undo(),
  redo: () => editor.redo(),
};

const detachInput = attachInput(stage, editor, actions, () => {
  updateLabel();
  stage.invalidate();
});

render(<App actions={actions} />, uiRoot);

// Debug: #view=x,y,zoom[,tilt] and #ghost=mode:x,y:x,y[:x,y] for screenshots.
const viewParam = hash.get('view');
if (viewParam) {
  const [x, y, zoom, tilt] = viewParam.split(',').map(Number);
  stage.rig.target.set(x ?? 0, 0, y ?? 0);
  if (zoom) stage.rig.camera.zoom = zoom;
  stage.rig.camera.updateProjectionMatrix();
  if (tilt !== undefined && !Number.isNaN(tilt)) stage.rig.setTilt(tilt);
  stage.rig.update();
} else {
  stage.rig.camera.zoom = 0.6;
  stage.rig.camera.updateProjectionMatrix();
  stage.rig.update();
}
const kindParam = hash.get('kind') as RoadKind | null;
if (kindParam) {
  ui.kind.value = kindParam;
  ui.lanes.value = Number(hash.get('lanes') ?? 1);
  editor.setRoadType({ kind: kindParam, lanes: ui.lanes.value });
}
const ghost = hash.get('ghost');
if (ghost) {
  const [mode, ...pts] = ghost.split(':');
  editor.setMode(mode as ToolMode);
  const radius = 12 * stage.metresPerPixel();
  const points = pts.map((s) => {
    const [x, y] = s.split(',').map(Number);
    return { x: x ?? 0, y: y ?? 0 };
  });
  const mods = { alt: false, shift: hash.has('shift') };
  points.forEach((p, i) => {
    if (i < points.length - 1) {
      editor.pointerDown(p, mods, radius);
      if (mode === 'bulldozer' && i === points.length - 2) return;
      editor.pointerUp(p, mods, radius);
    } else editor.pointerMove(p, mods, radius);
  });
}
sync();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    render(null, uiRoot);
    detachInput();
    view.dispose();
    overlay.dispose();
    stage.dispose();
    stopLangSync();
  });
}
