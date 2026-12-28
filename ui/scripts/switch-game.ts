// A new game played with switches alone, as a player of the Switch Game Hub does (BC17): set it up, sail, land, found
// a colony and give its founder work, save, leave for the hub, come back and go on. Once with two switches and once
// with one, whose scan moves by itself. A stand-in hub page opens the game and notes the milestones it is told of.
// Run in the web image:
//   DEV_VARIANT=web ./dev.sh node ui/scripts/switch-game.ts [--browsers chromium,firefox] [--switches one,two]
// It prints each stage as it is reached, so that a run that sticks says where.
import type { Frame, Page } from 'playwright-core';
import type { MapView } from '../src/tileset.ts';
import { browserNames, collectPageErrors, diagnose, launchBrowser, opt } from './common.ts';
import { at, bestLand, label, same, type Tile } from './lands.ts';
import { serveDist } from './serve-dist.ts';

const PLAYER = 'c'.repeat(32);
const CUT = 'the connection was cut, and Try again chosen';
const MAX_TURNS = 20;
const hubPage = (oneSwitch: boolean) => `<!doctype html><title>Hub</title><script>
  window.left = 0;
  window.awards = [];
  window.NarbeScanManager = { getSettings: () => ({ autoScan: ${oneSwitch}, scanInterval: 2000 }) };
  window.NarbeVoiceManager = { getSettings: () => ({ ttsEnabled: false }) };
  addEventListener('message', (e) => {
    const frame = document.querySelector('iframe');
    if (e.source !== frame?.contentWindow) return;
    if (e.data?.type === 'hub-achievement-unlocked') window.awards.push(e.data.achievementId);
    if (e.data?.action !== 'focusBackButton') return;
    frame.remove();
    window.left++;
  });
</script>`;
type Hub = { left: number; awards: string[] };

async function switchGame(
  page: Page,
  url: string,
  oneSwitch: boolean,
  reached: (stage: string) => void,
): Promise<string> {
  await page.addInitScript(() => {
    let inner: ((name: string, detail: string) => unknown) | undefined;
    Object.defineProperty(window, 'fcClientEvent', {
      configurable: true,
      get: () => inner,
      set: (f: (name: string, detail: string) => unknown) => {
        inner = (name: string, detail: string) => {
          if (name === 'map' || name === 'gameStarted') window.__map = JSON.parse(detail);
          return f(name, detail);
        };
      },
    });
  });
  await page.route(
    (to) => to.pathname === '/switch/',
    (route) => route.fulfill({ contentType: 'text/html', body: hubPage(oneSwitch) }),
  );
  await page.goto(new URL('/switch/', url).href);
  const renderer = page.context().browser()?.browserType().name() === 'firefox' ? '&renderer=canvas2d' : '';
  const launch = async (first = 'new'): Promise<Frame> => {
    await page.evaluate((src) => {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
      frame.src = src;
      frame.onload = () => frame.contentWindow!.focus();
      document.body.append(frame);
    }, `${url}?hubProfile=${PLAYER}${renderer}`);
    const frame = await (await page.locator('iframe').elementHandle())?.contentFrame();
    if (!frame) throw new Error('the hub has no game frame');
    await frame.waitForSelector(`[data-switch-action=${first}]:not(:disabled)`, { timeout: 300000 });
    return frame;
  };
  // A connection that is cut off as the page starts, and once more as the server Engine comes in (route below).
  let cut: 'data' | 'server' | null = 'data';
  await page.route(/\/(data|server)-[^/]*\.(json|wasm)$/, (route) => {
    const server = route.request().url().endsWith('.wasm');
    if (cut !== (server ? 'server' : 'data')) return route.fallback();
    if (server) cut = null;
    return route.abort('connectionreset');
  });
  let game = await launch('retry');
  let presses = 0;
  const press = async (key: 'Space' | 'Enter') => {
    presses++;
    await page.keyboard.press(key, { delay: 10 });
    // The hub's players have a filter that drops a press within 50 ms of the last.
    await page.waitForTimeout(60);
  };

  /** Ask the game's page; `gone` while it loads another, as Continue does. */
  const asked = async <T>(gone: T, ask: () => T): Promise<T> => {
    try {
      return (await game.evaluate(ask)) as T;
    } catch (e) {
      if (!/context was destroyed|navigation/i.test(String(e))) throw e;
      return gone;
    }
  };
  /** The choices that can be made now, and the question over them; none while the game works. */
  const read = () =>
    asked({ prompt: '', choices: [] as string[] }, () => {
      const panel = document.querySelector('.switch-panel');
      return {
        prompt: panel?.querySelector('[role=alert]')?.textContent ?? '',
        choices: [...document.querySelectorAll<HTMLButtonElement>('[data-switch-action]:not(:disabled)')].map(
          (b) => b.dataset.switchAction!,
        ),
      };
    });
  const lit = () =>
    asked(undefined, () => document.querySelector<HTMLElement>('[data-scan-highlight=true]')?.dataset.switchAction);
  /** The compass over the map lights the direction the scan is on, and no other. */
  const compassPoints = async (dir: string) => {
    const lights = await game.evaluate(() =>
      [...document.querySelectorAll('.switch-compass [data-point]')]
        .filter((p) => getComputedStyle(p.querySelector('text')!).fontSize === '24px')
        .map((p) => p.getAttribute('data-point')),
    );
    if (lights.join() !== dir) throw new Error(`the compass shows ${lights.join() || 'nothing'} for ${dir}`);
  };
  /** Scan to a choice and select it. False if the panel changed meanwhile, as when the game asks something. */
  const pick = async (id: string): Promise<boolean> => {
    const until = Date.now() + 60000;
    let before: string | undefined;
    while (Date.now() < until) {
      if (!oneSwitch) await press('Space');
      const now = await lit();
      // With one switch, only as the highlight arrives: late in its stay the press could fall on the next choice.
      const fresh = !oneSwitch || (before !== undefined && before !== id);
      before = now ?? '';
      if (now === id && fresh) {
        if (/^move-[NESW]+$/.test(id)) await compassPoints(id.slice(5));
        await press('Enter');
        return true;
      }
      if (!(await read()).choices.includes(id)) return false;
      if (oneSwitch) await page.waitForTimeout(50);
    }
    throw new Error(`switch scan missed ${id} in ${JSON.stringify(await read())}`);
  };
  /** The answers that go on with the game; any other question gets its first choice, which is the way back. */
  // The option is who goes ashore.
  const ANSWERS = [
    'colony-name',
    'colony-option-0',
    'colony-accept',
    'question-accept',
    'question-end',
    'colony-ok',
    'question-ok',
  ];
  /** Answer what the game asks until the turn's own choices, or the page wanted, are there. */
  const settle = async (wanted = 'menu') => {
    const until = Date.now() + 120000;
    while (Date.now() < until) {
      const { prompt, choices: all } = await read();
      if (all.includes(wanted)) return;
      const choices = all.filter((id) => id !== 'exit');
      if (prompt && choices.length) {
        const answer = ANSWERS.find((a) => choices.includes(a)) ?? choices[0]!;
        reached(`asked "${prompt.slice(0, 120)}", answers ${answer} of ${choices.join()}`);
        await pick(answer);
      }
      await page.waitForTimeout(200);
    }
    throw new Error(`waited for ${wanted}: ${JSON.stringify(await read())}`);
  };
  /** Make a choice, answering first whatever the game asks before or while the scan is on its way there. */
  const must = async (id: string) => {
    for (let i = 0; i < 6; i++) {
      await settle(id);
      if (await pick(id)) return;
    }
    throw new Error(`the panel kept changing on the way to ${id}: ${JSON.stringify(await read())}`);
  };
  const map = () => game.evaluate(() => window.__map as unknown as MapView);
  const endTurn = async () => {
    const { turn } = await map();
    await must('end');
    const until = Date.now() + 120000;
    for (;;) {
      await settle();
      const m = await map();
      if (m.turn !== turn && m.ourTurn) return;
      if (Date.now() > until) throw new Error(`turn ${String(turn)} did not end`);
      await page.waitForTimeout(200);
    }
  };
  /** The map has come to the active unit: it is in the middle, or as near as the map's edge lets it be. */
  const followed = async () => {
    const look = () =>
      game.evaluate(() => {
        const v = window.fcView!();
        if (!v.active?.tile || !v.cursorOnScreen) return null;
        const size = [window.__map.w * 128 + 64, (window.__map.h + 1) * 32];
        const wrong = [0, 1].some((i) => {
          const half = v.viewport[i]! / 2;
          const edge = v.centre[i]! <= half / v.zoom + 1 || v.centre[i]! >= size[i]! - half / v.zoom - 1;
          return !edge && Math.abs(v.cursorOnScreen![i]! - half) > 1;
        });
        return wrong ? JSON.stringify([v.active.tile, v.cursorOnScreen, v.viewport]) : null;
      });
    // The view may wait for the unit to finish its slide.
    let off = await look();
    for (let i = 0; off && i < 30; i++) {
      await page.waitForTimeout(100);
      off = await look();
    }
    if (off) throw new Error(`the map did not follow the unit: ${off}`);
    follows++;
  };
  let follows = 0;
  /** One step the way wanted: Keep going when that is the way, else Move and the direction. */
  let last = '';
  const step = async (dir: string) => {
    if (dir === last && (await read()).choices.includes('keep-going')) await must('keep-going');
    else {
      await must('move-unit');
      if (dir.length === 2) await must('move-diagonal');
      await must('move-' + dir);
    }
    last = dir;
    await settle();
    await followed();
  };

  cut = 'server';
  if (!(await pick('retry'))) throw new Error('could not try again');
  reached(CUT);

  for (const id of ['new', 'review', 'start']) await must(id);
  await settle();
  // Only now: on a slow connection the player can choose Start before the page asks for the server Engine.
  if (cut) throw new Error('the server Engine was not cut off');

  reached('the first turn');

  // Sail until there is land beside the ship, and go ashore.
  const visited = new Set<string>();
  let land: Tile | null = null;
  let turns = 0;
  while (!land) {
    const m = await map();
    const ship = m.active;
    if (ship) visited.add(label(ship));
    const way = ship && bestLand(m, ship, visited);
    if (way?.dir) await step(way.dir);
    const now = await map();
    if (way?.tile && at(now.units, way.tile)) land = way.tile;
    else if (!way?.dir || same(now.active, ship) || !now.active) {
      if (++turns > MAX_TURNS) throw new Error(`no land within ${MAX_TURNS} turns, at ${label(ship)}`);
      await endTurn();
      reached(
        `turn ${String((await map()).turn)} at ${label((await map()).active)}, after going ${way?.dir ?? 'nowhere'}`,
      );
    }
  }
  reached(`ashore at ${label(land)}`);

  // Found a colony with whoever went ashore: they can act from the next turn on.
  await endTurn();
  for (let i = 0; !same((await map()).active, land); i++) {
    if (i > 8) throw new Error('the switches never came to the unit ashore');
    await must('menu');
    await must('next');
    await settle();
  }
  await must('unit-orders');
  await must('order-buildColony');
  await must('confirm-buildColony');
  await settle('colony-close');
  if (!at((await map()).settlements, land)) throw new Error(`no colony at ${label(land)}`);

  reached('the colony');
  // Give the founder another place to work.
  await must('worker-open');
  await game.waitForSelector('[data-switch-action^="worker-pick-"]', { timeout: 30000 });
  await must((await read()).choices.find((c) => c.startsWith('worker-pick-'))!);
  await must('worker-buildings');
  await game.waitForSelector('[data-switch-action^="worker-pick-"]', { timeout: 30000 });
  await must((await read()).choices.find((c) => c.startsWith('worker-pick-'))!);
  await must('worker-confirm');
  await settle('colony-close');
  await must('colony-close');
  await settle();

  reached('the founder at work');
  // Leave for the hub, which saves first, and come back to the same game.
  const { turn } = await map();
  await must('exit');
  await must('leave-confirm');
  await page.waitForFunction(() => (window as unknown as Hub).left === 1, null, { timeout: 60000 });
  game = await launch();
  await must('continue');
  await settle();
  const back = await map();
  if (back.turn !== turn || !at(back.settlements, land))
    throw new Error(`came back to turn ${String(back.turn)}, not ${String(turn)} with its colony`);
  await endTurn();

  const awards = await page.evaluate(() => (window as unknown as Hub).awards);
  if (awards.join() !== 'first-landing,first-colony') throw new Error(`the hub was told of ${awards.join()}`);
  return `landed after ${turns} turns, founded at ${label(land)}, came back and played on, the map followed ${follows} moves, ${presses} presses`;
}

const server = await serveDist();
const played = await Promise.all(
  browserNames('chromium').flatMap((name) =>
    opt('switches', 'two,one')
      .split(',')
      .map(async (count) => {
        const oneSwitch = count === 'one';
        const what = `${name}, ${oneSwitch ? 'one switch' : 'two switches'}`;
        const started = Date.now();
        const browser = await launchBrowser(name);
        const page = await browser.newPage();
        // Without the offline copy, which would stand in for the connection the script cuts.
        await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'serviceWorker'));
        const errors = collectPageErrors(page);
        const seconds = () => `${Math.round((Date.now() - started) / 1000)} s`;
        try {
          const line = await switchGame(page, server.url, oneSwitch, (stage) => {
            // The errors until then are those of the connection the script cut.
            if (stage === CUT) errors.length = 0;
            console.log(`     ${what}: ${stage}, ${seconds()}`);
          });
          console.log(
            `${errors.length ? 'FAIL' : 'ok  '} ${what}: ${line}, ${seconds()}${errors.length ? `: ${errors.join('; ')}` : ''}`,
          );
          return errors.length === 0;
        } catch (e) {
          await page
            .screenshot({ path: `${process.cwd()}/.cache/switch-game-${name}-${oneSwitch ? 'one' : 'two'}.png` })
            .catch(() => {});
          console.log(`FAIL ${what}: ${await diagnose(e)}, ${seconds()}`);
          return false;
        } finally {
          await browser.close();
        }
      }),
  ),
);
server.close();
process.exit(played.every(Boolean) ? 0 : 1);
