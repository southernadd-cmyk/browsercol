// The title screen: what a new page shows first, over a parchment map of the crossing from the Old World to the
// New (title-map.webp, made with Meshy's text-to-image). FreeCol's MainPanel: New Game opens the start screen
// (start-screen.tsx), Continue plays the newest save, Load Game opens the saves, Options is Preferences, and Quit
// closes the tab where the browser lets a page do that. Hooks for tests and the browser scripts: [data-new-game],
// [data-continue], [data-open-saves], [data-title-options] and [data-quit].
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SourceLinks, CreditsDialog } from './credits';
import { HomeScreenHint, IosSavesWarning } from './ios-notes';
import { OpenDialog, OpenFile } from './save-picker';
import { defaultSaveName, isBackgroundSave, type SaveMeta } from './saves';
import { useCoverage } from './coverage';
import { TitleBackdrop } from './title-backdrop';
import './title-screen.css';
import { SwitchPanel, type SwitchAccess, type SwitchContext } from './switch-panel';
import { hubParent } from './switch-preferences';
import { HELP, helpActions, helpSays } from './switch-help';
import { loadActions } from './switch-saves';
import './switch-setup.css';

/** What Quit does: close the tab. A browser closes only a tab a script opened, so the page may stay. */
function closeTab(): boolean {
  window.close();
  return window.closed;
}

export function TitleScreen({
  newGame,
  saves = [],
  open: openGame,
  openFile,
  exportSave,
  openNote = '',
  preferences,
  chosen,
  quit = closeTab,
  switchAccess,
}: {
  /** Go to the start screen to set up a new game. */
  newGame: () => void;
  switchAccess?: SwitchAccess;
  /** The saved games, newest first: the first is the one Continue plays. */
  saves?: SaveMeta[];
  /** Play a saved game. */
  open?: (id: number) => void;
  /** Ask for a .fsg file and play it, as MainPanel's Open does with its file chooser. */
  openFile?: () => void;
  /** Download a save as a .fsg file. */
  exportSave?: (id: number) => void;
  /** Why the last file would not open, or what became of an export; empty for none. */
  openNote?: string;
  /** The Preferences window, given a way to close it; no Options button without it. */
  preferences?: (close: () => void) => ReactNode;
  /** The player's first choice, called inside the click: the browser lets the title music start then (#272). */
  chosen?: () => void;
  /** Close the tab; false if the browser would not. */
  quit?: () => boolean;
}) {
  useCoverage('showMainPanel');
  const [savesShown, setSavesShown] = useState(false);
  const [prefsShown, setPrefsShown] = useState(false);
  const [credits, setCredits] = useState(false);
  const [stayed, setStayed] = useState(false);
  /** The first save shown on the switch menu's Load game page; null on its main page. */
  const [loadFrom, setLoadFrom] = useState<number | null>(null);
  /** The open page of the switch guide; null for none. */
  const [help, setHelp] = useState<number | null>(null);
  /** A menu choice: the click is also the gesture the title music waits for. */
  const choose = (then: () => void) => () => {
    chosen?.();
    then();
  };
  const newest = saves[0];
  // Load Game opens the saves; with none, the file chooser straight away.
  const load = saves.length > 0 ? () => setSavesShown(true) : openFile;
  const context: SwitchContext = {
    key: JSON.stringify(['title', loadFrom, help]),
    blocked: false,
    say:
      help !== null ? helpSays(help) : loadFrom === null ? 'BrowserCol. Main menu.' : 'Your saved games, newest first.',
    actions:
      help !== null
        ? helpActions(help, setHelp, () => setHelp(null))
        : loadFrom !== null && openGame
          ? loadActions(
              saves,
              loadFrom,
              (id) => choose(() => openGame(id))(),
              setLoadFrom,
              () => setLoadFrom(null),
            )
          : [
              {
                id: 'continue',
                label: newest ? `Continue: ${defaultSaveName(newest)}` : 'Continue',
                enabled: !!newest && !!openGame,
                run: choose(() => newest && openGame?.(newest.id)),
              },
              { id: 'new', label: 'New game', enabled: true, run: choose(newGame) },
              { id: 'load', label: 'Load game', enabled: !!newest && !!openGame, run: choose(() => setLoadFrom(0)) },
              { id: 'help', label: 'Help', enabled: true, run: () => setHelp(0) },
              // In the hub the panel's own Exit to hub is the way out.
              ...(hubParent() ? [] : [{ id: 'quit', label: 'Quit', enabled: true, run: () => setStayed(!quit()) }]),
            ],
  };
  const switchContext = useRef(context);
  useLayoutEffect(() => {
    switchContext.current = context;
  });
  if (switchAccess?.enabled) {
    return (
      <div className="start title-screen" data-testid="title">
        <TitleBackdrop />
        <div className="switch-setup-window">
          <SwitchPanel
            context={context}
            readContext={() => switchContext.current}
            access={switchAccess}
            close={() => switchAccess.setEnabled(false)}
          >
            <div className="switch-setup-info">
              <h1>{help !== null ? HELP[help].title : loadFrom === null ? 'BrowserCol' : 'Load game'}</h1>
              <p>
                {help !== null
                  ? HELP[help].text
                  : loadFrom === null
                    ? 'Continue your last game, start a new one or load another.'
                    : `Your saved games, newest first: ${loadFrom + 1} to ${Math.min(loadFrom + 4, saves.length)} of ${saves.length}.`}
              </p>
              {openNote && <p role="alert">{openNote}</p>}
              {stayed && <p>The browser keeps this tab open: close the tab to quit.</p>}
            </div>
          </SwitchPanel>
        </div>
      </div>
    );
  }
  return (
    <div className="start title-screen" data-testid="title">
      <TitleBackdrop heading />
      <div className="title-menu">
        <nav aria-label="Main menu">
          <button type="button" data-new-game autoFocus onClick={choose(newGame)}>
            New Game
          </button>
          {/* Played before: the newest save goes on. Never played: there is nothing to go on with. */}
          <button
            type="button"
            data-continue
            disabled={!newest || !openGame}
            onClick={choose(() => newest && openGame?.(newest.id))}
          >
            {newest && isBackgroundSave(newest) ? 'Resume your last game' : 'Continue'}
          </button>
          {openGame && load && (
            <button type="button" data-open-saves onClick={choose(load)}>
              Load Game
            </button>
          )}
          {preferences && (
            <button type="button" data-title-options onClick={choose(() => setPrefsShown(true))}>
              Options
            </button>
          )}
          {switchAccess && (
            <button type="button" data-title-switch onClick={() => switchAccess.setEnabled(true)}>
              Switch controls
            </button>
          )}
          <button type="button" data-quit onClick={() => setStayed(!quit())}>
            Quit
          </button>
        </nav>
        {stayed && (
          <p className="title-note" role="status">
            The browser keeps this tab open: close the tab to quit.
          </p>
        )}
        {saves.length === 0 && openNote && <OpenFile note={openNote} />}
        {saves.length > 0 && <IosSavesWarning />}
        <HomeScreenHint />
      </div>
      {openGame && savesShown && saves.length > 0 && (
        <OpenDialog
          saves={saves}
          open={openGame}
          openFile={openFile}
          exportSave={exportSave}
          note={openNote}
          close={() => setSavesShown(false)}
        />
      )}
      {prefsShown && preferences?.(() => setPrefsShown(false))}
      <SourceLinks credits={() => setCredits(true)} />
      {credits && <CreditsDialog close={() => setCredits(false)} />}
    </div>
  );
}
