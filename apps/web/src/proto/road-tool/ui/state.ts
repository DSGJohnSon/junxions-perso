import { signal } from '@preact/signals';

import type { ToolMode } from '../editor/editor';
import type { RoadKind } from '../geom/road-types';

export interface LabelView {
  readonly x: number;
  readonly y: number;
  readonly measure: string | null;
  readonly hint: string | null;
  readonly error: string | null;
}

/** UI state shared by the toolbar and the editor glue. */
export const ui = {
  mode: signal<ToolMode>('straight'),
  kind: signal<RoadKind>('locale'),
  lanes: signal(1),
  canUndo: signal(false),
  canRedo: signal(false),
  phase: signal<'idle' | 'start' | 'end'>('idle'),
  label: signal<LabelView | null>(null),
};

/** Actions wired to the editor by main.tsx. */
export interface UiActions {
  setMode(mode: ToolMode): void;
  setKind(kind: RoadKind): void;
  setLanes(lanes: number): void;
  undo(): void;
  redo(): void;
}
