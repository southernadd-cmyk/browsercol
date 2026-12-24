// The switch wizard edits the very same values as StartScreen's conventional form.
// A small group at a time is scanned; no native select or pointer-only picker is opened.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ADVANTAGES, MAPS, type Advantages, type StartOptions } from './start';
import { SwitchPanel, type SwitchAccess, type SwitchAction, type SwitchContext } from './switch-panel';
import './switch-setup.css';

type Page =
  | 'main'
  | 'nation'
  | 'difficulty'
  | 'map'
  | 'more'
  | 'advantages'
  | 'type'
  | 'rules'
  | 'rivals'
  | 'sound'
  | 'confirm';
type Row = { id: string; label: string; selected?: boolean; run: () => void };

type Props = {
  access: SwitchAccess;
  options: StartOptions;
  nation: string | null;
  difficulty: string;
  map: string;
  importName?: string;
  customCount: number;
  advantages: Advantages;
  nationType: string;
  removed: string[];
  rules?: string;
  bonus: ReactNode;
  setNation: (id: string) => void;
  setDifficulty: (id: string) => void;
  setMap: (id: string) => void;
  setAdvantages: (value: Advantages) => void;
  setNationType: (id: string) => void;
  toggleRival: (id: string) => void;
  changeRules?: (id: string) => void;
  sound?: { music: boolean; effects: boolean; setMusic: (on: boolean) => void; setEffects: (on: boolean) => void };
  start: () => void;
  back?: () => void;
};

const PAGE_SIZE = 4;
const advantageNames: Record<Advantages, string> = {
  SELECTABLE: 'Selectable',
  FIXED: 'Fixed',
  NONE: 'None',
};

const action = (id: string, label: string, run: () => void): SwitchAction => ({ id, label, run, enabled: true });

export function SwitchSetup(p: Props) {
  const [page, setPage] = useState<Page>('main');
  const [offset, setOffset] = useState(0);
  const go = (next: Page) => {
    setPage(next);
    setOffset(0);
  };
  const nation = p.options.nations.find((n) => n.id === p.nation);
  const level = p.options.levels.find((l) => l.id === p.difficulty);
  const map = MAPS.find((m) => m.id === p.map);
  const mapName = p.importName ? `Imported: ${p.importName}` : (map?.name ?? 'Generated');
  const others = [...p.options.nations.filter((n) => n.id !== p.nation), ...p.options.rivals];
  const rivalCount = others.filter((n) => !p.removed.includes(n.id)).length;
  const ownType = p.options.nationTypes.find((t) => t.id === p.nationType);
  const summary = `${nation?.name ?? 'First available nation'} · ${level?.name ?? p.difficulty} · ${mapName}`;
  let title = 'New game';
  let explanation: ReactNode = 'Choose your nation, difficulty and map. Review your choices before starting.';
  let actions: SwitchAction[] = [];
  const pick = (id: string, label: string, run: () => void, parent: Page): Row => ({
    id,
    label,
    run: () => {
      run();
      go(parent);
    },
  });
  const list = (rows: Row[], parent: Page) => {
    const last = Math.max(0, Math.floor((rows.length - 1) / PAGE_SIZE) * PAGE_SIZE);
    const first = Math.min(offset, last);
    actions = rows
      .slice(first, first + PAGE_SIZE)
      .map((r) => action(r.id, r.label + (r.selected ? ' (selected)' : ''), r.run));
    if (first > 0) actions.push(action('prev', 'Previous choices', () => setOffset(Math.max(0, first - PAGE_SIZE))));
    if (first < last) actions.push(action('next', 'More choices', () => setOffset(first + PAGE_SIZE)));
    actions.push(action('back', 'Back', () => go(parent)));
  };
  if (page === 'main') {
    actions = [
      action('review', 'Review and start', () => go('confirm')),
      action('nation', `Nation: ${nation?.name ?? 'Default'}`, () => go('nation')),
      action('difficulty', `Difficulty: ${level?.name ?? p.difficulty}`, () => go('difficulty')),
      action('map', `Map: ${mapName}`, () => go('map')),
      action('more', 'More game options', () => go('more')),
    ];
    if (p.back) actions.push(action('title', 'Back to title', p.back));
  } else if (page === 'nation') {
    title = 'Choose a nation';
    explanation =
      'Choose the nation you want to play. Its starting advantages and units are shown on the review screen.';
    list(
      p.options.nations.map((n) => ({
        ...pick(n.id, `${n.name}: ${n.type}`, () => p.setNation(n.id), 'main'),
        selected: n.id === p.nation,
      })),
      'main',
    );
  } else if (page === 'difficulty') {
    title = 'Choose difficulty';
    explanation = 'Choose the difficulty for this new game.';
    list(
      p.options.levels.map((l) => ({
        ...pick(l.id, l.name, () => p.setDifficulty(l.id), 'main'),
        selected: l.id === p.difficulty,
      })),
      'main',
    );
  } else if (page === 'map') {
    title = 'Choose a map';
    explanation = 'Generated creates a new map. A named map uses its existing geography.';
    list(
      [{ id: 'generated', name: 'Generated' }, ...MAPS].map((m) => ({
        ...pick(m.id, m.name, () => p.setMap(m.id), 'main'),
        selected: m.id === p.map && !p.importName,
      })),
      'main',
    );
  } else if (page === 'more') {
    title = 'More game options';
    explanation =
      'Choose national advantages, opponents, rules or sound. Detailed editors, map imports and colour pickers remain available with standard controls.';
    actions = [
      action('advantages', `National advantages: ${advantageNames[p.advantages]}`, () => go('advantages')),
      {
        ...action('type', `Your advantage: ${ownType?.name ?? "Nation's own"}`, () => go('type')),
        enabled: p.advantages === 'SELECTABLE' && p.options.nationTypes.length > 0,
      },
      action('rivals', `Other nations: ${rivalCount} of ${others.length}`, () => go('rivals')),
    ];
    if (p.changeRules && p.options.rulesets.length > 1)
      actions.push(action('rules', `Rules: ${p.rules}`, () => go('rules')));
    if (p.sound) actions.push(action('sound', 'Sound settings', () => go('sound')));
    actions.push(action('back', 'Back', () => go('main')));
  } else if (page === 'advantages') {
    title = 'National advantages';
    explanation =
      'Selectable lets you choose your advantage. Fixed keeps each nation’s own advantage. None removes national advantages.';
    list(
      ADVANTAGES.map((value) => ({
        ...pick(value, advantageNames[value], () => p.setAdvantages(value), 'more'),
        selected: value === p.advantages,
      })),
      'more',
    );
  } else if (page === 'type') {
    title = 'Your advantage';
    explanation = 'Choose your nation’s own advantage or a different one.';
    list(
      [{ id: '', name: "Nation's own" }, ...p.options.nationTypes].map((n) => ({
        ...pick(n.id || 'own', n.name, () => p.setNationType(n.id), 'more'),
        selected: n.id === p.nationType,
      })),
      'more',
    );
  } else if (page === 'rules') {
    title = 'Choose rules';
    explanation = 'The rules change the available nations and options. Your compatible choices will be kept.';
    list(
      p.options.rulesets.map((r) => ({
        ...pick(r, r === 'classic' ? 'Classic' : r === 'freecol' ? 'FreeCol' : r, () => p.changeRules?.(r), 'more'),
        selected: r === p.rules,
      })),
      'more',
    );
  } else if (page === 'rivals') {
    title = 'Other nations';
    explanation = 'Select a nation to include or exclude it. Your own nation is always included.';
    list(
      others.map((n) => ({
        id: n.id,
        label: `${n.name}: ${p.removed.includes(n.id) ? 'excluded' : 'included'}`,
        run: () => p.toggleRival(n.id),
      })),
      'more',
    );
  } else if (page === 'sound') {
    title = 'Sound settings';
    explanation = 'Choose whether music and sound effects play.';
    if (p.sound) {
      const sound = p.sound;
      actions = [
        action('music', `Music: ${sound.music ? 'on' : 'off'}`, () => sound.setMusic(!sound.music)),
        action('effects', `Sound effects: ${sound.effects ? 'on' : 'off'}`, () => sound.setEffects(!sound.effects)),
      ];
    }
    actions.push(action('back', 'Back', () => go('more')));
  } else {
    title = 'Review your new game';
    explanation = (
      <>
        <p>
          National advantages: {advantageNames[p.advantages]}. Other nations: {rivalCount} of {others.length}. Rules:{' '}
          {p.rules ?? 'Default'}. {p.customCount > 0 && `${p.customCount} custom options retained.`}
        </p>
        {p.bonus}
      </>
    );
    actions = [action('start', 'Start game', p.start), action('back', 'Back to setup', () => go('main'))];
  }
  const context: SwitchContext = {
    key: JSON.stringify([
      page,
      offset,
      p.nation,
      p.difficulty,
      p.map,
      p.importName,
      p.customCount,
      p.advantages,
      p.nationType,
      p.removed,
      p.rules,
      p.sound?.music,
      p.sound?.effects,
    ]),
    blocked: false,
    actions,
  };
  const current = useRef(context);
  useLayoutEffect(() => {
    current.current = context;
  });
  return (
    <div className="switch-setup-window" data-switch-setup-page={page}>
      <SwitchPanel
        context={context}
        readContext={() => current.current}
        access={p.access}
        close={() => p.access.setEnabled(false)}
      >
        <div className="switch-setup-info">
          <h1>{title}</h1>
          <p className="switch-setup-summary">{summary}</p>
          <div>{explanation}</div>
        </div>
      </SwitchPanel>
    </div>
  );
}
