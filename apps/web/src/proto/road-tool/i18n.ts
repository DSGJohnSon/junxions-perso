import { computed } from '@preact/signals';

import { locale, type Locale } from '../../i18n';

/** Strings of the road-tool prototype. French is the source language. */
const fr = {
  'title.proto': 'Prototype',
  'title.name': 'Outil de tracé',
  'toolbar.label': 'Outils de construction',
  'mode.straight': 'Droit',
  'mode.curve': 'Courbe simple',
  'mode.continuous': 'Courbe continue',
  'mode.bulldozer': 'Bulldozer',
  'road.locale': 'Locale',
  'road.nationale': 'Nationale',
  'road.rapide': 'Voie rapide',
  'road.oneway': 'Sens unique',
  'road.oneway-fast': 'Chaussée rapide',
  'road.ramp': 'Bretelle',
  'road.cost': '{n} ¤/m',
  'lanes.label': 'Voies',
  'lanes.n': '{n}',
  'history.undo': 'Annuler (Ctrl+Z)',
  'history.redo': 'Rétablir (Ctrl+Y)',
  'help.straight.idle': 'Clic : début de la route',
  'help.straight.start': 'Clic : fin de la route',
  'help.curve.idle': 'Clic : début de la courbe',
  'help.curve.start': 'Clic : point de contrôle',
  'help.curve.end': 'Clic : fin de la courbe',
  'help.continuous.idle': 'Clic : début de la route',
  'help.continuous.start': 'Clic : point suivant, la courbe suit la tangente',
  'help.bulldozer':
    'Clic : supprimer un tronçon · Glisser sur une route : couper · Maj + glisser : zone',
  'help.drawing': 'Échap ou clic droit : arrêter · Alt : sans aimantation',
  'help.keys':
    'D C S B : outils · 1–3 : voies · Ctrl+Z / Ctrl+Y · Molette : zoom · Clic droit glissé : vue',
  'label.measure': '{len} m · {cost} ¤',
  'hint.node': 'Raccord au nœud',
  'hint.road': 'Raccord à la route',
  'hint.continue': 'Prolongement',
  'hint.perp': 'Perpendiculaire',
  'hint.angle': '{n}°',
  'hint.turn': 'Virage {n}°',
  'hint.parallel': 'Parallèle · écart {n} m',
  'error.angle': 'Angle trop aigu (30° minimum)',
  'error.too-close': 'Trop près d’un autre carrefour (16 m minimum)',
  'error.too-many': 'Trop de branches (5 au plus)',
  'error.tight-curve': 'Courbe trop serrée',
  'error.too-short': 'Route trop courte',
  'error.expressway': 'Pas de carrefour à niveau sur une voie rapide',
  'error.overlap': 'Chevauche une autre route',
} as const;

export type ProtoKey = keyof typeof fr;

const en: Record<ProtoKey, string> = {
  'title.proto': 'Prototype',
  'title.name': 'Road tool',
  'toolbar.label': 'Building tools',
  'mode.straight': 'Straight',
  'mode.curve': 'Simple curve',
  'mode.continuous': 'Continuous curve',
  'mode.bulldozer': 'Bulldozer',
  'road.locale': 'Local',
  'road.nationale': 'Main road',
  'road.rapide': 'Expressway',
  'road.oneway': 'One-way',
  'road.oneway-fast': 'Fast carriageway',
  'road.ramp': 'Ramp',
  'road.cost': '{n} ¤/m',
  'lanes.label': 'Lanes',
  'lanes.n': '{n}',
  'history.undo': 'Undo (Ctrl+Z)',
  'history.redo': 'Redo (Ctrl+Y)',
  'help.straight.idle': 'Click: start of the road',
  'help.straight.start': 'Click: end of the road',
  'help.curve.idle': 'Click: start of the curve',
  'help.curve.start': 'Click: control point',
  'help.curve.end': 'Click: end of the curve',
  'help.continuous.idle': 'Click: start of the road',
  'help.continuous.start': 'Click: next point, the curve follows the tangent',
  'help.bulldozer': 'Click: delete a section · Drag along a road: cut · Shift + drag: area',
  'help.drawing': 'Esc or right click: stop · Alt: no snapping',
  'help.keys':
    'D C S B: tools · 1–3: lanes · Ctrl+Z / Ctrl+Y · Wheel: zoom · Right drag: move view',
  'label.measure': '{len} m · {cost} ¤',
  'hint.node': 'Joins the node',
  'hint.road': 'Joins the road',
  'hint.continue': 'Continuation',
  'hint.perp': 'Perpendicular',
  'hint.angle': '{n}°',
  'hint.turn': 'Turn {n}°',
  'hint.parallel': 'Parallel · {n} m gap',
  'error.angle': 'Angle too sharp (30° minimum)',
  'error.too-close': 'Too close to another junction (16 m minimum)',
  'error.too-many': 'Too many branches (5 at most)',
  'error.tight-curve': 'Curve too tight',
  'error.too-short': 'Road too short',
  'error.expressway': 'No at-grade junction on an expressway',
  'error.overlap': 'Overlaps another road',
};

const catalogues: Record<Locale, Record<ProtoKey, string>> = { fr, en };
const catalogue = computed(() => catalogues[locale.value]);

export function tp(key: ProtoKey, params?: Record<string, string | number>): string {
  const template = catalogue.value[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** The prototype is shown to the French-speaking PO: French unless ?lang=en. */
export function initProtoLocale(): void {
  const lang = new URLSearchParams(window.location.search).get('lang');
  locale.value = lang === 'en' ? 'en' : 'fr';
}
