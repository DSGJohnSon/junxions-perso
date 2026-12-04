import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import './styles.css';
import './ui/ui.css';

import { effect } from '@preact/signals';
import { render } from 'preact';

import { locale } from './i18n';
import { createGroundScene } from './render/scene';
import { App } from './ui/App';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const uiRoot = document.querySelector<HTMLElement>('#ui');
if (!canvas || !uiRoot) throw new Error('Missing #scene canvas or #ui root in index.html');

const stopLangSync = effect(() => {
  document.documentElement.lang = locale.value;
});

const scene = createGroundScene(canvas);
render(<App />, uiRoot);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    render(null, uiRoot);
    scene.dispose();
    stopLangSync();
  });
}
