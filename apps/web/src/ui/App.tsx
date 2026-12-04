import { TitleChip } from './TitleChip';

/** HTML overlay drawn above the WebGL canvas. M0 only shows the title chip. */
export function App() {
  return (
    <div class="hud">
      <TitleChip number={0} />
    </div>
  );
}
