import type { JSX } from 'preact';

import type { ToolMode } from '../editor/editor';
import { roadType, type RoadKind } from '../geom/road-types';
import { tp, type ProtoKey } from '../i18n';
import { ui, type UiActions } from './state';

const MODES: { mode: ToolMode; key: ProtoKey; shortcut: string; icon: JSX.Element }[] = [
  {
    mode: 'straight',
    key: 'mode.straight',
    shortcut: 'D',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 19L19 5" />
        <circle cx="5" cy="19" r="1.6" />
        <circle cx="19" cy="5" r="1.6" />
      </svg>
    ),
  },
  {
    mode: 'curve',
    key: 'mode.curve',
    shortcut: 'C',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 19C5 10 10 5 19 5" />
        <circle cx="5" cy="19" r="1.6" />
        <circle cx="19" cy="5" r="1.6" />
      </svg>
    ),
  },
  {
    mode: 'continuous',
    key: 'mode.continuous',
    shortcut: 'S',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 19C9 19 9 12 12 12C15 12 15 5 20 5" />
        <circle cx="4" cy="19" r="1.5" />
        <circle cx="12" cy="12" r="1.5" />
        <circle cx="20" cy="5" r="1.5" />
      </svg>
    ),
  },
  {
    mode: 'bulldozer',
    key: 'mode.bulldozer',
    shortcut: 'B',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 20H20M5.5 15.5L14.5 6.5L19 11L11 19H8L5.5 16.5Z" />
      </svg>
    ),
  },
];

const KINDS: RoadKind[] = ['locale', 'nationale', 'rapide', 'oneway', 'oneway-fast'];

/** Card thumbnail: the road profile seen from above (as in the art-direction mockup). */
function RoadThumb({ kind, lanes }: { kind: RoadKind; lanes: number }) {
  const oneWay = kind === 'oneway' || kind === 'oneway-fast';
  const n = oneWay ? lanes : kind === 'locale' ? 2 : 4;
  const median = kind === 'rapide';
  const w = Math.min(30, 6 + n * 6 + (median ? 3 : 0));
  const y0 = 17 - w / 2;
  const edge = kind === 'oneway-fast' || kind === 'rapide' ? 3 : 2;
  const laneW = (w - 2 * edge - (median ? 3 : 0)) / n;
  const seps: JSX.Element[] = [];
  for (let k = 1; k < n; k++) {
    const extra = median && k >= n / 2 ? 3 : 0;
    const y = y0 + edge + k * laneW + extra;
    const isCentre = !oneWay && k === n / 2;
    if (isCentre && median) continue;
    seps.push(
      <path
        key={k}
        d={`M0 ${y}H70`}
        stroke="#fff"
        stroke-width={isCentre && kind === 'nationale' ? 1.6 : 0.9}
        stroke-dasharray={isCentre && kind === 'nationale' ? undefined : '6 4'}
      />,
    );
  }
  return (
    <svg viewBox="0 0 70 34" aria-hidden="true">
      <rect x="0" y={y0} width="70" height={w} fill="#4B5157" />
      <path d={`M0 ${y0 + edge - 1}H70M0 ${y0 + w - edge + 1}H70`} stroke="#fff" stroke-width="1" />
      {median && <rect x="0" y={15.5} width="70" height="3" fill="#B9C1C9" />}
      {seps}
      {oneWay &&
        Array.from({ length: n }, (_, k) => {
          const y = y0 + edge + (k + 0.5) * laneW;
          return (
            <path
              key={`a${k}`}
              d={`M28 ${y}h10m-3 -2.2l3 2.2l-3 2.2`}
              stroke="#fff"
              stroke-width="1.2"
              fill="none"
            />
          );
        })}
    </svg>
  );
}

function cardName(kind: RoadKind, lanes: number): string {
  if (kind === 'oneway-fast' && lanes === 1) return tp('road.ramp');
  return tp(`road.${kind}` as ProtoKey);
}

export function App({ actions }: { actions: UiActions }) {
  const mode = ui.mode.value;
  const kind = ui.kind.value;
  const lanes = ui.lanes.value;
  const oneWay = kind === 'oneway' || kind === 'oneway-fast';
  const label = ui.label.value;
  const helpKey: ProtoKey =
    mode === 'bulldozer'
      ? 'help.bulldozer'
      : (`help.${mode}.${mode === 'curve' ? ui.phase.value : ui.phase.value === 'idle' ? 'idle' : 'start'}` as ProtoKey);

  return (
    <div class="hud">
      <h1 class="title-chip glass">
        <span class="title-chip__number">{tp('title.proto')}</span>
        <span class="title-chip__sep" aria-hidden="true">
          ·
        </span>
        <span class="title-chip__name">{tp('title.name')}</span>
      </h1>

      {label && (
        <div
          class="road-label"
          style={{ left: `${label.x}px`, top: `${label.y}px` }}
          aria-live="polite"
        >
          {label.measure && <span class="road-label__measure">{label.measure}</span>}
          {label.hint && <span class="road-label__hint">{label.hint}</span>}
          {label.error && <span class="road-label__error">{label.error}</span>}
        </div>
      )}

      <div class="help glass">
        <span class="help__main">{tp(helpKey)}</span>
        {ui.phase.value !== 'idle' && mode !== 'bulldozer' && <span>{tp('help.drawing')}</span>}
        <span class="help__keys">{tp('help.keys')}</span>
      </div>

      <div class="dock glass" role="toolbar" aria-label={tp('toolbar.label')}>
        <div class="row">
          <div class="modes">
            {MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                class={`mode${mode === m.mode ? ' on' : ''}`}
                aria-pressed={mode === m.mode}
                title={`${tp(m.key)} (${m.shortcut})`}
                aria-label={tp(m.key)}
                onClick={() => actions.setMode(m.mode)}
              >
                {m.icon}
              </button>
            ))}
          </div>
          <div class="sep" />
          <div class="cards">
            {KINDS.map((k) => {
              const n = k === 'oneway' || k === 'oneway-fast' ? lanes : 1;
              const t = roadType({ kind: k, lanes: n });
              return (
                <button
                  key={k}
                  type="button"
                  class={`card${kind === k ? ' on' : ''}`}
                  aria-pressed={kind === k}
                  onClick={() => actions.setKind(k)}
                >
                  <RoadThumb kind={k} lanes={n} />
                  <span class="nm">{cardName(k, n)}</span>
                  <span class="pr">
                    {tp('road.cost', { n: (t.lanesFwd + t.lanesBwd) * t.costPerLaneMetre })}
                  </span>
                </button>
              );
            })}
          </div>
          <div class="sep" />
          <div
            class={`lanes${oneWay ? '' : ' is-disabled'}`}
            role="group"
            aria-label={tp('lanes.label')}
          >
            <span class="lanes__label">{tp('lanes.label')}</span>
            <div class="lanes__row">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  class={`lane${oneWay && lanes === n ? ' on' : ''}`}
                  aria-pressed={oneWay && lanes === n}
                  disabled={!oneWay}
                  onClick={() => actions.setLanes(n)}
                >
                  {tp('lanes.n', { n })}
                </button>
              ))}
            </div>
          </div>
          <div class="sep" />
          <div class="history">
            <button
              type="button"
              class="mode"
              disabled={!ui.canUndo.value}
              title={tp('history.undo')}
              aria-label={tp('history.undo')}
              onClick={() => actions.undo()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 7L4 12L9 17M4 12H14C17 12 20 14 20 18" />
              </svg>
            </button>
            <button
              type="button"
              class="mode"
              disabled={!ui.canRedo.value}
              title={tp('history.redo')}
              aria-label={tp('history.redo')}
              onClick={() => actions.redo()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 7L20 12L15 17M20 12H10C7 12 4 14 4 18" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
