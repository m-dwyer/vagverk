import { createSignal, onSettled, Show } from 'solid-js';
import type { KeyValueStore } from './state/presets.ts';
import { createStudio, StudioContext } from './state/studio.ts';
import { Deep } from './ui/Deep.tsx';
import { Display } from './ui/Display.tsx';
import { ExportPanel } from './ui/ExportPanel.tsx';
import { Footer } from './ui/Footer.tsx';
import { FxFit } from './ui/FxFit.tsx';
import { Header } from './ui/Header.tsx';
import { Hits } from './ui/Hits.tsx';
import { Kind } from './ui/Kind.tsx';
import { Macros } from './ui/Macros.tsx';
import { MovementBar } from './ui/MovementBar.tsx';
import { Notice } from './ui/Notice.tsx';
import { Pitch } from './ui/Pitch.tsx';
import { PresetsDialog } from './ui/PresetsDialog.tsx';
import { PreviewFx } from './ui/PreviewFx.tsx';
import { Randomise } from './ui/Randomise.tsx';
import { SaveDialog } from './ui/SaveDialog.tsx';
import { Sources } from './ui/Sources.tsx';
import { Styles } from './ui/Styles.tsx';
import { installShortcuts } from './ui/shortcuts.ts';
import { Tips } from './ui/Tips.tsx';
import { Transport } from './ui/Transport.tsx';
import { Variations } from './ui/Variations.tsx';

function browserStorage(): KeyValueStore {
  try {
    return window.localStorage;
  } catch {
    return {
      getItem: () => null,
      setItem: () => {
        throw new Error('Storage is unavailable');
      },
    };
  }
}

export function App() {
  const studio = createStudio(browserStorage());
  const [presetsOpen, setPresetsOpen] = createSignal(false);
  const [saveOpen, setSaveOpen] = createSignal(false);
  const [help, setHelp] = createSignal(false);

  onSettled(() => installShortcuts(studio, () => setSaveOpen(true)));
  onSettled(() => {
    const open = () => studio.openLink();
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  });

  return (
    <StudioContext value={studio}>
      <main class={['app', { 'app-deep': studio.mode() === 'deep' }]}>
        <Header
          onPresets={() => setPresetsOpen(true)}
          onSave={() => setSaveOpen(true)}
          help={help()}
          onHelp={() => setHelp((on) => !on)}
        />
        <div class={['help-line', { 'help-line-on': help() }]}>
          <p role="status">{help() ? 'Tap a control to see what it does.' : ''}</p>
          <Show when={help()}>
            <button type="button" class="button help-done" onClick={() => setHelp(false)}>
              Done
            </button>
          </Show>
        </div>
        <Show
          when={studio.mode() === 'hits'}
          fallback={
            <>
              <Kind />
              <Display />
              <MovementBar />
              <Styles />
              <div class="columns">
                <div class="column">
                  <Macros />
                  <Randomise />
                  <FxFit />
                  <Sources />
                  <PreviewFx />
                </div>
                <div class="column">
                  <div class="panel-out">
                    <Pitch />
                    <ExportPanel />
                  </div>
                </div>
              </div>
              <Variations />
              <Show when={studio.mode() === 'deep'}>
                <Deep />
              </Show>
            </>
          }
        >
          <Hits />
        </Show>
        <Notice />
        <Footer />
        <Transport />
      </main>
      <PresetsDialog open={presetsOpen()} onClose={() => setPresetsOpen(false)} />
      <SaveDialog open={saveOpen()} onClose={() => setSaveOpen(false)} />
      <Tips help={help()} />
    </StudioContext>
  );
}
