// Smoke test of the built site: serves dist/ statically under a sub-path, as
// GitHub Pages does, loads it in each browser and waits for window.fcResult.
// The game starts from the start screen: the player picks a nation and a
// difficulty level (the first run takes what the screen offers first), and
// every Classic nation is then started in turn and must be the player's, and a game in German
// (FreeCol's language option) shows FreeCol's text in German. Exits non-zero
// unless every browser finishes the game, fetching the data bundle once, and
// plays sound: the start screen's introduction music and the nation's, which
// the Engine asks for as the game starts.
// The page's dialogs are answered as scripts/dialogs.ts says.
// Run in the web image:
//   DEV_VARIANT=web ./dev.sh node ui/scripts/smoke.ts [--browsers chromium,firefox] [--autoplay N] [--query preset=NAME] [--url https://browsercol.com/]
import fs from 'node:fs';
import path from 'node:path';
import {
  browserNames,
  collectPageErrors,
  diagnose,
  launchBrowser,
  opt,
  waitForResult,
  type FcResult,
  newGame,
} from './common.ts';
import { answerDialogs } from './dialogs.ts';
import { dist, serveDist } from './serve-dist.ts';
import type { Page, Request } from 'playwright-core';

const browsers = browserNames();
const autoplay = opt('autoplay', '10');
const timeout = Number(opt('timeout', '900')) * 1000;
/** A game started from the start screen with no rounds to play is up in seconds; one that is not has failed (#422). */
const startTimeout = Number(opt('start-timeout', '300')) * 1000;
const server = await serveDist();
/** More page parameters, e.g. preset=dutch-small to start from a preset. */
const query = opt('query', '');
const url = `${server.url}?autoplay=${autoplay}${query ? `&${query}` : ''}`;
/** A preset or a skipped start screen starts the game by itself. */
const screen = !/(^|&)(preset|skipstart)=?/.test(query);
/** The Classic nations the start screen must give the player, and a difficulty level to try with each. */
const NATIONS = [
  ['model.nation.dutch', 'model.difficulty.veryEasy'],
  ['model.nation.french', 'model.difficulty.easy'],
  ['model.nation.english', 'model.difficulty.hard'],
  ['model.nation.spanish', 'model.difficulty.veryHard'],
];

const LAND_PRICE = 'model.option.landPriceFactor';
const MAP_WIDTH = 'model.option.mapWidth';
const MAP_HEIGHT = 'model.option.mapHeight';

/** Pick on the start screen (nothing picked keeps what it shows first) and start the game. */
async function startFromScreen(page: Page, nation?: string, level?: string, edits = false) {
  await newGame(page);
  if (nation) await page.click(`[data-nation="${nation}"]`);
  if (level) {
    // A drop-down list (src/controls.tsx): open it, then pick the entry by its value.
    await page.click('[data-difficulty]');
    await page.click(`.ui-select-item[data-value="${level}"]`);
  }
  if (edits) {
    // The option editor: a difficulty option and a game option, changed before the start.
    await page.click('[data-customize-tab=difficulty]');
    await page.fill(`[data-customize=difficulty] [data-option="${LAND_PRICE}"] input`, '123');
    await page.click('[data-customize-tab=game]');
    await page.click('[data-customize=game] [data-option="model.option.fogOfWar"] input');
    // The map generator options: a smaller map than Classic's 40x100.
    await page.click('[data-customize-tab=map]');
    await page.fill(`[data-customize=map] [data-option="${MAP_WIDTH}"] input`, '30');
    await page.fill(`[data-customize=map] [data-option="${MAP_HEIGHT}"] input`, '40');
  }
  await page.click('[data-start]');
}

async function chooseSwitch(page: Page, id: string) {
  const button = page.locator(`.switch-panel [data-switch-action="${id}"]`);
  await button.waitFor();
  for (let i = 0; i < 20 && (await button.getAttribute('data-scan-highlight')) !== 'true'; i++) {
    await page.keyboard.press('Space');
    // Keyboard events are delivered to the document and React paints the new highlight.
    await page.waitForTimeout(50);
  }
  if ((await button.getAttribute('data-scan-highlight')) !== 'true') throw new Error(`could not scan to ${id}`);
  await page.keyboard.press('Enter');
}

/** Start a non-default career using the real switch controller and start screen, not synthetic form clicks. */
async function switchSetup(page: Page) {
  await page.bringToFront();
  await page.click('[data-title-switch]', { timeout: 60000 });
  // Standalone starts in automatic mode; wait for the mode choice and select with one switch.
  await page.waitForSelector('[data-switch-action="mode"][data-scan-highlight="true"]', { timeout: 20000 });
  await page.keyboard.press('Enter');
  await page.waitForSelector('.switch-panel[data-switch-mode="manual"]');

  await chooseSwitch(page, 'new');
  await page.waitForSelector('[data-switch-setup-page="main"]');
  await chooseSwitch(page, 'nation');
  await chooseSwitch(page, 'model.nation.french');
  await page.waitForSelector('[data-switch-setup-page="main"]');
  await chooseSwitch(page, 'difficulty');
  await chooseSwitch(page, 'model.difficulty.easy');
  await page.waitForSelector('[data-switch-setup-page="main"]');
  // A portrait phone can see the core setup without having to scroll.
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = await page
    .locator('.switch-setup-window')
    .evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1);
  if (!fits) throw new Error('switch setup overflowed at 390x844');
  if (viewport) await page.setViewportSize(viewport);
  await chooseSwitch(page, 'review');
  await page.waitForSelector('[data-switch-setup-page="confirm"]');
  // Enter at the neutral stop cannot start the game.
  await page.keyboard.press('Enter');
  if (!(await page.locator('[data-switch-setup-page="confirm"]').isVisible()))
    throw new Error('neutral Enter started the game');
  await chooseSwitch(page, 'start');
}

/** Navigate the actual map with switches, with no unit movement or engine selection. */
async function switchMap(page: Page) {
  await page.waitForSelector('[data-switch-action="menu"]:not(:disabled)', { timeout: 30000 });
  const active = await page.evaluate(() => window.fcView?.()?.active);
  await chooseSwitch(page, 'menu');
  await chooseSwitch(page, 'map');
  await page.waitForSelector('[data-switch-map-page="map"]');
  const original = await page.locator('[data-switch-map-tile]').getAttribute('data-switch-map-tile');
  await chooseSwitch(page, 'regions');
  await page.waitForSelector('[data-switch-map-page="regions"]');
  await chooseSwitch(page, 'region-north-west');
  await page.waitForSelector('[data-switch-map-depth="2"]');
  await chooseSwitch(page, 'map-back');
  await page.waitForSelector('[data-switch-map-depth="1"]');
  await chooseSwitch(page, 'map-back');
  await page.waitForSelector('[data-switch-map-page="map"]');
  if ((await page.locator('[data-switch-map-tile]').getAttribute('data-switch-map-tile')) !== original)
    throw new Error('map area cancellation lost original tile');
  await chooseSwitch(page, 'regions');
  await page.waitForSelector('[data-switch-map-page="regions"]');
  for (let i = 0; i < 12 && (await page.locator('[data-switch-map-page="regions"]').count()); i++) {
    const choices = page.locator('[data-switch-action^="region-"]:not(:disabled)');
    const id = await choices.first().getAttribute('data-switch-action');
    if (!id) throw new Error('region has no choices');
    await chooseSwitch(page, id);
    await page.waitForTimeout(100);
  }
  await page.waitForSelector('[data-switch-map-page="map"][data-switch-map-tile="0,0"]');
  const inspected = await page.evaluate(() => window.fcView?.());
  if (inspected?.cursor?.kind !== 'tile' || inspected?.cursor.at.join(',') !== '0,0')
    throw new Error('map cursor not on chosen tile');
  await chooseSwitch(page, 'nearby');
  await chooseSwitch(page, 'map-E');
  await page.waitForSelector('[data-switch-map-tile="1,0"]');
  await chooseSwitch(page, 'map-back');
  await page.waitForSelector('[data-switch-map-page="map"]');
  await chooseSwitch(page, 'map-back');
  await page.waitForSelector('[data-switch-action="menu"]');
  const after = await page.evaluate(() => window.fcView?.());
  if (after?.inspection || JSON.stringify(after?.active) !== JSON.stringify(active))
    throw new Error('inspection changed active unit');
}

/** Select a real unit in a tile stack, move the carrier, then preview, cancel and follow a route. */
async function switchUnits(page: Page) {
  const choose = (id: string) => chooseSwitch(page, id);
  const selectHere = async () => {
    await choose('menu');
    await choose('map');
    await page.waitForSelector('[data-switch-map-page="map"]');
    await choose('tile-units');
    await page.waitForSelector('[data-switch-unit-page="tile"]');
    await choose('select-here');
    await page.waitForSelector('[data-switch-unit-page="select"]');
    return page
      .locator('[data-switch-action^="select:"]:not(:disabled)')
      .evaluateAll((es) => es.map((e) => ({ id: e.getAttribute('data-switch-action')!, label: e.textContent ?? '' })));
  };
  const initial = await page.evaluate(() => window.fcView?.()?.active);
  if (!initial?.unit || !initial.tile) throw new Error('No active unit at start');
  const entries = await selectHere();
  const carrier = entries.find((e) => !e.label.startsWith('Aboard:'));
  const other = entries.find((e) => e.id !== `select:${initial.unit}`);
  if (!carrier || !other) throw new Error('Opening ship stack has no other selectable unit');
  await choose(other.id);
  await page.waitForSelector(`[data-switch-active-unit="${other.id.slice('select:'.length)}"]`);
  await page.waitForSelector('[data-switch-action="menu"]:not(:disabled)');
  if (other.id !== carrier.id) {
    await selectHere();
    await choose(carrier.id);
    await page.waitForSelector(`[data-switch-active-unit="${carrier.id.slice('select:'.length)}"]`);
    await page.waitForSelector('[data-switch-action="move-unit"]:not(:disabled)');
  }
  const ship = await page.evaluate(() => window.fcView?.()?.active);
  if (!ship?.tile) throw new Error('Carrier has no tile');
  await choose('move-unit');
  await page.waitForSelector('[data-switch-unit-page="move"]');
  const waterDirection = async () =>
    page
      .locator('[data-switch-action^="move-"]:not(:disabled)')
      .evaluateAll(
        (es) =>
          es.find((e) => /· Ocean$/i.test(e.textContent?.trim() ?? ''))?.getAttribute('data-switch-action') ?? null,
      );
  let direction = await waterDirection();
  if (!direction) {
    await choose('move-diagonal');
    await page.waitForSelector('[data-switch-unit-page="diagonal"]');
    direction = await waterDirection();
  }
  if (!direction) throw new Error('No known ocean neighbour for starting carrier');
  await choose(direction);
  await page.waitForFunction(
    ({ unit, tile }) => {
      const active = window.fcView?.()?.active;
      return active?.unit === unit && !!active.tile && active.tile.join(',') !== tile.join(',');
    },
    { unit: ship.unit, tile: ship.tile },
    { timeout: 30000 },
  );
  await page.waitForSelector('[data-switch-action="menu"]:not(:disabled)');
  const opposite: Record<string, string> = { N: 'S', S: 'N', E: 'W', W: 'E', NE: 'SW', SW: 'NE', NW: 'SE', SE: 'NW' };
  const back = opposite[direction.slice('move-'.length)]!;
  await choose('menu');
  await choose('map');
  await page.waitForSelector('[data-switch-map-page="map"]');
  await choose('nearby');
  await page.waitForSelector('[data-switch-map-page="nearby"]');
  if (back.length === 2) {
    await choose('diagonals');
    await page.waitForSelector('[data-switch-map-page="diagonals"]');
  }
  await choose('map-' + back);
  await page.waitForSelector(`[data-switch-map-tile="${ship.tile.join(',')}"]`);
  if (back.length === 2) {
    await choose('map-back');
    await page.waitForSelector('[data-switch-map-page="nearby"]');
  }
  await choose('map-back');
  await page.waitForSelector('[data-switch-map-page="map"]');
  await choose('tile-units');
  await page.waitForSelector('[data-switch-unit-page="tile"]');
  await choose('plan-route');
  await page.waitForSelector('[data-switch-action="confirm-route"]:not(:disabled)');
  const path = await page.evaluate(() => window.fcView?.()?.preview);
  if (path?.at(-1)?.slice(0, 2).join(',') !== ship.tile.join(','))
    throw new Error('Route preview did not reach the chosen tile');
  await page.keyboard.press('Enter');
  if (!(await page.locator('[data-switch-unit-page="route"]').isVisible()))
    throw new Error('Neutral Enter confirmed route');
  await choose('unit-back');
  await page.waitForSelector('[data-switch-unit-page="tile"]');
  if (await page.evaluate(() => window.fcView?.()?.preview)) throw new Error('Cancelled route still previewed');
  await choose('plan-route');
  await page.waitForSelector('[data-switch-action="confirm-route"]:not(:disabled)');
  await choose('confirm-route');
  await page.waitForFunction(
    ({ unit, tile }) => {
      const active = window.fcView?.()?.active;
      return active?.unit === unit && active.tile?.join(',') === tile.join(',');
    },
    { unit: ship.unit, tile: ship.tile },
    { timeout: 30000 },
  );
  await page.waitForSelector('[data-switch-action="menu"]:not(:disabled)');
}

let failed = false;
for (const name of browsers) {
  const browser = await launchBrowser(name);
  const page = await browser.newPage();
  await answerDialogs(page);
  const errors = collectPageErrors(page);
  // Music is off until the player turns it on (#318), and its files are not fetched while it is (#347): the sound check needs it on.
  await page.addInitScript(() => localStorage.setItem('freecol.prefs', JSON.stringify({ muteMusic: false })));
  server.watch?.(page);
  server.resetDataFetches();
  /** The audio files the page asked for, under audio/. */
  const audio = new Set<string>();
  const onRequest = (r: Request) => {
    const m = /\/audio\/(.+\.ogg)$/.exec(r.url());
    if (m) audio.add(m[1]!);
  };
  page.on('request', onRequest);
  const t = Date.now();
  let result: FcResult;
  try {
    await page.goto(url);
    if (screen) await startFromScreen(page);
    result = await waitForResult(page, timeout);
    fs.mkdirSync(path.join(dist, '../.cache'), { recursive: true });
    await page.screenshot({ path: path.join(dist, `../.cache/smoke-${name}.png`) });
  } catch (ex) {
    result = { status: 'failed', error: await diagnose(ex) };
  }
  const fetches = server.dataFetches();
  page.off('request', onRequest);
  const sounds = screen
    ? ['base/resources/sound/intro.ogg', 'default/resources/sound/intro/generic.ogg']
    : ['default/resources/sound/intro/generic.ogg'];
  const unheard = sounds.filter((f) => !audio.has(f));
  // Each Classic nation, started from the start screen with a difficulty level, is the player's.
  const nations: string[] = [];
  if (screen) {
    for (const [nation, level] of NATIONS) {
      try {
        await page.goto(`${server.url}?autoplay=0`);
        await startFromScreen(page, nation, level, nation === 'model.nation.french');
        const r = await waitForResult(page, startTimeout);
        const sent = r.choice ? JSON.parse(r.choice) : {};
        nations.push(
          r.status === 'finished' &&
            r.nation === nation &&
            sent.difficulty === level &&
            (nation !== 'model.nation.french' ||
              (sent.options?.[LAND_PRICE] === 123 &&
                sent.options?.['model.option.fogOfWar'] === false &&
                r.mapSize?.join('x') === '30x40'))
            ? `${nation.split('.').pop()} ok`
            : `${nation} FAILED (${r.status}${r.error ? ': ' + r.error : ''}, player ${r.nation}, sent ${r.choice})`,
        );
      } catch (ex) {
        nations.push(`${nation} FAILED (${await diagnose(ex)})`);
      }
    }
  }
  let accessibleSetup = 'switch setup, map and units ok';
  if (screen) {
    const accessible = await browser.newPage();
    await answerDialogs(accessible);
    try {
      await accessible.goto(`${server.url}?autoplay=0`);
      await switchSetup(accessible);
      const r = await waitForResult(accessible, startTimeout);
      if (r.status === 'finished')
        await accessible.waitForSelector('.switch-panel[data-switch-mode="manual"]', { timeout: 30000 });
      if (r.status === 'finished') {
        await switchMap(accessible);
        await switchUnits(accessible);
      }
      const sent = r.choice ? JSON.parse(r.choice) : {};
      if (r.status !== 'finished' || r.nation !== 'model.nation.french' || sent.difficulty !== 'model.difficulty.easy')
        accessibleSetup = `switch setup FAILED (${r.status}, player ${r.nation}, sent ${r.choice})`;
    } catch (ex) {
      accessibleSetup = `switch setup FAILED (${await diagnose(ex)})`;
    } finally {
      await accessible.close();
    }
  }
  // FreeCol's language option (#151): German strings on the start screen and from the client Engine.
  let language = 'German ok';
  let british = 'English (UK) ok';
  if (screen) {
    const german = await browser.newPage();
    await answerDialogs(german);
    try {
      await german.addInitScript(() =>
        localStorage.setItem('freecol.prefs', JSON.stringify({ freecol: { 'model.option.languageOption': 'de' } })),
      );
      await german.goto(`${server.url}?autoplay=0`);
      await newGame(german);
      await german.waitForSelector('[data-nation="model.nation.dutch"]', { timeout: 60000 });
      const nation = await german.textContent('label:has([data-nation="model.nation.dutch"]) .name');
      await german.click('[data-start]');
      const r = await waitForResult(german, startTimeout);
      const units = await german.textContent('body');
      if (!nation!.includes('Niederländisch') || r.status !== 'finished' || !units!.includes('Niederländisch Soldat'))
        language = `German FAILED (${r.status}${r.error ? ': ' + r.error : ''}, start screen ${nation})`;
    } catch (ex) {
      language = `German FAILED (${await diagnose(ex)})`;
    }
    // English (UK), en_GB, a translation with a country: naming it once crashed the Engine in TeaVM's
    // Locale.getDisplayCountry (a lookup in an empty CLDR map divides by zero). A browser set to en-GB picks it.
    const uk = await browser.newPage();
    await answerDialogs(uk);
    try {
      await uk.addInitScript(() =>
        localStorage.setItem('freecol.prefs', JSON.stringify({ freecol: { 'model.option.languageOption': 'en_GB' } })),
      );
      await uk.goto(`${server.url}?autoplay=0`);
      await newGame(uk);
      await uk.waitForSelector('[data-nation="model.nation.dutch"]', { timeout: 60000 });
      await uk.click('[data-start]');
      const r = await waitForResult(uk, startTimeout);
      if (r.status !== 'finished') british = `English (UK) FAILED (${r.status}${r.error ? ': ' + r.error : ''})`;
    } catch (ex) {
      british = `English (UK) FAILED (${await diagnose(ex)})`;
    }
  }
  // The Colopedia from the start screen (#206), before any game: nations, then nation types, and the
  // game still starts from the same page afterwards.
  let colopedia = 'Colopedia ok';
  if (screen) {
    // No answerDialogs here: it would close the Colopedia as it opens.
    const pedia = await browser.newPage();
    try {
      await pedia.goto(`${server.url}?autoplay=0`);
      await newGame(pedia, 120000);
      await pedia.click('[data-colopedia=nations]');
      await pedia.waitForSelector('.colopedia [data-entry="model.nation.dutch"]', { timeout: 120000 });
      // The window keeps one width and one height whatever entry is shown (#423), the longest text wrapping in it.
      const size = () =>
        pedia.$eval('.dialog[data-kind=report]', (d) => `${Math.round(d.clientWidth)}x${Math.round(d.clientHeight)}`);
      const entries = await pedia.$$eval('.colopedia [data-entry] button', (b) => b.map((x) => x.textContent));
      const sizes = new Set<string>([await size()]);
      for (let i = 0; i < Math.min(entries.length, 4); i++) {
        await pedia.locator('.colopedia [data-entry] button').nth(i).click();
        sizes.add(await size());
      }
      if (sizes.size !== 1) throw new Error(`the Colopedia's size changes with the entry: ${[...sizes].join(', ')}`);
      await pedia.click('[data-answer=close]');
      await pedia.click('[data-colopedia=nationTypes]');
      await pedia.waitForSelector('.colopedia [data-entry="model.nationType.trade"]', { timeout: 60000 });
      await pedia.click('[data-answer=close]');
      await pedia.click('[data-start]');
      const r = await waitForResult(pedia, startTimeout);
      if (r.status !== 'finished') colopedia = `Colopedia FAILED (game ${r.status}${r.error ? ': ' + r.error : ''})`;
    } catch (ex) {
      colopedia = `Colopedia FAILED (${await diagnose(ex)})`;
    }
  }
  // The landing page at the site's root (#374): the Play button opens play/ in a new tab, and a root URL with game
  // parameters is forwarded to the game with the same query.
  let landing = 'landing ok';
  if (screen) {
    const lp = await browser.newPage();
    try {
      // Not goto: in Firefox it adds ?renderer=canvas2d, which is a game parameter, so the root would forward.
      await lp.goto('about:blank');
      await lp.evaluate((u) => (location.href = u), server.root);
      const play = await lp.getAttribute('a.play', 'href', { timeout: 30000 });
      const tab = await lp.getAttribute('a.play', 'target');
      await lp.goto(`${server.root}?preset=dutch-small&autoplay=0`);
      await lp.waitForURL(/\/play\/\?preset=dutch-small&autoplay=0/, { timeout: 30000 });
      if (play !== 'play/') landing = `landing FAILED (Play goes to ${play})`;
      else if (tab !== '_blank') landing = `landing FAILED (Play opens in ${tab ?? 'the same tab'})`;
    } catch (ex) {
      landing = `landing FAILED (${await diagnose(ex)})`;
    }
  }
  await browser.close();
  const ok =
    result.status === 'finished' &&
    result.rounds!.length === Number(autoplay) &&
    fetches === 1 &&
    unheard.length === 0 &&
    nations.every((n) => n.endsWith(' ok')) &&
    accessibleSetup.endsWith(' ok') &&
    language.endsWith(' ok') &&
    british.endsWith(' ok') &&
    colopedia.endsWith(' ok') &&
    landing.endsWith(' ok');
  failed ||= !ok;
  console.log(
    `${name} ${browser.version()}: ${result.status}${result.error ? ': ' + result.error : ''}, ` +
      `${result.rounds?.length ?? 0} rounds, turn ${result.turn ?? '-'}, renderer ${result.renderer ?? '-'}, ` +
      `data fetched ${fetches}x, ` +
      `sounds ${unheard.length ? 'MISSING ' + unheard.join(' ') : 'ok'} (${audio.size} files), ` +
      (screen
        ? `start screen: ${nations.join(', ')}, ${accessibleSetup}, ${language}, ${british}, ${colopedia}, ${landing}, `
        : '') +
      `${((Date.now() - t) / 1000).toFixed(1)} s${errors.length ? ', page errors: ' + errors.join('; ') : ''}`,
  );
}
server.close();
process.exit(failed ? 1 : 0);
