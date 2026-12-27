import { createEffect, createSignal, onSettled, Show } from 'solid-js';
import type { KeyValueStore } from './state/presets.ts';
import type { Mode } from './state/studio.ts';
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
import { Pitch } from './ui/Pitch.tsx';
import { PresetsDialog } from './ui/PresetsDialog.tsx';
import { PreviewFx } from './ui/PreviewFx.tsx';
import { Randomise } from './ui/Randomise.tsx';
import { SaveDialog } from './ui/SaveDialog.tsx';
import { Sources } from './ui/Sources.tsx';
import { Styles } from './ui/Styles.tsx';
import { scrollBehaviour, scrollUnderSticky } from './ui/scroll.ts';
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
  onSettled(() => {
    const leave = () => studio.endAutoNote();
    const hidden = () => {
      if (document.hidden) leave();
    };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hidden);
    };
  });
  createEffect(
    () => presetsOpen() || saveOpen(),
    (open) => {
      if (open) studio.endAutoNote();
    },
  );

  // The mode the page was loaded in is not a switch, so a reload never scrolls.
  let lastMode: Mode | undefined;
  createEffect(
    () => studio.mode(),
    (mode) => {
      const from = lastMode;
      lastMode = mode;
      if (from === undefined || (mode !== 'deep' && from !== 'deep')) return;
      const frame = requestAnimationFrame(() => {
        const first = document.querySelector('.deep > *');
        if (mode === 'deep' && first) scrollUnderSticky(first);
        else window.scrollTo({ top: 0, behavior: scrollBehaviour() });
      });
      return () => cancelAnimationFrame(frame);
    },
  );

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
        <Footer />
        <Transport />
      </main>
      <PresetsDialog open={presetsOpen()} onClose={() => setPresetsOpen(false)} />
      <SaveDialog open={saveOpen()} onClose={() => setSaveOpen(false)} />
      <Tips help={help()} />
    </StudioContext>
  );
}
