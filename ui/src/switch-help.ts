// The switch player's guide (BC16): the first turns, a page at a time and short enough to listen to. It opens from the
// title and from the game's Menu.
import type { SwitchAction } from './switch-panel';

export const HELP: readonly { title: string; text: string }[] = [
  {
    title: 'What you do',
    text: 'You lead a nation settling the New World. Explore, found colonies, and sell what they make in Europe.',
  },
  {
    title: 'Sail',
    text: 'You start with a ship at sea. Choose Move, then west. Keep going repeats the move. End the turn when the ship has no moves left.',
  },
  {
    title: 'Land',
    text: 'When you see land, sail next to it. Then move onto it, and your people go ashore.',
  },
  {
    title: 'Found a colony',
    text: 'Choose More orders, then Found colony. Pick a place by the sea, so ships can reach it.',
  },
  {
    title: 'Give people work',
    text: 'A colony opens when you found it. People can farm, fish, cut wood or make goods. Everyone needs food.',
  },
  {
    title: 'Trade',
    text: 'Load goods onto a ship. Choose Go to, then Europe. Sell there, and bring back people and tools.',
  },
  {
    title: 'Meet others',
    text: 'You will meet other nations. Peace is the safer choice while your colonies are small.',
  },
  {
    title: 'No rush',
    text: 'Nothing is timed. With units still to move, End turn asks first. Save from Menu, then Game menu.',
  },
  {
    title: 'About',
    text: 'BrowserCol is FreeCol in the browser, free software by the FreeCol Team and the BrowserCol authors. This switch version and its source code are at github.com/southernadd-cmyk/browsercol.',
  },
];

export const helpSays = (page: number): string =>
  `Help ${page + 1} of ${HELP.length} · ${HELP[page].title} · ${HELP[page].text}`;

export function helpActions(page: number, go: (page: number) => void, close: () => void): SwitchAction[] {
  const action = (id: string, label: string, run: () => void): SwitchAction => ({ id, label, enabled: true, run });
  return [
    ...(page + 1 < HELP.length ? [action('help-next', 'Next page', () => go(page + 1))] : []),
    ...(page > 0 ? [action('help-previous', 'Page before', () => go(page - 1))] : []),
    action('help-close', 'Close help', close),
  ];
}
